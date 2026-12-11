import { describe, expect, it } from 'vitest';
import { dayLoad, earliestStart, nextFreeSlot, onDay, planWarnings, plannedEnd, projectCard, remainingMinutes, scheduleBlocker } from '../../src/lib/vehicleService/index.ts';
import type { JobCard, Problem, ShopCalendar, ShopHours, StageLog } from '../../src/lib/vehicleService/index.ts';

// India Standard Time is UTC+5:30. 7 Dec 2026 is a Monday; Sunday is closed.
const ist = (local: string) => new Date(`${local}+05:30`).toISOString();
const t = (local: string) => Date.parse(ist(local));
const monSat: ShopHours[] = [1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, opens: '09:00:00', closes: '18:00:00', break_start: '13:00:00', break_end: '14:00:00' }));
const cal: ShopCalendar = { id: 'default', branch_id: null, time_zone: 'Asia/Kolkata', hours: monSat, holidays: [] };

const problem = (over: Partial<Problem> = {}): Problem =>
  ({
    id: 'p1',
    job_card_id: 'jc',
    description: 'Battery weak',
    status: 'open',
    approval: 'approved',
    estimated_hours: 2,
    technician_id: 'arun',
    problem_type_id: null,
    spares_state: 'in_hand',
    spares_eta: null,
    outsourced: false,
    outsource_vendor_id: null,
    outsource_sent_at: null,
    outsource_due_at: null,
    outsource_returned_at: null,
    planned_start_at: null,
    planned_end_at: null,
    ...over,
  }) as Problem;
const card = (over: Partial<JobCard> = {}): JobCard =>
  ({ id: 'jc', job_card_no: 'VS-1', customer_name: 'T', status: 'open', phase: 'scheduled', received_at: ist('2026-12-07T09:00'), expected_delivery_at: ist('2026-12-08T18:00'), firm_delivery_at: null, revised_delivery_at: null, delivered_at: null, ...over }) as JobCard;

describe('what can be scheduled, and from when', () => {
  it('needs an approved open problem with spares in hand or ordered, and outsourced work sent', () => {
    expect(scheduleBlocker(problem())).toBeNull();
    expect(scheduleBlocker(problem({ approval: 'declined' }))).toMatch(/approved/);
    expect(scheduleBlocker(problem({ spares_state: 'to_order' }))).toMatch(/spares/);
    expect(scheduleBlocker(problem({ spares_state: 'ordered', spares_eta: ist('2026-12-08T10:00') }))).toBeNull();
    expect(scheduleBlocker(problem({ outsourced: true }))).toMatch(/vendor/);
  });
  it('starts no earlier than the spares ETA or the vendor due date, whichever is later', () => {
    expect(earliestStart(problem())).toBeNull();
    expect(earliestStart(problem({ spares_state: 'ordered', spares_eta: ist('2026-12-08T10:00'), outsourced: true, outsource_sent_at: ist('2026-12-07T09:00'), outsource_due_at: ist('2026-12-09T12:00') }))).toBe(t('2026-12-09T12:00'));
  });
});

describe('planned end and next free slot', () => {
  it('counts the remaining estimate in working hours, skipping the break and Sunday', () => {
    expect(plannedEnd(cal, t('2026-12-07T12:00'), 120)).toBe(t('2026-12-07T15:00'));
    expect(plannedEnd(cal, t('2026-12-12T17:00'), 120)).toBe(t('2026-12-14T10:00'));
    const logs = [{ problem_id: 'p1', started_at: ist('2026-12-07T09:00'), ended_at: ist('2026-12-07T09:30') }] as StageLog[];
    expect(remainingMinutes(problem(), logs, t('2026-12-07T10:00'))).toBe(90);
  });
  it('is after now, the earliest start and the technician’s last planned end, in working time', () => {
    const plans = [{ id: 'other', planned_end_at: ist('2026-12-07T17:59') }, { id: 'p1', planned_end_at: ist('2026-12-09T10:00') }];
    expect(nextFreeSlot(cal, plans, 'p1', null, t('2026-12-07T10:00'))).toBe(t('2026-12-07T17:59'));
    expect(nextFreeSlot(cal, [{ id: 'other', planned_end_at: ist('2026-12-07T18:00') }], 'p1', null, t('2026-12-07T10:00'))).toBe(t('2026-12-08T09:00'));
    expect(nextFreeSlot(cal, [], 'p1', t('2026-12-07T13:30'), t('2026-12-07T10:00'))).toBe(t('2026-12-07T14:00'));
  });
});

describe('day board', () => {
  const plan = (id: string, from: string, to: string, over: Partial<Problem> = {}) => problem({ id, planned_start_at: ist(from), planned_end_at: ist(to), ...over });
  it('books planned working minutes against the day and flags overbooking', () => {
    const load = dayLoad(cal, '2026-12-07', [plan('a', '2026-12-07T09:00', '2026-12-07T13:00'), plan('b', '2026-12-07T14:00', '2026-12-07T18:00')]);
    expect(load).toEqual({ availableMinutes: 480, bookedMinutes: 480, overbooked: false });
    const over = dayLoad(cal, '2026-12-07', [plan('a', '2026-12-07T09:00', '2026-12-07T13:00'), plan('b', '2026-12-07T09:00', '2026-12-07T18:00')]);
    expect(over.overbooked).toBe(true);
    expect(dayLoad(cal, '2026-12-13', []).availableMinutes).toBe(0);
  });
  it('shows work spanning days on each day it touches', () => {
    const p = plan('a', '2026-12-07T17:00', '2026-12-08T10:00');
    expect(onDay(cal, '2026-12-07', p)).toBe(true);
    expect(onDay(cal, '2026-12-08', p)).toBe(true);
    expect(onDay(cal, '2026-12-09', p)).toBe(false);
    expect(dayLoad(cal, '2026-12-08', [p]).bookedMinutes).toBe(60);
  });
  it('warns before the spares date, after the promise, and on overlaps', () => {
    const a = { problem: plan('a', '2026-12-08T09:00', '2026-12-08T19:00', { spares_state: 'ordered', spares_eta: ist('2026-12-08T10:00') }), card: card() };
    const b = { problem: plan('b', '2026-12-08T11:00', '2026-12-08T12:00'), card: card() };
    expect(planWarnings(a, [a, b])).toEqual(['before_available', 'after_promise', 'overlap']);
    expect(planWarnings(b, [b])).toEqual([]);
  });
});

describe('projected finish follows the plan', () => {
  it('a planned end after the promise makes the job card Will be late', () => {
    const now = t('2026-12-07T10:00');
    const late = problem({ planned_start_at: ist('2026-12-08T17:00'), planned_end_at: ist('2026-12-09T10:00') });
    const projection = projectCard(card(), [late], [], { now, calendar: cal, problemTypes: [], bufferHours: 4 });
    expect(projection.finishAt).toBe(t('2026-12-09T10:00'));
    expect(projection.status).toBe('will_be_late');
    const early = problem({ planned_start_at: ist('2026-12-07T11:00'), planned_end_at: ist('2026-12-07T13:00') });
    expect(projectCard(card(), [early], [], { now, calendar: cal, problemTypes: [], bufferHours: 4 }).status).toBe('on_track');
  });
});
