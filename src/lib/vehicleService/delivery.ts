/**
 * Delivery dates of a job card: the provisional promise given at intake (expected_delivery_at), the
 * firm promise confirmed with the quotation (KAN-91), the latest revision, and the actual delivery.
 * On-time is measured against the firm promise (the baseline; the provisional one when a card never
 * got a firm promise) and against the promise in force.
 */
import type { JobCard } from './types.ts';

type Dates = Pick<JobCard, 'expected_delivery_at' | 'revised_delivery_at' | 'delivered_at'> & Partial<Pick<JobCard, 'firm_delivery_at'>>;

/** The promise in force now: the latest revision, else the firm promise, else the provisional one. */
export const currentExpected = (c: Dates): string | null => c.revised_delivery_at ?? c.firm_delivery_at ?? c.expected_delivery_at;

/** The promise on-time is measured against: firm, else provisional. */
export const baselinePromise = (c: Dates): string | null => c.firm_delivery_at ?? c.expected_delivery_at;

export type DeliveryState = 'not_set' | 'due' | 'overdue' | 'on_time' | 'late';

export interface DeliveryInfo {
  state: DeliveryState;
  /** Promise in force (revised, else firm, else provisional). */
  expected: string | null;
  /** Minutes delivered (or, if not delivered, now) after the baseline (firm) promise; negative = early. */
  vsOriginal: number | null;
  /** Same, against the current promise. */
  vsCurrent: number | null;
  /** Revised later than the baseline promise. */
  slipped: boolean;
}

const minutesBetween = (from: string, to: number) => (to - Date.parse(from)) / 60000;

export function deliveryInfo(c: Dates, now: Date = new Date()): DeliveryInfo {
  const expected = currentExpected(c);
  const at = c.delivered_at ? Date.parse(c.delivered_at) : now.getTime();
  const baseline = baselinePromise(c);
  const vsOriginal = baseline ? minutesBetween(baseline, at) : null;
  const vsCurrent = expected ? minutesBetween(expected, at) : null;
  const slipped = Boolean(c.revised_delivery_at && baseline && Date.parse(c.revised_delivery_at) > Date.parse(baseline));
  let state: DeliveryState;
  if (c.delivered_at) state = vsCurrent !== null && vsCurrent > 0 ? 'late' : 'on_time';
  else if (vsCurrent === null) state = 'not_set';
  else state = vsCurrent > 0 ? 'overdue' : 'due';
  return { state, expected, vsOriginal, vsCurrent, slipped };
}

export const DELIVERY_LABEL: Record<DeliveryState, string> = {
  not_set: 'No delivery date',
  due: 'Due',
  overdue: 'Overdue',
  on_time: 'Delivered on time',
  late: 'Delivered late',
};
