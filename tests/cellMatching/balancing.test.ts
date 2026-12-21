/**
 * Ah balancing (BR-MFG-008 worked examples) and the IR check (BR-MFG-002 examples), KAN-169.
 */
import { describe, expect, it } from 'vitest';
import { balance, scoreLayout, suggestMoves, type BalanceCell, type Layout } from '../../src/lib/cellMatching/balancing.ts';
import { canPlace, irSpread } from '../../src/lib/cellMatching/irSpread.ts';

let n = 0;
const c = (ah: number, extra: Partial<BalanceCell> = {}): BalanceCell => ({ id: `C${++n}`, ah, ...extra });
/** A group of 7 cells: the given cells, filled up with cells of `fill` mAh. */
const group = (cells: BalanceCell[], fill: number): BalanceCell[] => [...cells, ...Array.from({ length: 7 - cells.length }, () => c(fill))];

describe('BR-MFG-002 IR spread', () => {
  const placed = [{ low: 10.0, high: 10.5 }, { low: 10.5, high: 11.0 }];
  it('spread is the highest upper limit minus the lowest lower limit; exactly 1.0 mOhm is allowed', () => {
    expect(irSpread(placed)).toBe(1.0);
    expect(canPlace(placed.slice(0, 1), placed[1], 1.0)).toMatchObject({ ok: true, spreadAfter: 1.0 });
  });
  it('a cell of range 11.0 to 11.5 is refused: the spread would be 1.5 mOhm', () => {
    expect(canPlace(placed, { low: 11.0, high: 11.5 }, 1.0)).toEqual({
      ok: false,
      spreadAfter: 1.5,
      reason: 'IR spread would be 1.5 mOhm, above the 1.0 mOhm tolerance',
    });
  });
});

describe('BR-MFG-008 balancing', () => {
  it('13S7P swap example: S3 31,180 and S9 31,140 mAh, spread 40; the best single swap brings it to 20', () => {
    // S1 31,170 and S2 31,150 set the spread that remains; the others 31,160
    const layout: Layout = Array.from({ length: 13 }, () => group([c(4460)], 4450));
    layout[0] = group([c(4460), c(4460)], 4450);
    layout[1] = group([], 4450);
    layout[2] = group([c(4460), c(4470, { id: 'S3P5' })], 4450); // 31,180
    layout[8] = group([c(4440), c(4450, { id: 'S9P2' })], 4450); // 31,140
    const before = scoreLayout(layout);
    expect(Math.round(before.groupAh[2])).toBe(31180);
    expect(Math.round(before.groupAh[8])).toBe(31140);
    expect(Math.round(before.ahSpread)).toBe(40);
    const [best] = suggestMoves(layout);
    expect(best.kind).toBe('swap');
    expect(Math.round(best.score.ahSpread)).toBe(20);
    expect(best.kind === 'swap' && [best.a.s, best.b.s].sort((x, y) => x - y)).toEqual([2, 8]);
    // balancing goes on past the tolerance: S1 31,170 and S2 31,150 are evened out too
    const r = balance(layout);
    expect(r.accepted).toBe(true);
    expect(r.moves.length).toBe(2);
    expect(Math.round(r.after.ahSpread)).toBe(0);
  });

  it('replacement from a sorted tray when no swap helps; the removed cell goes back to stock', () => {
    const layout: Layout = [[c(1000, { id: 'A' })], [c(1000, { id: 'B' })], [c(980, { id: 'LOW' })]];
    expect(suggestMoves(layout)).toEqual([]); // a swap only moves the 980 cell around
    const r = balance(layout, [{ cell: c(1000, { id: 'T1' }), tray: 'S0003 (R2-S1-L3)' }]);
    expect(r.moves).toHaveLength(1);
    expect(r.moves[0]).toMatchObject({ kind: 'replace', cellOut: 'LOW', cellIn: 'T1', tray: 'S0003 (R2-S1-L3)' });
    expect(r.after.ahSpread).toBe(0);
    expect(r.pool.map((p) => p.cell.id)).toEqual(['LOW']);
  });

  it('no replacement that would break the IR tolerance is suggested', () => {
    const ir = { low: 10.0, high: 10.5 };
    const layout: Layout = [[c(1000, { ir })], [c(1000, { ir })], [c(980, { ir })]];
    const pool = [{ cell: c(1000, { ir: { low: 11.0, high: 11.5 } }), tray: 'S9' }];
    const r = balance(layout, pool, { toleranceMah: 10 });
    expect(r.moves).toEqual([]);
    expect(r.cannotBalance).toBe(true); // job held, Process Owner called
  });

  it('within the same Ah spread, the move with the smaller group voltage difference wins', () => {
    const layout: Layout = [
      [c(1000, { v: 3300 }), c(1000, { v: 3310 })],
      [c(1000, { v: 3300 }), c(1000, { v: 3290 })],
    ];
    const [best] = suggestMoves(layout);
    expect(best.score.ahSpread).toBe(0);
    expect(best.score.voltageDiff).toBe(0);
    expect(scoreLayout(layout).voltageDiff).toBe(10);
  });

  it('NMC: 5CC_Time is a third ranking key only when asked for', () => {
    const layout: Layout = [
      [c(1000, { ccTime: 112 }), c(1000, { ccTime: 111 })],
      [c(1000, { ccTime: 112 }), c(1000, { ccTime: 113 })],
    ];
    expect(suggestMoves(layout)).toEqual([]);
    const [best] = suggestMoves(layout, [], { useCcTime: true });
    expect(best.score.ccSpread).toBe(0);
  });

  it('stops at 200 moves', () => {
    const layout: Layout = Array.from({ length: 16 }, (_, s) => Array.from({ length: 4 }, (_, p) => c(15000 + ((s * 7 + p * 13) % 97))));
    const r = balance(layout, [], { maxMoves: 3 });
    expect(r.moves.length).toBeLessThanOrEqual(3);
  });
});
