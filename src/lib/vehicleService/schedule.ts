/**
 * Technician scheduling (KAN-93, TPS: level the work, finish before starting).
 *
 * - A problem is scheduled with a technician and a planned start; the planned end is the remaining
 *   estimate counted forward in shop working time.
 * - Never before the problem can be worked on (spares ETA, vendor due date).
 * - Day board: each technician's planned work on a day, hours booked against the working day, and
 *   warnings (overbooked, overlapping, planned before the spares or vendor date, ends after the promise).
 */
import { currentExpected } from './delivery.ts';
import { dayIntervals, workingInstantAfter } from './calendar.ts';
import { logMinutes } from './durations.ts';
import type { JobCard, Problem, ShopCalendar, StageLog } from './types.ts';

const ms = (iso: string) => Date.parse(iso);

/** Why a problem cannot be scheduled yet; null when it can. */
export function scheduleBlocker(p: Pick<Problem, 'approval' | 'status' | 'spares_state' | 'outsourced' | 'outsource_sent_at' | 'outsource_returned_at' | 'estimated_hours'>): string | null {
  if (p.approval !== 'approved' || p.status !== 'open') return 'Only approved, open problems are scheduled.';
  // KAN-241: hours first (slot length, deviations, delivery date), mirrors vs_schedule_problem.
  if (missingEstimate(p)) return 'Enter the hours first.';
  if (p.spares_state === 'not_available') return 'The spares are not available: quote a substitute or record the customer’s decline.';
  if (p.spares_state === 'not_checked' || p.spares_state === 'to_order') return 'Check or order the spares first.';
  if (p.outsourced && !p.outsource_returned_at && !p.outsource_sent_at) return 'Send the work to the vendor first.';
  return null;
}

/** The earliest the work can start (ms): the spares ETA or the vendor due date; null = any time. */
export function earliestStart(p: Pick<Problem, 'spares_state' | 'spares_eta' | 'outsourced' | 'outsource_sent_at' | 'outsource_returned_at' | 'outsource_due_at'>): number | null {
  let t: number | null = null;
  if (p.spares_state === 'ordered' && p.spares_eta) t = ms(p.spares_eta);
  if (p.outsourced && p.outsource_sent_at && !p.outsource_returned_at && p.outsource_due_at) t = Math.max(t ?? 0, ms(p.outsource_due_at));
  return t;
}

/** Remaining estimate in minutes (estimate less time already logged on the problem). */
export function remainingMinutes(p: Pick<Problem, 'id' | 'estimated_hours'>, logs: StageLog[], now: number): number {
  const logged = logs.filter((l) => l.problem_id === p.id).reduce((s, l) => s + logMinutes(l, new Date(now)), 0);
  return Math.max(0, Number(p.estimated_hours ?? 0) * 60 - logged);
}

/** Planned end: the remaining minutes counted forward from the start in shop working time. */
export function plannedEnd(calendar: ShopCalendar | null, start: number, minutes: number): number | null {
  return workingInstantAfter(calendar, start, minutes);
}

/** The first working instant at or after `t` (t itself without a calendar or when it is working time). */
export function nextWorkingInstant(calendar: ShopCalendar | null, t: number): number | null {
  // One working millisecond after t, less that millisecond, lands on the next working instant.
  const after = workingInstantAfter(calendar, t, 1 / 60000);
  return after === null ? null : after - 1;
}

/**
 * Next free slot for a technician: after now, after the problem's earliest start, and after the
 * technician's last planned end (other problems), snapped to working time.
 */
export function nextFreeSlot(
  calendar: ShopCalendar | null,
  technicianPlans: Array<Pick<Problem, 'id' | 'planned_end_at'>>,
  problemId: string,
  earliest: number | null,
  now: number,
): number | null {
  const lastEnd = technicianPlans
    .filter((p) => p.id !== problemId && p.planned_end_at)
    .reduce((m, p) => Math.max(m, ms(p.planned_end_at as string)), 0);
  return nextWorkingInstant(calendar, Math.max(now, earliest ?? 0, lastEnd));
}

export type PlanWarning = 'before_available' | 'after_promise' | 'overlap';

export const PLAN_WARNING_LABEL: Record<PlanWarning, string> = {
  before_available: 'Planned before the spares or vendor date',
  after_promise: 'Ends after the customer’s expected time',
  overlap: 'Overlaps other work for this technician',
};

export interface PlannedItem {
  problem: Problem;
  card: Pick<JobCard, 'id' | 'job_card_no' | 'customer_name' | 'expected_delivery_at' | 'revised_delivery_at' | 'delivered_at'> & Partial<Pick<JobCard, 'firm_delivery_at'>>;
}

/** Warnings for one scheduled problem against the technician's other scheduled work. */
export function planWarnings(item: PlannedItem, others: PlannedItem[]): PlanWarning[] {
  const p = item.problem;
  if (!p.planned_start_at || !p.planned_end_at) return [];
  const start = ms(p.planned_start_at);
  const end = ms(p.planned_end_at);
  const out: PlanWarning[] = [];
  const earliest = earliestStart(p);
  if (earliest !== null && start < earliest) out.push('before_available');
  const promise = currentExpected(item.card);
  if (promise && end > ms(promise)) out.push('after_promise');
  const overlaps = others.some((o) => {
    const q = o.problem;
    if (q.id === p.id || q.technician_id !== p.technician_id || !q.planned_start_at || !q.planned_end_at) return false;
    return ms(q.planned_start_at) < end && start < ms(q.planned_end_at);
  });
  if (overlaps) out.push('overlap');
  return out;
}

/** Overlap of [a, b) with the day's working intervals, in minutes. */
function workingOverlap(intervals: Array<[number, number]>, a: number, b: number): number {
  return intervals.reduce((s, [x, y]) => s + Math.max(0, Math.min(b, y) - Math.max(a, x)), 0) / 60000;
}

export interface DayLoad {
  /** Working minutes in the day (0 on a holiday or closed day; null without a calendar). */
  availableMinutes: number | null;
  /** Planned minutes falling inside the day's working time. */
  bookedMinutes: number;
  overbooked: boolean;
}

/**
 * A technician's load on a day: planned minutes inside the working day against the working day.
 * Without a calendar the whole planned span on that date counts, and nothing is overbooked.
 */
export function dayLoad(calendar: ShopCalendar | null, date: string, plans: Array<Pick<Problem, 'planned_start_at' | 'planned_end_at'>>): DayLoad {
  const scheduled = plans.filter((p) => p.planned_start_at && p.planned_end_at);
  if (!calendar) {
    const dayStart = Date.parse(`${date}T00:00:00`);
    const span: Array<[number, number]> = [[dayStart, dayStart + 86400000]];
    return { availableMinutes: null, bookedMinutes: Math.round(scheduled.reduce((s, p) => s + workingOverlap(span, ms(p.planned_start_at as string), ms(p.planned_end_at as string)), 0)), overbooked: false };
  }
  const intervals = dayIntervals(calendar, date);
  const availableMinutes = Math.round(intervals.reduce((s, [a, b]) => s + (b - a), 0) / 60000);
  const bookedMinutes = Math.round(scheduled.reduce((s, p) => s + workingOverlap(intervals, ms(p.planned_start_at as string), ms(p.planned_end_at as string)), 0));
  return { availableMinutes, bookedMinutes, overbooked: bookedMinutes > availableMinutes };
}

/** True when the planned span touches the date's working day (or the calendar date without a calendar). */
export function onDay(calendar: ShopCalendar | null, date: string, p: Pick<Problem, 'planned_start_at' | 'planned_end_at'>): boolean {
  if (!p.planned_start_at || !p.planned_end_at) return false;
  const a = ms(p.planned_start_at);
  const b = ms(p.planned_end_at);
  if (!calendar) {
    const dayStart = Date.parse(`${date}T00:00:00`);
    return a < dayStart + 86400000 && b > dayStart;
  }
  const intervals = dayIntervals(calendar, date);
  return intervals.some(([x, y]) => a < y && b > x) || (a === b && intervals.some(([x, y]) => a >= x && a <= y));
}

/** No estimate: a scheduled slot would have no length, so the plan says nothing (KAN-104). */
export const missingEstimate = (p: Pick<Problem, 'estimated_hours'>): boolean => !(Number(p.estimated_hours ?? 0) > 0);

/**
 * A planned inspection (KAN-110) as a plan item, so the day board books its time and checks overlaps
 * like a problem. Its id is the job card id; it is never waiting for spares or a vendor.
 */
export function inspectionPlan(card: PlannedItem['card'] & Pick<JobCard, 'inspection_technician_id' | 'inspection_planned_start_at' | 'inspection_planned_end_at'>): PlannedItem {
  const problem = {
    id: card.id,
    description: 'Inspection',
    technician_id: card.inspection_technician_id ?? null,
    planned_start_at: card.inspection_planned_start_at ?? null,
    planned_end_at: card.inspection_planned_end_at ?? null,
    approval: 'approved',
    status: 'open',
    spares_state: 'in_hand',
    spares_eta: null,
    outsourced: false,
    outsource_sent_at: null,
    outsource_due_at: null,
    outsource_returned_at: null,
    estimated_hours: null,
  } as unknown as Problem;
  return { problem, card };
}

/** Open job cards in Inspection whose inspection is not finished and not planned yet (KAN-110). */
export const inspectionToPlan = (card: Pick<JobCard, 'status' | 'phase' | 'inspection_done_at' | 'inspection_planned_start_at'>): boolean =>
  card.status === 'open' && card.phase === 'inspection' && !card.inspection_done_at && !card.inspection_planned_start_at;
