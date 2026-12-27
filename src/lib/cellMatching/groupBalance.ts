/**
 * KAN-246: pack balancing with IR, worked like the Job Optimizer (owner, 27 Dec 2026: "similar to the Job Optimizer,
 * only extra will be IR value"). The operator types each cell's Ah (mAh), voltage (V) and IR (mOhm) into the S x P
 * grid; the page suggests swaps, one at a time or until no swap helps.
 *
 * Owner goal: every series group contributes the same, so all groups reach cut-off together and the cells inside a
 * group share the current evenly.
 * - Group Ah = sum of its cells; the gap (highest - lowest group) within the tolerance (BR-MFG-008, default 20 mAh).
 * - Group resistance = its cells in parallel: 1 / sum(1 / IR); the gap between groups as small as possible.
 * - Inside a group the cells' IR gap within the IR tolerance (BR-MFG-002, default 1.0 mOhm).
 * - Then the gap of group average voltage.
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
  /** mOhm, default 1.0 */
  irGapMohm?: number;
}

export interface RowStat {
  totalAh: number | null;
  avgV: number | null;
  totalV: number | null;
  /** mOhm, cells in parallel; null unless every cell with Ah has an IR */
  groupR: number | null;
  /** mOhm, highest - lowest IR inside the group */
  irGap: number | null;
}

export interface PackStat {
  rows: RowStat[];
  /** index of the group with the most / least Ah */
  rMax: number;
  rMin: number;
  ahSpread: number | null;
  vDiff: number | null;
  /** µOhm between the highest and lowest group resistance */
  rSpreadMicro: number | null;
  rHigh: number;
  rLow: number;
  worstIrGap: number | null;
  worstIrRow: number;
  /** cells with Ah */
  filled: number;
  /** every cell with Ah also has an IR */
  hasIr: boolean;
  ahOk: boolean | null;
  irOk: boolean | null;
  /** mOhm, highest - lowest IR of all cells; wider than the IR gap = the groups cannot all be alike */
  irRange: number | null;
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
    groupR: allIr ? 1 / irs.reduce((t, r) => t + 1 / r, 0) : null,
    irGap: irs.length ? spread(irs) : null,
  };
}

export function packStat(grid: Grid, opts: BalanceOptions = {}): PackStat {
  const tol = opts.toleranceMah ?? 20;
  const irTol = opts.irGapMohm ?? 1.0;
  const rows = grid.map(rowStat);
  let rMax = 0;
  let rMin = 0;
  rows.forEach((r, i) => {
    if ((r.totalAh ?? -Infinity) > (rows[rMax].totalAh ?? -Infinity)) rMax = i;
    if ((r.totalAh ?? Infinity) < (rows[rMin].totalAh ?? Infinity)) rMin = i;
  });
  const ahs = rows.map((r) => r.totalAh).filter(ok);
  const ahSpread = ahs.length === rows.length && ahs.length > 0 ? spread(ahs) : null;
  const avgs = rows.map((r) => r.avgV).filter(ok);
  const cells = grid.flat().filter((c) => ok(c.ah));
  const hasIr = cells.length > 0 && cells.every((c) => ok(c.ir) && (c.ir as number) > 0);
  let rHigh = 0;
  let rLow = 0;
  const rs = rows.map((r) => r.groupR);
  if (hasIr)
    rs.forEach((r, i) => {
      if ((r ?? -Infinity) > (rs[rHigh] ?? -Infinity)) rHigh = i;
      if ((r ?? Infinity) < (rs[rLow] ?? Infinity)) rLow = i;
    });
  const rAll = rs.filter(ok);
  const gaps = rows.map((r) => r.irGap);
  let worstIrRow = 0;
  gaps.forEach((g, i) => {
    if ((g ?? -1) > (gaps[worstIrRow] ?? -1)) worstIrRow = i;
  });
  const worstIrGap = hasIr ? Math.max(...gaps.filter(ok)) : null;
  return {
    rows,
    rMax,
    rMin,
    ahSpread,
    vDiff: avgs.length > 1 ? spread(avgs) : null,
    rSpreadMicro: hasIr && rAll.length === rows.length ? spread(rAll) * 1000 : null,
    rHigh,
    rLow,
    worstIrGap,
    worstIrRow,
    filled: cells.length,
    hasIr,
    ahOk: ahSpread === null ? null : ahSpread <= tol + 1e-9,
    irOk: worstIrGap === null ? null : worstIrGap <= irTol + 1e-9,
    irRange: hasIr ? spread(cells.map((c) => c.ir as number)) : null,
  };
}

/** Score of a layout from its group figures, compared item by item; lower is better. */
function score(rows: RowStat[], tol: number, irTol: number, useIr: boolean): number[] {
  const ahs = rows.map((r) => r.totalAh ?? 0);
  const ah = spread(ahs);
  const ahExcess = Math.max(0, ah - tol);
  // while the Ah gap is too wide, also count how far every group is from the average, so a move that brings a
  // middle group closer still counts (the gap alone changes only when the highest or lowest group moves)
  const mean = ahs.reduce((t, x) => t + x, 0) / ahs.length;
  const ahDev = ahExcess > 0 ? ahs.reduce((t, x) => t + (x - mean) ** 2, 0) : 0;
  const irExcess = useIr ? rows.reduce((t, r) => t + Math.max(0, (r.irGap ?? 0) - irTol), 0) : 0;
  const r = useIr ? spread(rows.map((x) => x.groupR ?? 0)) * 1000 : 0;
  const v = spread(rows.map((x) => x.avgV).filter(ok));
  return [round(irExcess, 3), round(ahExcess, 1), round(ahDev, 0), round(r, 2), round(ah, 1), round(v, 4)];
}
const round = (x: number, dp: number) => Math.round(x * 10 ** dp) / 10 ** dp;
const better = (a: number[], b: number[]) => {
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] < b[i];
  return false;
};

/** The one swap of two cells in different groups that helps most, or null when no swap helps. */
export function bestSwap(grid: Grid, opts: BalanceOptions = {}): Swap | null {
  const tol = opts.toleranceMah ?? 20;
  const irTol = opts.irGapMohm ?? 1.0;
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
    if (stat.vDiff !== null) out.push(['Voltage difference (V)', stat.vDiff.toFixed(3)]);
    if (stat.rSpreadMicro !== null) out.push(['Group resistance gap (µOhm)', Math.round(stat.rSpreadMicro)]);
    if (stat.worstIrGap !== null) out.push(['Widest IR gap inside a group (mOhm)', stat.worstIrGap.toFixed(2)]);
    out.push([]);
  }
  const p = grid[0]?.length ?? 0;
  out.push(['Series/Parallel', ...Array.from({ length: p }, (_, j) => `P${j + 1}`), 'Total AH', 'Avg V', 'Total V', 'Group R (mOhm)', 'IR gap (mOhm)']);
  grid.forEach((row, i) => {
    const r = stat.rows[i];
    out.push([
      `S${i + 1}`,
      ...row.map((c) => [ok(c.ah) ? c.ah : '', ok(c.v) ? c.v : '', ok(c.ir) ? c.ir : ''].join('|').replace(/\|+$/, '')),
      r.totalAh === null ? '' : Math.round(r.totalAh),
      r.avgV === null ? '' : r.avgV.toFixed(3),
      r.totalV === null ? '' : r.totalV.toFixed(3),
      r.groupR === null ? '' : r.groupR.toFixed(3),
      r.irGap === null ? '' : r.irGap.toFixed(2),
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
