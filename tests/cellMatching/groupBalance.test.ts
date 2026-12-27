import { describe, expect, it } from 'vitest';
import { applySwap, bestSwap, demoGrid, emptyGrid, iterate, packStat, resizeGrid, rowStat, tableRows, type Grid } from '../../src/lib/cellMatching/groupBalance.ts';

const c = (ah: number, ir: number | null = null, v: number | null = null) => ({ ah, v, ir });

describe('KAN-246 rowStat / packStat', () => {
  it('adds the Ah, averages the voltage and puts the IR in parallel', () => {
    const r = rowStat([c(15000, 4, 3.3), c(15100, 6, 3.31)]);
    expect(r.totalAh).toBe(30100);
    expect(r.avgV).toBeCloseTo(3.305);
    expect(r.groupR).toBeCloseTo(2.4); // 1 / (1/4 + 1/6)
    expect(r.irGap).toBeCloseTo(2);
  });

  it('finds the highest and lowest group and the gaps', () => {
    const s = packStat([[c(15000, 5), c(15000, 5)], [c(15050, 4), c(15000, 6)]], { toleranceMah: 20, irGapMohm: 1 });
    expect(s.rMax).toBe(1);
    expect(s.rMin).toBe(0);
    expect(s.ahSpread).toBe(50);
    expect(s.ahOk).toBe(false);
    expect(s.worstIrGap).toBeCloseTo(2);
    expect(s.worstIrRow).toBe(1);
    expect(s.irOk).toBe(false);
    expect(s.hasIr).toBe(true);
  });

  it('has no resistance figures unless every cell has an IR', () => {
    const s = packStat([[c(15000, 5)], [c(15000, null)]]);
    expect(s.hasIr).toBe(false);
    expect(s.rSpreadMicro).toBeNull();
    expect(s.irOk).toBeNull();
  });

  it('keeps typed values when the pack size changes', () => {
    const g = resizeGrid([[c(1, 2)]], 2, 2);
    expect(g[0][0]).toEqual(c(1, 2));
    expect(g[1][1]).toEqual({ ah: null, v: null, ir: null });
    expect(emptyGrid(3, 2).flat()).toHaveLength(6);
  });
});

describe('KAN-246 bestSwap / iterate', () => {
  it('suggests the swap that evens the Ah, like the Job Optimizer, when there is no IR', () => {
    const g: Grid = [[c(15100), c(15000)], [c(14900), c(15000)]];
    const s = bestSwap(g)!;
    expect(s.before.ahSpread).toBe(200);
    expect(s.after.ahSpread).toBe(0);
    expect(applySwap(g, s).map((r) => r.reduce((t, x) => t + (x.ah as number), 0))).toEqual([30000, 30000]);
  });

  it('with IR, keeps the IR gap inside each group within the tolerance before evening the Ah', () => {
    // group 1 has a 4 and a 6 (gap 2), group 2 a 4 and a 6: swapping the 6 of group 1 with the 4 of group 2
    // gives 4+4 and 6+6 (gaps 0); the Ah is the same in every cell, so nothing else changes
    const g: Grid = [[c(15000, 4), c(15000, 6)], [c(15000, 4), c(15000, 6)]];
    const s = bestSwap(g, { irGapMohm: 1 })!;
    expect(s.after.irOk).toBe(true);
  });

  it('returns null when no swap helps', () => {
    expect(bestSwap([[c(15000, 5)], [c(15000, 5)]])).toBeNull();
    expect(bestSwap(emptyGrid(2, 2))).toBeNull();
  });

  it('balances a 16S4P pack of one grade within 20 mAh with an even group resistance', () => {
    const g = demoGrid(16, 4, 7);
    const before = packStat(g);
    const { grid, swaps } = iterate(g);
    const after = packStat(grid);
    expect(swaps).toBeGreaterThan(0);
    expect(after.ahOk).toBe(true);
    expect(after.irOk).toBe(true);
    expect(after.rSpreadMicro!).toBeLessThan(before.rSpreadMicro! / 3);
    // the same cells, only moved
    const key = (x: Grid) => x.flat().map((y) => `${y.ah}/${y.ir}`).sort().join();
    expect(key(grid)).toBe(key(g));
  }, 60_000);
});

describe('KAN-246 tableRows', () => {
  it('writes each cell as Ah|V|IR with the group totals', () => {
    const g: Grid = [[c(15000, 5, 3.3)], [c(15010, 5, 3.31)]];
    const rows = tableRows(g, packStat(g));
    expect(rows[0]).toEqual(['Series/Parallel', 'P1', 'Total AH', 'Avg V', 'Total V', 'Group R (mOhm)', 'IR gap (mOhm)']);
    expect(rows[1]).toEqual(['S1', '15000|3.3|5', 15000, '3.300', '3.300', '5.000', '0.00']);
  });
});
