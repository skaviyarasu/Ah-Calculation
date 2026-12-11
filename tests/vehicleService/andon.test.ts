import { describe, expect, it } from 'vitest';
import { andonState, andonStats, boardColumns, targetLevel } from '../../src/lib/vehicleService/index.ts';
import type { AndonCall, BoardItem, JobCard, PhaseLimit, Problem, ServiceStage, StageLog } from '../../src/lib/vehicleService/index.ts';

const now = new Date('2026-12-10T12:00:00Z');
const minsAgo = (m: number) => new Date(now.getTime() - m * 60000).toISOString();
const minsAhead = (m: number) => new Date(now.getTime() + m * 60000).toISOString();

const card = (over: Partial<JobCard> = {}): JobCard =>
  ({
    id: 'jc',
    job_card_no: 'VS-1',
    service_type_id: 't',
    status: 'open',
    phase: 'in_service',
    received_at: minsAgo(600),
    expected_delivery_at: null,
    revised_delivery_at: null,
    delivered_at: null,
    ...over,
  }) as JobCard;
const stage: ServiceStage = { id: 'wash', service_type_id: 't', name: 'Washing', sort_order: 10, active: true, standard_minutes: 30, technician_stage: false };
const running = (startedMinsAgo: number, problemId: string | null = null): StageLog =>
  ({ id: `l${startedMinsAgo}`, job_card_id: 'jc', stage_id: 'wash', problem_id: problemId, technician_id: null, started_at: minsAgo(startedMinsAgo), ended_at: null, notes: null }) as StageLog;
const item = (over: Partial<BoardItem> = {}): BoardItem => ({ card: card(), stageLogs: [], problems: [], phaseEntry: null, unexplainedDeviations: 0, openCalls: [], lastRevisionAt: null, lastAndonAt: null, contacts: [], wait: null, ...over });
const ctx = (limits: PhaseLimit[] = []) => ({ stages: [stage], limits, tolerancePct: 10, stageName: () => 'Washing', reasonName: () => 'Spares not available', now });

describe('target level', () => {
  it('is green below 80 %, amber from 80 % up to target + tolerance, red beyond', () => {
    expect(targetLevel(30, 23, 10)).toBe('green');
    expect(targetLevel(30, 24, 10)).toBe('amber');
    expect(targetLevel(30, 33, 10)).toBe('amber');
    expect(targetLevel(30, 33.5, 10)).toBe('red');
    expect(targetLevel(null, 500, 10)).toBe('green');
  });
});

describe('andon state', () => {
  it('is green with nothing to report', () => {
    expect(andonState(item(), ctx())).toMatchObject({ level: 'green', signals: [] });
  });
  it('turns amber, then red, as a running stage uses up its standard time', () => {
    expect(andonState(item({ stageLogs: [running(25)] }), ctx()).level).toBe('amber');
    expect(andonState(item({ stageLogs: [running(40)] }), ctx()).level).toBe('red');
    expect(andonState(item({ stageLogs: [running(10)] }), ctx()).level).toBe('green');
  });
  it('warns when the delivery is due within 4 hours and goes red when overdue', () => {
    expect(andonState(item({ card: card({ expected_delivery_at: minsAhead(300) }) }), ctx()).level).toBe('green');
    const soon = andonState(item({ card: card({ expected_delivery_at: minsAhead(120) }) }), ctx());
    expect(soon.level).toBe('amber');
    expect(soon.signals[0].text).toMatch(/due in 2 h/);
    expect(andonState(item({ card: card({ expected_delivery_at: minsAhead(300), revised_delivery_at: minsAgo(5) }) }), ctx()).level).toBe('red');
    expect(andonState(item({ card: card({ status: 'completed', expected_delivery_at: minsAgo(5), delivered_at: minsAgo(1) }) }), ctx()).minutesToPromise).toBeNull();
  });
  it('goes red for an open andon call or a deviation without a reason', () => {
    const call = { id: 'a1', job_card_id: 'jc', problem_id: null, reason_id: 'r', note: null, raised_at: minsAgo(3), acknowledged_at: null, resolved_at: null, resolution: null } as AndonCall;
    const s = andonState(item({ openCalls: [call] }), ctx());
    expect(s).toMatchObject({ level: 'red' });
    expect(s.signals[0]).toMatchObject({ text: 'Andon: Spares not available', callId: 'a1' });
    expect(andonState(item({ unexplainedDeviations: 2 }), ctx()).signals[0].text).toBe('2 deviations need a reason');
  });
  it('checks the time in the current phase against its limit, and a running problem against its estimate', () => {
    const phaseEntry = { id: 'p', job_card_id: 'jc', phase: 'quotation' as const, entered_at: minsAgo(50), left_at: null };
    expect(andonState(item({ phaseEntry }), ctx([{ service_type_id: 't', phase: 'quotation', limit_hours: 1 }])).level).toBe('amber');
    const problem = { id: 'p1', estimated_hours: 0.25 } as Problem;
    const s = andonState(item({ problems: [problem], stageLogs: [running(20, 'p1')] }), ctx());
    expect(s.level).toBe('red');
    expect(s.signals.map((x) => x.text)).toContain('Problem 1: 20 min of 15 min estimated');
  });
  it('warns (amber) when the customer has not been told about a change', () => {
    const s = andonState(item({ lastRevisionAt: minsAgo(10) }), ctx());
    expect(s).toMatchObject({ level: 'amber' });
    expect(s.signals[0].text).toBe('Customer not told');
    const told = { id: 'k', job_card_id: 'jc', contacted_at: minsAgo(5), channel: 'phone' as const, reached: true, note: 'ok' };
    expect(andonState(item({ lastRevisionAt: minsAgo(10), contacts: [told] }), ctx()).level).toBe('green');
  });
  it('ignores running work on a completed card', () => {
    expect(andonState(item({ card: card({ status: 'completed' }), stageLogs: [running(40)] }), ctx()).level).toBe('green');
  });
});

describe('board columns', () => {
  const entry = (id: string, phase: JobCard['phase'], level: 'green' | 'amber' | 'red', minutesToPromise: number | null, status: JobCard['status'] = 'open') => ({
    item: item({ card: card({ id, phase, status }) }),
    state: { level, signals: [], minutesToPromise },
  });
  it('puts cards in process order, worst first, then nearest promise', () => {
    const cols = boardColumns([
      entry('a', 'in_service', 'green', 30),
      entry('b', 'in_service', 'red', null),
      entry('c', 'in_service', 'green', 10),
      entry('d', 'inspection', 'amber', null),
      entry('e', 'in_service', 'green', null, 'completed'),
    ]);
    expect(cols.map((c) => [c.id, c.items.map((x) => x.item.card.id), c.red, c.amber])).toEqual([
      ['inspection', ['d'], 0, 1],
      ['in_service', ['b', 'c', 'a'], 1, 0],
      ['awaiting_delivery', ['e'], 0, 0],
    ]);
  });
  it('keeps listed columns even when empty', () => {
    expect(boardColumns([], ['inspection']).map((c) => c.id)).toEqual(['inspection']);
  });
});

describe('andon stats', () => {
  it('counts calls per reason with average response and resolution times', () => {
    const rows = [
      { reason_id: 'r1', raised_at: minsAgo(60), acknowledged_at: minsAgo(50), resolved_at: minsAgo(30) },
      { reason_id: 'r1', raised_at: minsAgo(20), acknowledged_at: minsAgo(0), resolved_at: null },
      { reason_id: 'r2', raised_at: minsAgo(5), acknowledged_at: null, resolved_at: null },
    ];
    expect(andonStats(rows, [{ id: 'r1', name: 'Spares', sort_order: 1, active: true }])).toEqual([
      { reasonId: 'r1', name: 'Spares', calls: 2, open: 1, avgToAcknowledge: 15, avgToResolve: 30 },
      { reasonId: 'r2', name: 'Unknown reason', calls: 1, open: 1, avgToAcknowledge: null, avgToResolve: null },
    ]);
  });
});
