/**
 * Self-discharge from two dated open-voltage readings (KAN-169, gap item 3 of DATA-7).
 *
 * First reading at put-away after the rest, second at IR and voltage sorting. The real reading
 * in mV is needed: a sorting range is too coarse for mV per day. A leaking cell drains its group
 * week by week, so its group reaches cut-off first; flagged cells stay out of packs.
 */
import { batchOutliers, type OutlierReport } from './stats.ts';

export interface VoltageReading {
  mv: number;
  at: Date;
}

export interface SelfDischargeOptions {
  /** Smallest gap between the readings for a value, in days (reference data). Default 7. */
  minDays?: number;
}

export interface SelfDischargeResult {
  /** mV lost per day (positive = voltage dropped); null when not worked out. */
  mvPerDay: number | null;
  days: number;
  reason: string | null;
}

const DAY_MS = 86_400_000;

export function selfDischarge(first: VoltageReading, second: VoltageReading, opts: SelfDischargeOptions = {}): SelfDischargeResult {
  const { minDays = 7 } = opts;
  const days = (second.at.getTime() - first.at.getTime()) / DAY_MS;
  if (!Number.isFinite(days) || days <= 0) return { mvPerDay: null, days, reason: 'Second reading is not after the first' };
  if (!Number.isFinite(first.mv) || !Number.isFinite(second.mv)) return { mvPerDay: null, days, reason: 'Reading missing' };
  if (days < minDays) return { mvPerDay: null, days, reason: `Readings ${days.toFixed(1)} days apart, need at least ${minDays}` };
  return { mvPerDay: Math.round(((first.mv - second.mv) / days) * 1000) / 1000, days, reason: null };
}

/** Cells losing clearly more per day than their batch. */
export function leakingCells(items: Array<{ id: string; mvPerDay: number | null }>, zLimit = 3, minSpread = 0.1): OutlierReport {
  return batchOutliers(items.map((x) => ({ id: x.id, value: x.mvPerDay })), { zLimit, minSpread, side: 'high' });
}
