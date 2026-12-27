import { describe, expect, it } from 'vitest';
import { applySwap, bestSwap, changes, demoGrid, emptyGrid, iterate, packStat, resizeGrid, rowStat, tableRows, type Grid } from '../../src/lib/cellMatching/groupBalance.ts';

const c = (ah: number, ir: number | null = null, v: number | null = null) => ({ ah, v, ir });

describe('KAN-246 rowStat / packStat', () => {
  it('adds the Ah, averages the voltage and the IR, and puts the IR in parallel', () => {
    const r = rowStat([c(15000, 4, 3.3), c(15100, 6, 3.31)]);
    expect(r.totalAh).toBe(30100);
    expect(r.avgV).toBeCloseTo(3.305);
    expect(r.avgIr).toBeCloseTo(5);
    expect(r.groupR).toBeCloseTo(2.4); // 1 / (1/4 + 1/6)
  });

  it('finds the highest and lowest group for Ah and for IR, and the differences', () => {
    const s = packStat([[c(15000, 4), c(15000, 4)], [c(15050, 6), c(15000, 6)]], { toleranceMah: 20, irToleranceMohm: 0.05 });
    expect([s.rMax, s.rMin]).toEqual([1, 0]);
    expect(s.ahSpread).toBe(50);
    expect(s.ahOk).toBe(false);
    expect([s.irMax, s.irMin]).toEqual([1, 0]);
    expect(s.irDiff).toBeCloseTo(2);
    expect(s.irOk).toBe(false);
    expect(s.rSpreadMicro).toBeCloseTo(1000);
  });

  it('has no IR figures unless every cell has an IR', () => {
    const s = packStat([[c(15000, 5)], [c(15000, null)]]);
    expect(s.hasIr).toBe(false);
    expect(s.irDiff).toBeNull();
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
  it('moves the whole cell: Ah, voltage and IR go together', () => {
    const g: Grid = [[c(15000, 4, 3.3)], [c(15100, 6, 3.31)]];
    const out = applySwap(g, { a: [0, 0], b: [1, 0] });
    expect(out[0][0]).toEqual(c(15100, 6, 3.31));
    expect(out[1][0]).toEqual(c(15000, 4, 3.3));
  });

  it('suggests the swap that evens the Ah, like the Job Optimizer, when there is no IR', () => {
    const g: Grid = [[c(15100), c(15000)], [c(14900), c(15000)]];
    const s = bestSwap(g)!;
    expect(s.before.ahSpread).toBe(200);
    expect(s.after.ahSpread).toBe(0);
  });

  it('distributes the IR across the series even when the Ah is already even', () => {
    // all low-IR cells in S1, all high-IR cells in S2: the swap must mix them
    const g: Grid = [[c(15000, 4), c(15000, 4)], [c(15000, 6), c(15000, 6)]];
    const s = bestSwap(g)!;
    expect(s.before.irDiff).toBeCloseTo(2);
    expect(s.after.irDiff).toBeCloseTo(0);
  });

  it('improves the IR difference on the first swap, not only after the Ah is within tolerance', () => {
    const g = demoGrid(16, 4, 11);
    const s = bestSwap(g)!;
    const score = (x: typeof s.before) => (x.ahSpread as number) / 20 + (x.irDiff as number) / 0.05;
    expect(score(s.after)).toBeLessThan(score(s.before));
  });

  it('returns null when no swap helps', () => {
    expect(bestSwap([[c(15000, 5)], [c(15000, 5)]])).toBeNull();
    expect(bestSwap(emptyGrid(2, 2))).toBeNull();
  });

  it('balances a 16S4P pack: Ah within 20 mAh and average IR within 0.05 mOhm between series', () => {
    const g = demoGrid(16, 4, 7);
    const before = packStat(g);
    const { grid, swaps } = iterate(g);
    const after = packStat(grid);
    expect(swaps).toBeGreaterThan(0);
    expect(after.ahOk).toBe(true);
    expect(after.irOk).toBe(true);
    expect(after.irDiff!).toBeLessThan(before.irDiff! / 5);
    const key = (x: Grid) => x.flat().map((y) => `${y.ah}/${y.ir}`).sort().join();
    expect(key(grid)).toBe(key(g)); // the same cells, only moved
  }, 60_000);
});

describe('KAN-246 tableRows', () => {
  it('writes each cell as Ah|V|IR with the group totals', () => {
    const g: Grid = [[c(15000, 5, 3.3)], [c(15010, 5, 3.31)]];
    const rows = tableRows(g, packStat(g));
    expect(rows[0]).toEqual(['Series/Parallel', 'P1', 'Total AH', 'Avg V', 'Total V', 'Avg IR (mOhm)', 'Group R (mOhm)']);
    expect(rows[1]).toEqual(['S1', '15000|3.3|5', 15000, '3.300', '3.300', '5.000', '5.000']);
  });
});

describe('KAN-247 changes', () => {
  it('gives now, after and the improvement for Ah, IR, resistance and voltage', () => {
    const g: Grid = [[c(15100, 4, 3.3), c(15000, 4, 3.3)], [c(14900, 6, 3.3), c(15000, 6, 3.3)]];
    const s = bestSwap(g, { toleranceMah: 20, irToleranceMohm: 0.05 })!;
    const ch = changes(s.before, s.after);
    expect(ch.map((x) => x.key)).toEqual(['ah', 'ir', 'r', 'v']);
    const ah = ch.find((x) => x.key === 'ah')!;
    expect(ah.now).toBe(200);
    expect(ah.improvement).toBe(ah.now - ah.after);
    const ir = ch.find((x) => x.key === 'ir')!;
    expect(ir.now).toBeCloseTo(2);
    expect(ir.after).toBeLessThan(ir.now);
    expect(ir.improvement).toBeGreaterThan(0);
  });

  it('leaves out IR figures when the cells have no IR', () => {
    const g: Grid = [[c(15100), c(15000)], [c(14900), c(15000)]];
    const s = bestSwap(g)!;
    expect(changes(s.before, s.after).map((x) => x.key)).toEqual(['ah']);
  });
});
