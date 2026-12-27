import { describe, expect, it } from 'vitest';
import { balancePack, balanceProblem, layoutCsv, parseCells, type InputCell } from '../../src/lib/cellMatching/groupBalance.ts';

const cell = (no: number, mah: number, mohm: number | null, mv: number | null = null): InputCell => ({ no, label: '', mah, mv, mohm });

/** Deterministic spread of values like a real LFP batch (about 14.9-15.2 Ah, 3.6-6.5 mOhm). */
function batch(n: number, seed = 7, irFrom = 4.5, irWidth = 1.0): InputCell[] {
  let x = seed;
  const rnd = () => ((x = (x * 9301 + 49297) % 233280) / 233280);
  return Array.from({ length: n }, (_, i) => cell(i + 1, Math.round(14950 + rnd() * 150), Math.round((irFrom + rnd() * irWidth) * 100) / 100, Math.round(3300 + rnd() * 30)));
}

describe('KAN-246 parseCells', () => {
  it('reads Ah, V, IR in any unit, with or without a label, and skips a header', () => {
    const r = parseCells('Ah\tV\tIR\n15.12\t3.312\t4.6\n0-5-12, 15120, 3312, 4.6\n15.0 3.3\n14.9');
    expect(r.errors).toEqual([]);
    expect(r.cells).toEqual([
      { no: 1, label: '', mah: 15120, mv: 3312, mohm: 4.6 },
      { no: 2, label: '0-5-12', mah: 15120, mv: 3312, mohm: 4.6 },
      { no: 3, label: '', mah: 15000, mv: 3300, mohm: null },
      { no: 4, label: '', mah: 14900, mv: null, mohm: null },
    ]);
  });

  it('says which line is wrong', () => {
    const r = parseCells('15.1 3.3 4.5\n15.1 abc 4.5\n0 3.3 4');
    expect(r.errors).toEqual([
      { line: 2, text: 'Write Ah, voltage and IR as numbers (a label first is allowed).' },
      { line: 3, text: 'Ah must be more than 0.' },
    ]);
    expect(r.cells).toHaveLength(1);
  });

  it('reads IR in ohm as mOhm', () => {
    expect(parseCells('15.1 3.3 0.0046').cells[0].mohm).toBeCloseTo(4.6);
  });
});

describe('KAN-246 balanceProblem', () => {
  it('needs enough cells and IR for all or none', () => {
    expect(balanceProblem(batch(10), 4, 4)).toBe('A 4S4P pack needs 16 cells; 10 entered.');
    expect(balanceProblem([...batch(3), cell(4, 15000, null, 3300)], 2, 2)).toBe('Enter the IR for every cell or for none (1 without IR).');
    expect(balanceProblem(batch(16), 4, 4)).toBeNull();
  });
});

describe('KAN-246 balancePack', () => {
  it('places a 16S4P pack of one grade (Ah band, IR band) within 20 mAh between groups, with even group resistance', () => {
    const cells = batch(64);
    const b = balancePack(cells, 16, 4);
    expect(b.groups).toHaveLength(16);
    expect(b.groups.every((g) => g.cells.length === 4)).toBe(true);
    expect(new Set(b.groups.flatMap((g) => g.cells.map((c) => c.no))).size).toBe(64);
    expect(b.ahOk).toBe(true);
    expect(b.ahSpread).toBeLessThanOrEqual(20);
    expect(b.irOk).toBe(true);
    // compared with dealing the cells in the order they were entered
    const naive = Array.from({ length: 16 }, (_, s) => cells.slice(s * 4, s * 4 + 4));
    const naiveR = naive.map((g) => 1 / g.reduce((t, c) => t + 1 / (c.mohm as number), 0));
    const naiveSpread = (Math.max(...naiveR) - Math.min(...naiveR)) * 1000;
    expect(b.rSpreadMicro!).toBeLessThan(naiveSpread / 3);
  }, 30_000);

  it('uses the cells with the closest IR and keeps the rest as spares', () => {
    const cells = [...batch(16), cell(17, 15000, 9.5, 3300), cell(18, 15000, 1.2, 3300)];
    const b = balancePack(cells, 4, 4);
    expect(b.spares.map((c) => c.no).sort((a, c) => a - c)).toEqual([17, 18]);
  });

  it('keeps cells inside a group within the IR gap when the cells allow it', () => {
    const cells = [...[4.0, 4.1, 4.2, 4.3], ...[5.0, 5.1, 5.2, 5.3]].map((r, i) => cell(i + 1, 15000, r));
    const b = balancePack(cells, 2, 4, { irSpreadMohm: 1.0 });
    expect(b.irOk).toBe(true);
    expect(b.worstIrSpread!).toBeLessThanOrEqual(1.0);
  });

  it('balances on Ah alone when no IR is given', () => {
    const cells = [15000, 15100, 15050, 14950, 15020, 15080].map((m, i) => cell(i + 1, m, null));
    const b = balancePack(cells, 3, 2);
    expect(b.rSpreadMicro).toBeNull();
    expect(b.irOk).toBeNull();
    // best possible: 14950+15100, 15000+15080, 15020+15050 = 30050 / 30080 / 30070
    expect(b.ahSpread).toBe(30);
    expect(b.ahOk).toBe(false);
  });

  it('reports the IR range of the pack when the cells span more than the IR gap', () => {
    const b = balancePack(batch(16, 3, 3.6, 2.9), 4, 4);
    expect(b.irRange!).toBeGreaterThan(1.0);
  });

  it('writes the layout as CSV', () => {
    const b = balancePack(batch(4), 2, 2);
    const csv = layoutCsv(b).split('\n');
    expect(csv[0]).toBe('Series group,Position,Cell no.,Label,mAh,mV,IR mOhm,Group mAh,Group mOhm');
    expect(csv).toHaveLength(5);
  });
});
