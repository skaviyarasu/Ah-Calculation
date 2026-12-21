/**
 * Resistance stand-in from a grading-machine export: `3Mid_V(mV)` (KAN-169; owner decision
 * 21 Dec 2026 for NMC, also usable for LFP 6Ah).
 *
 * Mid_V is the cell voltage under the discharge load at half its capacity. A more resistive cell
 * sags more, so it shows a lower Mid_V at the same current. It is not affected by the sampling
 * timing that spoils (4Open - 3End) / I. Compare only within one cell model and test program:
 * the value depends on the discharge current.
 */
import { batchOutliers, type OutlierReport } from './stats.ts';

export const MID_V_COLUMN = '3Mid_V(mV)';

/** Numeric value of a flattened machine-export row, or null for blank / *** / text. */
export function numericValue(row: Record<string, unknown>, column: string): number | null {
  const raw = row[column];
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : null;
  if (typeof raw !== 'string' || raw.trim() === '') return null;
  const x = Number(raw.trim());
  return Number.isFinite(x) ? x : null;
}

export interface MidVOptions {
  /** A cell is flagged when this many mV or more below the batch median (fixed rule). Default 10. */
  belowMedianMv?: number;
  /** Ignore rows with 0 or no Mid_V (empty channels). Default true. */
  skipZero?: boolean;
}

export interface MidVReport {
  median: number;
  /** Cells at or more than belowMedianMv under the median, lowest first */
  low: Array<{ id: string; midV: number; belowMv: number }>;
  /** Same batch through the robust z-score, for comparison */
  robust: OutlierReport;
}

export function midVReport(cells: Array<{ id: string; midV: number | null }>, opts: MidVOptions = {}): MidVReport {
  const { belowMedianMv = 10, skipZero = true } = opts;
  const valid = cells.filter((c): c is { id: string; midV: number } => typeof c.midV === 'number' && Number.isFinite(c.midV) && (!skipZero || c.midV > 0));
  const robust = batchOutliers(valid.map((c) => ({ id: c.id, value: c.midV })), { side: 'low', minSpread: 1 });
  const m = robust.median;
  const low = valid
    .map((c) => ({ id: c.id, midV: c.midV, belowMv: m - c.midV }))
    .filter((c) => c.belowMv >= belowMedianMv)
    .sort((a, b) => a.midV - b.midV);
  return { median: m, low, robust };
}
