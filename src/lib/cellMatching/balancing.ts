/**
 * Ah balancing of a pack layout (BR-MFG-008 3.0, KAN-169).
 *
 * Grid of S series groups x P parallel positions. Group Ah = sum of its cells' Ah; Ah spread =
 * highest group Ah minus lowest. Two kinds of move: a swap of two cells inside the pack, and a
 * replacement of a placed cell by a cell from a sorted tray outside the pack. Moves are ranked by
 * the Ah spread after the move, then by the difference between the highest and lowest group
 * average voltage, then (optional, NMC) by the spread of group 5CC_Time sums, so groups also reach
 * full charge together. No move that would take the IR spread above the tolerance (BR-MFG-002).
 * Suggestions continue after the tolerance is met until no move improves; at most 200 moves.
 */
import { irSpread, type IrRange } from './irSpread.ts';

export interface BalanceCell {
  id: string;
  /** mAh */
  ah: number;
  /** mV (middle of the cell's voltage range); optional */
  v?: number;
  ir?: IrRange;
  /** min, 5CC_Time of the final charge (NMC); optional third ranking key */
  ccTime?: number;
}

export interface PoolCell {
  cell: BalanceCell;
  /** Sorted tray (and rack) the cell sits in, for the move text; null when not known. */
  tray: string | null;
}

export type Layout = BalanceCell[][];

export interface BalanceOptions {
  /** mAh, the variant's tolerance. Default 20. */
  toleranceMah?: number;
  /** mOhm, BR-MFG-002 tolerance. Default 1.0. Only checked when every cell has an IR range. */
  irToleranceMohm?: number;
  /** Use the group 5CC_Time spread as the third ranking key. Default false. */
  useCcTime?: boolean;
  /** Most moves in one balance() run. Default 200. */
  maxMoves?: number;
}

export interface LayoutScore {
  groupAh: number[];
  ahSpread: number;
  /** mV, highest minus lowest group average voltage; 0 when voltages are missing */
  voltageDiff: number;
  /** min, spread of group 5CC_Time sums; 0 when not used or missing */
  ccSpread: number;
}

export type Move =
  | { kind: 'swap'; a: Pos; b: Pos; cellA: string; cellB: string; score: LayoutScore }
  | { kind: 'replace'; at: Pos; cellOut: string; cellIn: string; tray: string | null; poolIndex: number; score: LayoutScore };

export interface Pos {
  /** 0-based series group (S1 = 0) */
  s: number;
  /** 0-based parallel position (P1 = 0) */
  p: number;
}

const EPS = 1e-9;

const spread = (xs: number[]) => (xs.length ? Math.max(...xs) - Math.min(...xs) : 0);

function sums(layout: Layout, pick: (c: BalanceCell) => number | undefined): number[] | null {
  const out: number[] = [];
  for (const g of layout) {
    let t = 0;
    for (const c of g) {
      const x = pick(c);
      if (typeof x !== 'number' || !Number.isFinite(x)) return null;
      t += x;
    }
    out.push(t);
  }
  return out;
}

export function scoreLayout(layout: Layout, opts: BalanceOptions = {}): LayoutScore {
  const groupAh = layout.map((g) => g.reduce((t, c) => t + c.ah, 0));
  const vSums = sums(layout, (c) => c.v);
  const avgV = vSums ? vSums.map((t, i) => t / layout[i].length) : null;
  const cc = opts.useCcTime ? sums(layout, (c) => c.ccTime) : null;
  return { groupAh, ahSpread: spread(groupAh), voltageDiff: avgV ? spread(avgV) : 0, ccSpread: cc ? spread(cc) : 0 };
}

/** -1 when a is better than b, 1 when worse, 0 when equal (lexicographic on the ranking keys). */
export function compareScores(a: LayoutScore, b: LayoutScore, useCcTime = false): number {
  const keys: Array<keyof LayoutScore> = useCcTime ? ['ahSpread', 'voltageDiff', 'ccSpread'] : ['ahSpread', 'voltageDiff'];
  for (const k of keys) {
    const d = (a[k] as number) - (b[k] as number);
    if (d < -EPS) return -1;
    if (d > EPS) return 1;
  }
  return 0;
}

const allIr = (cells: BalanceCell[]): IrRange[] | null => (cells.every((c) => c.ir) ? cells.map((c) => c.ir as IrRange) : null);

/** Every move that improves the layout, best first. */
export function suggestMoves(layout: Layout, pool: PoolCell[] = [], opts: BalanceOptions = {}): Move[] {
  const { irToleranceMohm = 1.0, useCcTime = false } = opts;
  const current = scoreLayout(layout, opts);
  const moves: Move[] = [];
  const S = layout.length;
  for (let s1 = 0; s1 < S; s1++)
    for (let s2 = s1 + 1; s2 < S; s2++)
      for (let p1 = 0; p1 < layout[s1].length; p1++)
        for (let p2 = 0; p2 < layout[s2].length; p2++) {
          const a = layout[s1][p1];
          const b = layout[s2][p2];
          if (a.ah === b.ah && a.v === b.v && a.ccTime === b.ccTime) continue;
          const next = layout.map((g) => [...g]);
          next[s1][p1] = b;
          next[s2][p2] = a;
          const score = scoreLayout(next, opts);
          if (compareScores(score, current, useCcTime) < 0) moves.push({ kind: 'swap', a: { s: s1, p: p1 }, b: { s: s2, p: p2 }, cellA: a.id, cellB: b.id, score });
        }
  const placed = layout.flat();
  for (let s = 0; s < S; s++)
    for (let p = 0; p < layout[s].length; p++)
      pool.forEach((pc, poolIndex) => {
        const out = layout[s][p];
        const others = placed.filter((c) => c !== out);
        const ranges = allIr([...others, pc.cell]);
        if (ranges && irSpread(ranges) > irToleranceMohm + 1e-9) return;
        const next = layout.map((g) => [...g]);
        next[s][p] = pc.cell;
        const score = scoreLayout(next, opts);
        if (compareScores(score, current, useCcTime) < 0) moves.push({ kind: 'replace', at: { s, p }, cellOut: out.id, cellIn: pc.cell.id, tray: pc.tray, poolIndex, score });
      });
  // Best score first; on a tie a swap (no stock movement) before a replacement.
  return moves.sort((x, y) => compareScores(x.score, y.score, useCcTime) || (x.kind === y.kind ? 0 : x.kind === 'swap' ? -1 : 1));
}

export function applyMove(layout: Layout, pool: PoolCell[], move: Move): { layout: Layout; pool: PoolCell[] } {
  const next = layout.map((g) => [...g]);
  if (move.kind === 'swap') {
    const a = next[move.a.s][move.a.p];
    next[move.a.s][move.a.p] = next[move.b.s][move.b.p];
    next[move.b.s][move.b.p] = a;
    return { layout: next, pool };
  }
  const out = next[move.at.s][move.at.p];
  next[move.at.s][move.at.p] = pool[move.poolIndex].cell;
  // The removed cell goes back to sorted stock (a tray of its own range combination).
  const rest = pool.filter((_, i) => i !== move.poolIndex);
  return { layout: next, pool: [...rest, { cell: out, tray: null }] };
}

export interface BalanceResult {
  layout: Layout;
  pool: PoolCell[];
  moves: Move[];
  before: LayoutScore;
  after: LayoutScore;
  /** Ah spread at or below the tolerance */
  accepted: boolean;
  /** Above the tolerance and no move improves: hold the job and call the Process Owner (BR-MFG-008). */
  cannotBalance: boolean;
}

/** Apply the best move until none improves (or maxMoves). */
export function balance(layout: Layout, pool: PoolCell[] = [], opts: BalanceOptions = {}): BalanceResult {
  const { toleranceMah = 20, maxMoves = 200 } = opts;
  const before = scoreLayout(layout, opts);
  let cur = { layout, pool };
  const moves: Move[] = [];
  while (moves.length < maxMoves) {
    const [best] = suggestMoves(cur.layout, cur.pool, opts);
    if (!best) break;
    cur = applyMove(cur.layout, cur.pool, best);
    moves.push(best);
  }
  const after = scoreLayout(cur.layout, opts);
  const accepted = after.ahSpread <= toleranceMah + EPS;
  return { layout: cur.layout, pool: cur.pool, moves, before, after, accepted, cannotBalance: !accepted && moves.length < maxMoves };
}
