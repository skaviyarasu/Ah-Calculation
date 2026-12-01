/**
 * Delivery dates of a job card: the original expected delivery, the latest revision, and the
 * actual delivery. Lateness is measured against both the original and the current promise.
 */
import type { JobCard } from './types.ts';

type Dates = Pick<JobCard, 'expected_delivery_at' | 'revised_delivery_at' | 'delivered_at'>;

/** The promise in force now: the latest revision, else the original. */
export const currentExpected = (c: Dates): string | null => c.revised_delivery_at ?? c.expected_delivery_at;

export type DeliveryState = 'not_set' | 'due' | 'overdue' | 'on_time' | 'late';

export interface DeliveryInfo {
  state: DeliveryState;
  /** Current promise (revised, else original). */
  expected: string | null;
  /** Minutes delivered (or, if not delivered, now) after the original promise; negative = early. */
  vsOriginal: number | null;
  /** Same, against the current promise. */
  vsCurrent: number | null;
  /** Revised later than the original promise. */
  slipped: boolean;
}

const minutesBetween = (from: string, to: number) => (to - Date.parse(from)) / 60000;

export function deliveryInfo(c: Dates, now: Date = new Date()): DeliveryInfo {
  const expected = currentExpected(c);
  const at = c.delivered_at ? Date.parse(c.delivered_at) : now.getTime();
  const vsOriginal = c.expected_delivery_at ? minutesBetween(c.expected_delivery_at, at) : null;
  const vsCurrent = expected ? minutesBetween(expected, at) : null;
  const slipped = Boolean(c.revised_delivery_at && c.expected_delivery_at && Date.parse(c.revised_delivery_at) > Date.parse(c.expected_delivery_at));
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
