/**
 * Batch outliers, Mid_V and self-discharge (KAN-169 criteria 2, 3 and 6).
 */
import { describe, expect, it } from 'vitest';
import { midVReport, numericValue } from '../../src/lib/cellMatching/midV.ts';
import { leakingCells, selfDischarge } from '../../src/lib/cellMatching/selfDischarge.ts';
import { batchOutliers, mad, median, outlierReason } from '../../src/lib/cellMatching/stats.ts';

// corrected Fast_R of the 25 LFP cells of 20 Dec 2026
const fastR = [9.4, 6.3, 6.6, 5.9, 6.2, 5.0, 5.6, 5.8, 6.3, 6.3, 5.8, 4.9, 5.0, 5.9, 6.0, 6.6, 5.3, 5.2, 5.6, 7.6, 8.7, 7.4, 7.1, 6.2, 9.6];

describe('batch outliers', () => {
  it('median and MAD', () => {
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 2, 3])).toBe(2.5);
    expect(median([])).toBeNaN();
    expect(mad([1, 1, 1])).toBe(0);
  });

  it('finds the high-resistance cells of the LFP batch: 0-5-25 and 0-5-1', () => {
    const r = batchOutliers(fastR.map((v, k) => ({ id: `0-5-${k + 1}`, value: v })), { side: 'high' });
    expect(r.median).toBe(6.2);
    expect(r.outliers.map((o) => o.id)).toEqual(['0-5-25', '0-5-1']);
    expect(outlierReason('resistance', 'mOhm', 9.4, r.median)).toBe('resistance 9.4 mOhm against batch 6.2');
  });

  it('ignores missing values and a batch with no spread', () => {
    expect(batchOutliers([{ id: 'a', value: null }, { id: 'b', value: 5 }]).outliers).toEqual([]);
    expect(batchOutliers([{ id: 'a', value: 5 }, { id: 'b', value: 5 }]).outliers).toEqual([]);
  });
});

describe('Mid_V (NMC)', () => {
  it('reads numbers from a flattened export row; blank and *** are null', () => {
    expect(numericValue({ '3Mid_V(mV)': '3684' }, '3Mid_V(mV)')).toBe(3684);
    expect(numericValue({ '3Mid_V(mV)': '***' }, '3Mid_V(mV)')).toBeNull();
    expect(numericValue({}, '3Mid_V(mV)')).toBeNull();
  });

  it('REDCELL pattern: cells 10 mV or more below the batch median, empty channels skipped', () => {
    const cells = [...Array.from({ length: 20 }, (_, k) => ({ id: `n${k}`, midV: 3684 + (k % 5) - 2 })), { id: 'x1', midV: 3652 }, { id: 'x2', midV: 3665 }, { id: 'empty', midV: 0 }];
    const r = midVReport(cells);
    expect(r.median).toBe(3684);
    expect(r.low.map((c) => [c.id, c.belowMv])).toEqual([['x1', 32], ['x2', 19]]);
  });
});

describe('self-discharge', () => {
  const at = (d: string) => new Date(`${d}T10:00:00Z`);

  it('mV lost per day between two readings', () => {
    expect(selfDischarge({ mv: 3340, at: at('2026-12-01') }, { mv: 3326, at: at('2026-12-15') })).toEqual({ mvPerDay: 1, days: 14, reason: null });
  });

  it('no value below the minimum gap (reference data, default 7 days) or with readings out of order', () => {
    expect(selfDischarge({ mv: 3340, at: at('2026-12-01') }, { mv: 3338, at: at('2026-12-04') }).reason).toBe('Readings 3.0 days apart, need at least 7');
    expect(selfDischarge({ mv: 3340, at: at('2026-12-01') }, { mv: 3338, at: at('2026-12-04') }, { minDays: 3 }).mvPerDay).toBeCloseTo(0.667, 3);
    expect(selfDischarge({ mv: 3340, at: at('2026-12-05') }, { mv: 3338, at: at('2026-12-04') }).reason).toBe('Second reading is not after the first');
  });

  it('flags the leaking cell of a lot', () => {
    const items = [...Array.from({ length: 12 }, (_, k) => ({ id: `c${k}`, mvPerDay: 0.4 + (k % 3) * 0.05 })), { id: 'leak', mvPerDay: 2.5 }, { id: 'early', mvPerDay: null }];
    expect(leakingCells(items).outliers.map((o) => o.id)).toEqual(['leak']);
  });
});
