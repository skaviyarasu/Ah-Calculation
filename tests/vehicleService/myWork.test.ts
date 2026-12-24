import { describe, expect, it } from 'vitest';
import { myHiddenRunning, myJobs, nextAction, technicianStages } from '../../src/lib/vehicleService/index.ts';
import type { BoardItem, JobCard, Problem, ServiceStage, ShopCalendar, StageLog } from '../../src/lib/vehicleService/index.ts';

// KAN-106: technician "My work". India Standard Time is UTC+5:30; 9 Dec 2026 is a Wednesday.
const ist = (local: string) => new Date(`${local}+05:30`).toISOString();
const now = Date.parse(ist('2026-12-09T10:00:00'));
const cal: ShopCalendar = { id: 'default', branch_id: null, time_zone: 'Asia/Kolkata', hours: [], holidays: [] };

const stage = (id: string, sort: number, technician_stage: boolean, service_type_id = 'svc'): ServiceStage => ({
  id,
  service_type_id,
  name: id,
  sort_order: sort,
  active: true,
  standard_minutes: null,
  technician_stage,
});
const stages = [stage('received', 10, false), stage('diagnosis', 20, true), stage('repair', 40, true), stage('testing', 50, true), stage('delivered', 70, false)];

const problem = (over: Partial<Problem> = {}): Problem =>
  ({
    id: 'p1',
    job_card_id: 'jc',
    description: 'Brakes',
    status: 'open',
    approval: 'approved',
    technician_id: 'ravi',
    spares_state: 'in_hand',
    outsourced: false,
    outsource_sent_at: null,
    outsource_returned_at: null,
    planned_start_at: ist('2026-12-09T09:00:00'),
    planned_end_at: ist('2026-12-09T11:00:00'),
    ...over,
  }) as Problem;
const card = (over: Partial<JobCard> = {}): JobCard => ({ id: 'jc', status: 'open', phase: 'scheduled', branch_id: null, service_type_id: 'svc', ...over }) as JobCard;
const log = (stageId: string, problemId: string, ended: boolean, technician = 'ravi'): StageLog =>
  ({ id: `${stageId}-${problemId}`, job_card_id: 'jc', stage_id: stageId, problem_id: problemId, technician_id: technician, started_at: ist('2026-12-09T09:00:00'), ended_at: ended ? ist('2026-12-09T09:30:00') : null, notes: null }) as StageLog;
const item = (problems: Problem[], stageLogs: StageLog[] = [], over: Partial<JobCard> = {}): BoardItem => ({ card: card(over), problems, stageLogs }) as unknown as BoardItem;

describe('myJobs', () => {
  it('lists my approved open problems planned up to today, running first, then by planned start', () => {
    const items = [
      item([
        problem({ id: 'late', planned_start_at: ist('2026-12-09T14:00:00') }),
        problem({ id: 'early', planned_start_at: ist('2026-12-09T09:00:00') }),
        problem({ id: 'yesterday', planned_start_at: ist('2026-12-08T15:00:00') }),
        problem({ id: 'tomorrow', planned_start_at: ist('2026-12-10T09:00:00') }),
        problem({ id: 'unplanned', planned_start_at: null }),
        problem({ id: 'someone else', technician_id: 'mani' }),
        problem({ id: 'fixed', status: 'fixed' }),
        problem({ id: 'pending', approval: 'pending' }),
      ]),
      item([problem({ id: 'running', planned_start_at: ist('2026-12-10T09:00:00') })], [log('diagnosis', 'running', false)], { id: 'jc2' }),
      item([problem({ id: 'closed card' })], [], { id: 'jc3', status: 'completed' }),
      item([problem({ id: 'still inspecting' })], [], { id: 'jc4', phase: 'inspection' }),
    ];
    const jobs = myJobs(items, 'ravi', [cal], now);
    expect(jobs.map((j) => j.problem.id)).toEqual(['running', 'yesterday', 'early', 'late']);
    expect(jobs.find((j) => j.problem.id === 'yesterday')?.carriedOver).toBe(true);
    expect(jobs.find((j) => j.problem.id === 'early')?.carriedOver).toBe(false);
    expect(jobs[0].running?.stage_id).toBe('diagnosis');
  });

  it('uses the shop time zone for "today"', () => {
    // 20:00 UTC on 8 Dec is 01:30 on 9 Dec in India: a 9 Dec plan is today there.
    const lateUtc = Date.parse('2026-12-08T20:00:00Z');
    expect(myJobs([item([problem()])], 'ravi', [cal], lateUtc)).toHaveLength(1);
  });
});

describe('nextAction', () => {
  const job = (logs: StageLog[] = [], over: Partial<Problem> = {}) => {
    const p = problem(over);
    return { card: card(), problem: p, logs, running: logs.find((l) => !l.ended_at && l.technician_id === 'ravi') ?? null, carriedOver: false };
  };

  it('only technician stages of the card’s service type, in order', () => {
    expect(technicianStages([...stages, stage('other', 5, true, 'battery')], 'svc').map((s) => s.id)).toEqual(['diagnosis', 'repair', 'testing']);
  });

  it('starts the first technician stage, then the next one after the last finished', () => {
    expect(nextAction(job(), stages)).toMatchObject({ kind: 'start', stage: { id: 'diagnosis' } });
    expect(nextAction(job([log('diagnosis', 'p1', true)]), stages)).toMatchObject({ kind: 'start', stage: { id: 'repair' } });
  });

  it('finishes the running stage', () => {
    expect(nextAction(job([log('diagnosis', 'p1', true), log('repair', 'p1', false)]), stages)).toMatchObject({ kind: 'finish', stage: { id: 'repair' } });
  });

  it('marks fixed when every technician stage is done', () => {
    expect(nextAction(job([log('diagnosis', 'p1', true), log('repair', 'p1', true), log('testing', 'p1', true)]), stages)).toEqual({ kind: 'fix' });
  });

  it('says what a problem waits for instead of offering Start', () => {
    expect(nextAction(job([], { spares_state: 'ordered' }), stages)).toEqual({ kind: 'blocked', reason: 'Waiting for spares' });
  });

  it('flags a service type with no technician stages', () => {
    expect(nextAction(job(), [stage('received', 10, false)])).toEqual({ kind: 'no_stages' });
  });
});

// KAN-230: a running stage started from the job card on a problem not assigned to the technician was hidden.
describe('running stages My work would otherwise hide (KAN-230)', () => {
  it('shows a running stage on a problem assigned to nobody, which myJobs leaves out', () => {
    const items = [item([problem({ technician_id: null })], [log('repair', 'p1', false)], { phase: 'in_service' })];
    expect(myJobs(items, 'ravi', [cal], now)).toEqual([]);
    const hidden = myHiddenRunning(items, 'ravi', new Set(), [cal], now);
    expect(hidden).toHaveLength(1);
    expect(hidden[0]).toMatchObject({ log: { id: 'repair-p1' }, problem: { id: 'p1' }, fromEarlierDay: false });
  });

  it('shows a running stage with no problem, from an earlier day, and skips logs already on a tile or not mine', () => {
    const old = { ...log('estimate', 'none', false), problem_id: null, started_at: ist('2026-12-01T12:00:00') } as StageLog;
    const items = [item([problem()], [log('repair', 'p1', false), old, log('repair', 'p2', false, 'mohan'), log('testing', 'p1', true)], { phase: 'inspection' })];
    const hidden = myHiddenRunning(items, 'ravi', new Set(['repair-p1']), [cal], now);
    expect(hidden.map((h) => h.log.id)).toEqual(['estimate-none']);
    expect(hidden[0].problem).toBeNull();
    expect(hidden[0].fromEarlierDay).toBe(true);
  });
});
