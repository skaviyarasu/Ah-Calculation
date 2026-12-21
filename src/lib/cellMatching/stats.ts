/**
 * Batch statistics for the cell matching module (KAN-169).
 *
 * Cells are compared with their own batch, not only with fixed bands: a robust z-score
 * (median and MAD) finds the odd cell even when the whole batch is good or weak.
 * Pure functions only.
 */

/** Median of the finite values; NaN when there are none. */
export function median(values: number[]): number {
  const xs = values.filter(Number.isFinite).sort((a, b) => a - b);
  if (!xs.length) return Number.NaN;
  const m = xs.length >> 1;
  return xs.length % 2 ? xs[m] : (xs[m - 1] + xs[m]) / 2;
}

/** Median absolute deviation scaled to match a standard deviation for normal data (x 1.4826). */
export function mad(values: number[]): number {
  const m = median(values);
  return median(values.filter(Number.isFinite).map((x) => Math.abs(x - m))) * 1.4826;
}

export interface OutlierOptions {
  /** A cell is flagged when |robust z| is above this. Default 3. */
  zLimit?: number;
  /**
   * Smallest spread used for the z-score, in the value's unit. Stops a very tight batch
   * (MAD near 0) from flagging cells that differ by a rounding step.
   */
  minSpread?: number;
  /** Which side counts as bad: 'high' (resistance, self-discharge), 'low' (capacity, Mid_V) or 'both'. */
  side?: 'high' | 'low' | 'both';
}

export interface Outlier {
  id: string;
  value: number;
  z: number;
}

export interface OutlierReport {
  median: number;
  spread: number;
  outliers: Outlier[];
}

/** Cells far from their batch median on one value. Missing values are ignored. */
export function batchOutliers(items: Array<{ id: string; value: number | null | undefined }>, opts: OutlierOptions = {}): OutlierReport {
  const { zLimit = 3, minSpread = 0, side = 'both' } = opts;
  const present = items.filter((x): x is { id: string; value: number } => typeof x.value === 'number' && Number.isFinite(x.value));
  const values = present.map((x) => x.value);
  const m = median(values);
  const spread = Math.max(mad(values), minSpread);
  if (!present.length || !(spread > 0)) return { median: m, spread, outliers: [] };
  const outliers = present
    .map((x) => ({ id: x.id, value: x.value, z: (x.value - m) / spread }))
    .filter((o) => (side === 'high' ? o.z > zLimit : side === 'low' ? o.z < -zLimit : Math.abs(o.z) > zLimit))
    .sort((a, b) => Math.abs(b.z) - Math.abs(a.z));
  return { median: m, spread, outliers };
}

/** Reason text for a flagged cell, for example "resistance 9.4 mOhm against batch 6.2". */
export function outlierReason(label: string, unit: string, value: number, batchMedian: number, dp = 1): string {
  return `${label} ${value.toFixed(dp)} ${unit} against batch ${batchMedian.toFixed(dp)}`;
}
