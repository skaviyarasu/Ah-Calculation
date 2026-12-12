/**
 * KAN-123: spares picked by the technician at the time of the repair (electronics).
 * The customer approves the repair and labour, optionally with a spares limit (incl. GST);
 * the technician fits spares from the price list, priced by the list, until the limit.
 */
import type { ComponentSpare, Spare, UnitKind } from './types.ts';
import { paise } from './quote.ts';
import { fitsUnitKind } from './register.ts';

/** The price list a job card's technician picks from: its service type's active spares for its unit's component or for all. */
export function priceListFor(items: ComponentSpare[], serviceTypeId: string, unitKind: UnitKind | null | undefined): ComponentSpare[] {
  return items
    .filter((s) => s.active && s.service_type_id === serviceTypeId && fitsUnitKind(s, unitKind))
    .sort((a, b) => a.description.localeCompare(b.description));
}

/** A spare line incl. GST, rounded like the database (per line, to paise). */
export const spareWithGst = (s: Pick<Spare, 'quantity' | 'unit_price' | 'gst_pct'>): number =>
  paise(paise(Number(s.quantity) * Number(s.unit_price)) * (1 + Number(s.gst_pct) / 100));

/** Spares on a job card so far, incl. GST. */
export const sparesUsed = (spares: Pick<Spare, 'quantity' | 'unit_price' | 'gst_pct'>[]): number => paise(spares.reduce((sum, s) => sum + spareWithGst(s), 0));

export interface SparesLimitState {
  limit: number | null;
  used: number;
  /** Left under the limit; null without a limit. */
  left: number | null;
  over: boolean;
}

export function sparesLimitState(limit: number | null | undefined, spares: Pick<Spare, 'quantity' | 'unit_price' | 'gst_pct'>[]): SparesLimitState {
  const used = sparesUsed(spares);
  if (limit === null || limit === undefined) return { limit: null, used, left: null, over: false };
  const lim = Number(limit);
  return { limit: lim, used, left: paise(Math.max(0, lim - used)), over: used > lim };
}

/** Matches a price list entry against what the technician types (description or part no.). */
export const matchesSpare = (s: Pick<ComponentSpare, 'description' | 'part_no'>, query: string): boolean => {
  const q = query.trim().toLowerCase();
  return !q || s.description.toLowerCase().includes(q) || (s.part_no ?? '').toLowerCase().includes(q);
};
