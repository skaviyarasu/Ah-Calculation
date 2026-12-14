import { describe, expect, it } from 'vitest';
import { completeQualityBlocker, eligibleCheckers, firstTimeRight, ftrByProblem, itemPasses, qualityCheckBlocker, workersOf } from '../../src/lib/vehicleService/index.ts';
import type { Problem, QualityCheck, StageLog, Technician } from '../../src/lib/vehicleService/index.ts';

const problem = (id: string, over: Partial<Problem> = {}): Problem => ({ id, description: id, approval: 'approved', status: 'fixed', technician_id: null, problem_type_id: null, ...over }) as Problem;
const log = (problemId: string | null, technicianId: string | null, startedAt = '2026-12-10T05:00:00Z', endedAt: string | null = '2026-12-10T06:00:00Z') =>
  ({ id: `${problemId}-${technicianId}-${startedAt}`, job_card_id: 'jc', stage_id: 's', problem_id: problemId, technician_id: technicianId, started_at: startedAt, ended_at: endedAt, notes: null }) as StageLog;
const tech = (id: string, active = true) => ({ id, name: id, active }) as Technician;
const check = (at: string, passed: boolean, items: Array<[string, boolean]>): QualityCheck => ({
  id: at,
  job_card_id: 'jc',
  checker_id: 'c',
  checked_at: at,
  passed,
  note: null,
  items: items.map(([problemId, ok]) => ({ id: `${at}-${problemId}`, check_id: at, problem_id: problemId, fixed: ok, test_result: 'passed', note: null, passed: ok })),
});
const card = { status: 'open', phase: 'in_service' };

describe('quality check item', () => {
  it('fails when recorded fixed but not confirmed, or the test failed', () => {
    expect(itemPasses('fixed', true, 'passed')).toBe(true);
    expect(itemPasses('fixed', true, 'not_tested')).toBe(true);
    expect(itemPasses('fixed', false, 'passed')).toBe(false);
    expect(itemPasses('fixed', true, 'failed')).toBe(false);
    // Recorded not fixed (could not be fixed): confirming that is not a failure.
    expect(itemPasses('not_fixed', false, 'not_tested')).toBe(true);
  });
});

describe('checker', () => {
  it('excludes technicians who were assigned or logged time on an approved problem', () => {
    const problems = [problem('p1', { technician_id: 'a' }), problem('p2'), problem('p3', { approval: 'declined', technician_id: 'd' })];
    const logs = [log('p2', 'b'), log(null, 'c')];
    expect([...workersOf(problems[0], logs)]).toEqual(['a']);
    expect(eligibleCheckers([tech('a'), tech('b'), tech('c'), tech('d'), tech('e', false)], problems, logs).map((t) => t.id)).toEqual(['c', 'd']);
  });
});

describe('when a check can be recorded', () => {
  it('needs the card in service, no running stage and every approved problem finished', () => {
    expect(qualityCheckBlocker({ card: { status: 'open', phase: 'scheduled' }, problems: [problem('p1')], stageLogs: [], qualityChecks: [] })).toMatch(/in service/);
    expect(qualityCheckBlocker({ card, problems: [problem('p1')], stageLogs: [log('p1', 'a', '2026-12-10T05:00:00Z', null)], qualityChecks: [] })).toMatch(/running stage/);
    expect(qualityCheckBlocker({ card, problems: [problem('p1', { status: 'open' })], stageLogs: [], qualityChecks: [] })).toMatch(/1 approved problem still open/);
    expect(qualityCheckBlocker({ card, problems: [problem('p1'), problem('p2', { approval: 'declined', status: 'open' })], stageLogs: [], qualityChecks: [] })).toBeNull();
  });
});

describe('completing', () => {
  const problems = [problem('p1'), problem('p2')];
  it('needs the latest check passed, covering every approved problem, with no work after it', () => {
    expect(completeQualityBlocker({ card, problems, stageLogs: [], qualityChecks: [] })).toMatch(/passed quality check/);
    const failed = check('2026-12-10T07:00:00Z', false, [['p1', false], ['p2', true]]);
    expect(completeQualityBlocker({ card, problems, stageLogs: [], qualityChecks: [failed] })).toMatch(/failed/);
    const partial = check('2026-12-10T08:00:00Z', true, [['p1', true]]);
    expect(completeQualityBlocker({ card, problems, stageLogs: [], qualityChecks: [failed, partial] })).toMatch(/does not cover 1/);
    const full = check('2026-12-10T09:00:00Z', true, [['p1', true], ['p2', true]]);
    expect(completeQualityBlocker({ card, problems, stageLogs: [], qualityChecks: [failed, full] })).toBeNull();
    expect(completeQualityBlocker({ card, problems, stageLogs: [log('p1', 'a', '2026-12-10T09:30:00Z')], qualityChecks: [failed, full] })).toMatch(/after the last/);
  });
});

describe('first time right', () => {
  it('is the first check of the card', () => {
    expect(firstTimeRight([])).toBeNull();
    expect(firstTimeRight([check('2026-12-10T09:00:00Z', true, []), check('2026-12-10T07:00:00Z', false, [])])).toBe(false);
  });

  it('per problem uses the first check that covered it, grouped by technician or type', () => {
    const checks = [check('2026-12-10T07:00:00Z', false, [['p1', false], ['p2', true]]), check('2026-12-10T09:00:00Z', true, [['p1', true], ['p2', true], ['p3', true]])];
    const problems = [problem('p1', { technician_id: 'a' }), problem('p2', { technician_id: 'a' }), problem('p3', { technician_id: 'b' }), problem('p4', { technician_id: 'b' })];
    expect(ftrByProblem(checks, problems, 'technician_id')).toEqual([
      { key: 'a', checked: 2, right: 1 },
      { key: 'b', checked: 1, right: 1 },
    ]);
  });
});

describe('check actions (KAN-125)', () => {
  const problems = [problem('p1')];
  const full = check('2026-12-10T09:00:00Z', true, [['p1', true]]);
  const charging = { result: 'action_pending' as const, action_label: 'Charge the battery' };
  const done = { result: 'action_done' as const, action_label: 'Charge the battery' };
  it('a running action holds the quality check and completing', () => {
    expect(qualityCheckBlocker({ card, problems, stageLogs: [], qualityChecks: [], checks: [charging] })).toMatch(/Charge the battery still in progress/);
    expect(completeQualityBlocker({ card, problems, stageLogs: [], qualityChecks: [full], checks: [charging] })).toMatch(/check action first/);
  });
  it('a finished action does not', () => {
    expect(qualityCheckBlocker({ card, problems, stageLogs: [], qualityChecks: [], checks: [done] })).toBeNull();
    expect(completeQualityBlocker({ card, problems, stageLogs: [], qualityChecks: [full], checks: [done] })).toBeNull();
  });
});
