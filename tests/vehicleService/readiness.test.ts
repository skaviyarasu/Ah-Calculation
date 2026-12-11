import { describe, expect, it } from 'vitest';
import {
  phaseBlocker,
  problemReadiness,
  projectCard,
  rankPriority,
  startBlocker,
  waitingByReason,
  waitingInfo,
  workingInstantAfter,
} from '../../src/lib/vehicleService/index.ts';
import type { BoardItem, JobCard, JobCardBundle, Problem, ShopCalendar, ShopHours, StageLog } from '../../src/lib/vehicleService/index.ts';

// India Standard Time is UTC+5:30. 7 Dec 2026 is a Monday.
const ist = (local: string) => new Date(`${local}+05:30`).toISOString();
const monSat: ShopHours[] = [1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, opens: '09:00:00', closes: '18:00:00', break_start: null, break_end: null }));
const cal: ShopCalendar = { id: 'default', branch_id: null, time_zone: 'Asia/Kolkata', hours: monSat, holidays: [] };

const problem = (over: Partial<Problem> = {}): Problem =>
  ({
    id: 'p1',
    job_card_id: 'jc',
    description: 'Battery weak',
    status: 'open',
    approval: 'approved',
    estimated_hours: 2,
    problem_type_id: null,
    needs_analysis: false,
    analysis_done_at: null,
    spares_state: 'in_hand',
    spares_eta: null,
    outsourced: false,
    outsource_vendor_id: null,
    outsource_sent_at: null,
    outsource_due_at: null,
    outsource_returned_at: null,
    ...over,
  }) as Problem;

const card = (over: Partial<JobCard> = {}): JobCard =>
  ({ id: 'jc', status: 'open', phase: 'scheduled', received_at: ist('2026-12-07T09:00'), expected_delivery_at: ist('2026-12-08T18:00'), firm_delivery_at: null, revised_delivery_at: null, delivered_at: null, ...over }) as JobCard;

const now = Date.parse(ist('2026-12-07T10:00'));
const opts = { now, calendar: cal, problemTypes: [], bufferHours: 4 };

describe('readiness of a problem', () => {
  it('names the first thing in the way', () => {
    expect(problemReadiness(problem({ approval: 'declined' }))).toBeNull();
    expect(problemReadiness(problem({ approval: 'pending' }))).toBe('decision');
    expect(problemReadiness(problem({ spares_state: 'not_checked' }))).toBe('spares_not_checked');
    expect(problemReadiness(problem({ spares_state: 'to_order' }))).toBe('spares_to_order');
    expect(problemReadiness(problem({ outsourced: true }))).toBe('to_send');
    expect(problemReadiness(problem({ spares_state: 'ordered', spares_eta: ist('2026-12-08T10:00') }))).toBe('spares_ordered');
    expect(problemReadiness(problem({ outsourced: true, outsource_sent_at: ist('2026-12-07T09:30') }))).toBe('at_vendor');
    expect(problemReadiness(problem({ outsourced: true, outsource_sent_at: ist('2026-12-07T09:30'), outsource_returned_at: ist('2026-12-07T09:45') }))).toBe('ready');
    expect(problemReadiness(problem())).toBe('ready');
  });

  it('blocks the move into In service until every approved problem is ready', () => {
    expect(startBlocker([problem(), problem({ approval: 'declined', spares_state: 'to_order' })])).toBeNull();
    expect(startBlocker([problem(), problem({ spares_state: 'ordered', spares_eta: ist('2026-12-08T10:00') })])).toMatch(/1 problem still waits/);
    const bundle = { card: card(), problems: [problem({ spares_state: 'to_order' })], checks: [] } as unknown as JobCardBundle;
    expect(phaseBlocker(bundle, { canManageJobCards: true } as never)).toMatch(/Not ready to start/);
    expect(phaseBlocker({ ...bundle, problems: [problem()] } as JobCardBundle, { canManageJobCards: true } as never)).toBeNull();
  });
});

describe('working time forwards', () => {
  it('skips the night and Sunday', () => {
    expect(new Date(workingInstantAfter(cal, ist('2026-12-07T17:00'), 120) as number).toISOString()).toBe(ist('2026-12-08T10:00'));
    expect(new Date(workingInstantAfter(cal, ist('2026-12-12T17:00'), 120) as number).toISOString()).toBe(ist('2026-12-14T10:00'));
    expect(new Date(workingInstantAfter(cal, ist('2026-12-07T06:00'), 60) as number).toISOString()).toBe(ist('2026-12-07T10:00'));
    expect(workingInstantAfter(null, 0, 60)).toBe(3600000);
  });
});

describe('projected finish and slack', () => {
  it('adds the remaining estimate after spares arrive, in working time', () => {
    const p = problem({ spares_state: 'ordered', spares_eta: ist('2026-12-08T17:00') });
    const x = projectCard(card(), [p], [], opts);
    // Spares at 17:00, 2 h of work: 1 h before closing, 1 h next morning.
    expect(new Date(x.finishAt as number).toISOString()).toBe(ist('2026-12-09T10:00'));
    expect(x.slackMinutes).toBe(-60); // promise 8 Dec 18:00; 1 working hour past it
    expect(x.status).toBe('will_be_late');
    // Arriving at 16:00 finishes exactly at closing on the promise: no slack, at risk.
    const y = projectCard(card(), [{ ...p, spares_eta: ist('2026-12-08T16:00') }], [], opts);
    expect(y.slackMinutes).toBe(0);
    expect(y.status).toBe('at_risk');
  });

  it('subtracts time already logged and uses the latest problem', () => {
    const logs = [{ id: 'l', job_card_id: 'jc', stage_id: 's', problem_id: 'p1', technician_id: null, started_at: ist('2026-12-07T09:00'), ended_at: ist('2026-12-07T10:00'), notes: null }] as StageLog[];
    const x = projectCard(card(), [problem(), problem({ id: 'p2', estimated_hours: 4 })], logs, opts);
    expect(new Date(x.finishAt as number).toISOString()).toBe(ist('2026-12-07T14:00'));
    expect(x.slackMinutes).toBe(4 * 60 + 9 * 60);
    expect(x.status).toBe('on_track');
  });

  it('is at risk when the slack is under the buffer, late once the promise has passed', () => {
    const tight = card({ expected_delivery_at: ist('2026-12-07T14:00') });
    expect(projectCard(tight, [problem()], [], opts).status).toBe('at_risk');
    const past = card({ expected_delivery_at: ist('2026-12-07T09:30') });
    expect(projectCard(past, [problem()], [], opts).status).toBe('late');
  });

  it('needs an action when spares are not ordered or the work is not sent, even with plenty of slack', () => {
    const far = card({ expected_delivery_at: ist('2026-12-20T18:00') });
    const x = projectCard(far, [problem({ spares_state: 'to_order' })], [], opts);
    expect(x.status).toBe('action');
    expect(x.finishAt).toBeNull();
    const typed = projectCard(far, [problem({ outsourced: true, problem_type_id: 't' })], [], { ...opts, problemTypes: [{ id: 't', outsource_days: 3 }] });
    expect(typed.status).toBe('action');
    expect(typed.finishAt).not.toBeNull();
  });

  it('counts the vendor due date', () => {
    const p = problem({ outsourced: true, outsource_sent_at: ist('2026-12-07T09:30'), outsource_due_at: ist('2026-12-10T12:00') });
    const x = projectCard(card({ expected_delivery_at: ist('2026-12-11T18:00') }), [p], [], opts);
    expect(new Date(x.finishAt as number).toISOString()).toBe(ist('2026-12-10T14:00'));
    expect(x.status).toBe('blocked');
  });
});

describe('ranking', () => {
  const row = (id: string, actionNeeded: boolean, slackMinutes: number | null) => ({
    id,
    received_at: ist('2026-12-07T09:00'),
    projection: { problems: [], finishAt: null, promiseAt: null, slackMinutes, actionNeeded, status: 'on_track' as const },
  });
  it('puts action needed first, then the smallest slack, unknown slack last', () => {
    const ranked = rankPriority([row('a', false, 600), row('b', true, 5000), row('c', false, -30), row('d', false, null), row('e', false, 60)]);
    expect(ranked.map((r) => r.id)).toEqual(['b', 'c', 'e', 'a', 'd']);
  });
});

describe('waiting', () => {
  const reasons = [{ id: 'r1', name: 'No technician free' }];
  const item = (over: Partial<BoardItem> = {}) => ({ card: card(), problems: [problem()], stageLogs: [], wait: null, ...over }) as BoardItem;
  it('derives the obvious reason before the recorded one', () => {
    expect(waitingInfo(item({ problems: [problem({ spares_state: 'ordered', spares_eta: ist('2026-12-08T10:00') })] }), reasons).reason).toBe('Waiting for spares');
    expect(waitingInfo(item({ problems: [problem({ approval: 'pending' })] }), reasons).reason).toBe('Awaiting the customer’s decision');
    const wait = { id: 'w', job_card_id: 'jc', reason_id: 'r1', note: null, started_at: ist('2026-12-07T09:30'), ended_at: null };
    expect(waitingInfo(item({ wait }), reasons)).toEqual({ reason: 'No technician free', derived: false, since: wait.started_at });
    const running = [{ id: 'l', job_card_id: 'jc', stage_id: 's', problem_id: null, technician_id: null, started_at: ist('2026-12-07T09:45'), ended_at: null, notes: null }] as StageLog[];
    expect(waitingInfo(item({ wait, stageLogs: running }), reasons).reason).toBeNull();
  });

  it('adds up recorded waiting per reason', () => {
    const waits = [
      { id: 'a', job_card_id: 'x', reason_id: 'r1', note: null, started_at: ist('2026-12-07T09:00'), ended_at: ist('2026-12-07T10:00') },
      { id: 'b', job_card_id: 'y', reason_id: 'r1', note: null, started_at: ist('2026-12-07T09:00'), ended_at: ist('2026-12-07T09:30') },
    ];
    expect(waitingByReason(waits, reasons)).toEqual([{ name: 'No technician free', count: 2, minutes: 90 }]);
  });
});
