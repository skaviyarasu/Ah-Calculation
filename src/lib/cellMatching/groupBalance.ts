/**
 * KAN-246: pack balancing with IR, worked like the Job Optimizer (owner, 27 Dec 2026: "similar to the Job Optimizer,
 * only extra will be IR value"). The operator types each cell's Ah (mAh), voltage (V) and IR (mOhm) into the S x P
 * grid; the page suggests swaps, one at a time or until no swap helps.
 *
 * Owner goal: every series group contributes the same, and the IR is distributed across the series (owner, 27 Dec
 * 2026): every group gets a mix of low and high IR cells, so every group has the same average IR.
 * - Group Ah = sum of its cells; the Ah difference (highest - lowest group) within the tolerance (BR-MFG-008, 20 mAh).
 * - Group IR = average IR of its cells; the IR difference (highest - lowest group) within the IR tolerance.
 * Both are balanced together from the first swap (each measured against its own tolerance), then voltage.
 * Without IR it balances Ah (then voltage), like the Job Optimizer. Pure functions; the Job Optimizer is not changed.
 */

export interface GridCell {
  /** mAh */
  ah: number | null;
  /** V */
  v: number | null;
  /** mOhm */
  ir: number | null;
}
export type Grid = GridCell[][];

export interface BalanceOptions {
  /** mAh, default 20 */
  toleranceMah?: number;
  /** mOhm between the highest and lowest group average IR, default 0.05 */
  irToleranceMohm?: number;
}
export const DEFAULT_IR_TOLERANCE = 0.05;

export interface RowStat {
  totalAh: number | null;
  avgV: number | null;
  totalV: number | null;
  /** mOhm, average IR of the group's cells; null unless every cell with Ah has an IR */
  avgIr: number | null;
  /** mOhm, the group's cells in parallel: 1 / sum(1 / IR) */
  groupR: number | null;
}

export interface PackStat {
  rows: RowStat[];
  /** index of the group with the most / least Ah */
  rMax: number;
  rMin: number;
  ahSpread: number | null;
  vDiff: number | null;
  /** index of the group with the highest / lowest average IR */
  irMax: number;
  irMin: number;
  /** mOhm, highest - lowest group average IR */
  irDiff: number | null;
  /** µOhm between the highest and lowest group resistance (cells in parallel) */
  rSpreadMicro: number | null;
  /** cells with Ah */
  filled: number;
  /** every cell with Ah also has an IR */
  hasIr: boolean;
  ahOk: boolean | null;
  irOk: boolean | null;
}

export interface Swap {
  a: [number, number];
  b: [number, number];
  before: PackStat;
  after: PackStat;
}

const ok = (x: number | null | undefined): x is number => typeof x === 'number' && Number.isFinite(x);
const spread = (xs: number[]) => (xs.length ? Math.max(...xs) - Math.min(...xs) : 0);

export const emptyCell = (): GridCell => ({ ah: null, v: null, ir: null });
export const emptyGrid = (s: number, p: number): Grid => Array.from({ length: s }, () => Array.from({ length: p }, emptyCell));

/** Keeps what is already typed when S or P changes. */
export function resizeGrid(grid: Grid, s: number, p: number): Grid {
  return Array.from({ length: s }, (_, i) => Array.from({ length: p }, (_, j) => grid[i]?.[j] ?? emptyCell()));
}

export function rowStat(row: GridCell[]): RowStat {
  const withAh = row.filter((c) => ok(c.ah));
  const vs = row.map((c) => c.v).filter(ok);
  const irs = withAh.map((c) => c.ir).filter(ok);
  const allIr = withAh.length > 0 && irs.length === withAh.length && irs.every((r) => r > 0);
  return {
    totalAh: withAh.length ? withAh.reduce((t, c) => t + (c.ah as number), 0) : null,
    avgV: vs.length ? vs.reduce((t, v) => t + v, 0) / vs.length : null,
    totalV: vs.length ? vs.reduce((t, v) => t + v, 0) : null,
    avgIr: allIr ? irs.reduce((t, r) => t + r, 0) / irs.length : null,
    groupR: allIr ? 1 / irs.reduce((t, r) => t + 1 / r, 0) : null,
  };
}

function extremes(xs: (number | null)[]): [number, number] {
  let hi = 0;
  let lo = 0;
  xs.forEach((x, i) => {
    if ((x ?? -Infinity) > (xs[hi] ?? -Infinity)) hi = i;
    if ((x ?? Infinity) < (xs[lo] ?? Infinity)) lo = i;
  });
  return [hi, lo];
}

export function packStat(grid: Grid, opts: BalanceOptions = {}): PackStat {
  const tol = opts.toleranceMah ?? 20;
  const irTol = opts.irToleranceMohm ?? DEFAULT_IR_TOLERANCE;
  const rows = grid.map(rowStat);
  const [rMax, rMin] = extremes(rows.map((r) => r.totalAh));
  const ahs = rows.map((r) => r.totalAh).filter(ok);
  const ahSpread = ahs.length === rows.length && ahs.length > 0 ? spread(ahs) : null;
  const avgs = rows.map((r) => r.avgV).filter(ok);
  const cells = grid.flat().filter((c) => ok(c.ah));
  const hasIr = cells.length > 0 && cells.every((c) => ok(c.ir) && (c.ir as number) > 0);
  const irs = rows.map((r) => r.avgIr);
  const [irMax, irMin] = hasIr ? extremes(irs) : [0, 0];
  const irDiff = hasIr && irs.every(ok) ? spread(irs as number[]) : null;
  const rs = rows.map((r) => r.groupR);
  return {
    rows,
    rMax,
    rMin,
    ahSpread,
    vDiff: avgs.length > 1 ? spread(avgs) : null,
    irMax,
    irMin,
    irDiff,
    rSpreadMicro: hasIr && rs.every(ok) ? spread(rs as number[]) * 1000 : null,
    filled: cells.length,
    hasIr,
    ahOk: ahSpread === null ? null : ahSpread <= tol + 1e-9,
    irOk: irDiff === null ? null : irDiff <= irTol + 1e-9,
  };
}

/**
 * Score of a layout from its group figures, compared item by item; lower is better.
 * Ah and IR are each measured against their own tolerance, so both count from the first swap:
 * 1. how far the Ah and IR differences are over their tolerances;
 * 2. how far every group is from the average Ah and the average IR (so a move that brings a middle group
 *    closer still counts; the difference alone changes only when the highest or lowest group moves);
 * 3. the voltage difference.
 */
function score(rows: RowStat[], tol: number, irTol: number, useIr: boolean): number[] {
  const t = Math.max(tol, 1e-6);
  const it = Math.max(irTol, 1e-6);
  const ahs = rows.map((r) => r.totalAh ?? 0);
  const ahMean = ahs.reduce((s, x) => s + x, 0) / ahs.length;
  let excess = Math.max(0, spread(ahs) - tol) / t;
  let dev = ahs.reduce((s, x) => s + ((x - ahMean) / t) ** 2, 0);
  if (useIr) {
    const irs = rows.map((r) => r.avgIr ?? 0);
    const irMean = irs.reduce((s, x) => s + x, 0) / irs.length;
    excess += Math.max(0, spread(irs) - irTol) / it;
    dev += irs.reduce((s, x) => s + ((x - irMean) / it) ** 2, 0);
  }
  const v = spread(rows.map((x) => x.avgV).filter(ok));
  return [round(excess, 4), round(dev, 4), round(v, 4)];
}
const round = (x: number, dp: number) => Math.round(x * 10 ** dp) / 10 ** dp;
const better = (a: number[], b: number[]) => {
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] < b[i];
  return false;
};

/** The one swap of two cells in different groups that helps most, or null when no swap helps. */
export function bestSwap(grid: Grid, opts: BalanceOptions = {}): Swap | null {
  const tol = opts.toleranceMah ?? 20;
  const irTol = opts.irToleranceMohm ?? DEFAULT_IR_TOLERANCE;
  const before = packStat(grid, opts);
  if (before.ahSpread === null || grid.length < 2) return null;
  const useIr = before.hasIr;
  const g = grid.map((row) => [...row]);
  const stats = g.map(rowStat);
  const cur = score(stats, tol, irTol, useIr);
  let best: number[] = cur;
  let found: [number, number, number, number] | null = null;
  for (let r1 = 0; r1 < g.length; r1++)
    for (let c1 = 0; c1 < g[r1].length; c1++) {
      if (!ok(g[r1][c1].ah)) continue;
      for (let r2 = r1 + 1; r2 < g.length; r2++)
        for (let c2 = 0; c2 < g[r2].length; c2++) {
          if (!ok(g[r2][c2].ah)) continue;
          const x = g[r1][c1];
          g[r1][c1] = g[r2][c2];
          g[r2][c2] = x;
          // only the two groups changed: work out just those two again
          const s1 = stats[r1];
          const s2 = stats[r2];
          stats[r1] = rowStat(g[r1]);
          stats[r2] = rowStat(g[r2]);
          const sc = score(stats, tol, irTol, useIr);
          stats[r1] = s1;
          stats[r2] = s2;
          g[r2][c2] = g[r1][c1];
          g[r1][c1] = x;
          if (better(sc, best)) {
            best = sc;
            found = [r1, c1, r2, c2];
          }
        }
    }
  if (!found) return null;
  const after = applySwap(grid, { a: [found[0], found[1]], b: [found[2], found[3]] });
  return { a: [found[0], found[1]], b: [found[2], found[3]], before, after: packStat(after, opts) };
}

export function applySwap(grid: Grid, swap: Pick<Swap, 'a' | 'b'>): Grid {
  const out = grid.map((row) => row.map((c) => ({ ...c })));
  const [r1, c1] = swap.a;
  const [r2, c2] = swap.b;
  const x = out[r1][c1];
  out[r1][c1] = out[r2][c2];
  out[r2][c2] = x;
  return out;
}

/** Swaps until no swap helps (at most `limit` swaps). Returns the new grid and how many swaps were made. */
export function iterate(grid: Grid, opts: BalanceOptions = {}, limit = 300): { grid: Grid; swaps: number } {
  let g = grid;
  let n = 0;
  for (; n < limit; n++) {
    const s = bestSwap(g, opts);
    if (!s) break;
    g = applySwap(g, s);
  }
  return { grid: g, swaps: n };
}

/** The table as rows (for CSV, TSV and Excel), like the Job Optimizer's export with IR added. */
export function tableRows(grid: Grid, stat: PackStat, meta?: Record<string, string>): (string | number)[][] {
  const out: (string | number)[][] = [];
  if (meta) {
    out.push(['Pack balancing (Ah, voltage, IR)']);
    for (const [k, v] of Object.entries(meta)) out.push([k, v]);
    if (stat.ahSpread !== null) out.push(['Ah spread (mAh)', Math.round(stat.ahSpread)]);
    if (stat.irDiff !== null) out.push(['IR difference between series, avg IR (mOhm)', stat.irDiff.toFixed(3)]);
    if (stat.rSpreadMicro !== null) out.push(['Group resistance difference (µOhm)', Math.round(stat.rSpreadMicro)]);
    if (stat.vDiff !== null) out.push(['Voltage difference (V)', stat.vDiff.toFixed(3)]);
    out.push([]);
  }
  const p = grid[0]?.length ?? 0;
  out.push(['Series/Parallel', ...Array.from({ length: p }, (_, j) => `P${j + 1}`), 'Total AH', 'Avg V', 'Total V', 'Avg IR (mOhm)', 'Group R (mOhm)']);
  grid.forEach((row, i) => {
    const r = stat.rows[i];
    out.push([
      `S${i + 1}`,
      ...row.map((c) => [ok(c.ah) ? c.ah : '', ok(c.v) ? c.v : '', ok(c.ir) ? c.ir : ''].join('|').replace(/\|+$/, '')),
      r.totalAh === null ? '' : Math.round(r.totalAh),
      r.avgV === null ? '' : r.avgV.toFixed(3),
      r.totalV === null ? '' : r.totalV.toFixed(3),
      r.avgIr === null ? '' : r.avgIr.toFixed(3),
      r.groupR === null ? '' : r.groupR.toFixed(3),
    ]);
  });
  return out;
}

/** Sample readings like a real LFP batch (Ah in mAh, V, IR in mOhm), for trying the page. */
export function demoGrid(s: number, p: number, seed = Date.now()): Grid {
  let x = Math.abs(Math.floor(seed)) % 233280;
  const rnd = () => (x = (x * 9301 + 49297) % 233280) / 233280;
  return Array.from({ length: s }, () =>
    Array.from({ length: p }, () => ({
      ah: Math.round(14950 + rnd() * 150),
      v: Number((3.3 + rnd() * 0.02).toFixed(3)),
      ir: Number((4.6 + rnd() * 0.9).toFixed(2)),
    })),
  );
}

export interface Change {
  key: 'ah' | 'ir' | 'r' | 'v';
  label: string;
  unit: string;
  dp: number;
  now: number;
  after: number;
  /** now - after: more than 0 = better (smaller difference) */
  improvement: number;
  /** the difference after is within its tolerance (null = no tolerance for this figure) */
  withinAfter: boolean | null;
}

/** KAN-247: how a swap (or a whole iterate run) changes the pack figures: now, after and the improvement. */
export function changes(before: PackStat, after: PackStat): Change[] {
  const out: Change[] = [];
  const add = (key: Change['key'], label: string, unit: string, dp: number, a: number | null, b: number | null, within: boolean | null) => {
    if (a === null || b === null) return;
    out.push({ key, label, unit, dp, now: a, after: b, improvement: a - b, withinAfter: within });
  };
  add('ah', 'AH spread', 'mAh', 0, before.ahSpread, after.ahSpread, after.ahOk);
  add('ir', 'IR difference (avg IR)', 'mΩ', 3, before.irDiff, after.irDiff, after.irOk);
  add('r', 'Group resistance difference', 'µΩ', 0, before.rSpreadMicro, after.rSpreadMicro, null);
  add('v', 'Voltage difference', 'V', 3, before.vDiff, after.vDiff, null);
  return out;
}
