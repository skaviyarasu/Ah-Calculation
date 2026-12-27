/**
 * KAN-246: pack balancing from the values written on each cell (Ah, voltage, IR).
 * Goal (owner, 27 Dec 2026): every series group contributes the same, so all groups reach cut-off together
 * and the cells inside a group share the current evenly.
 *
 * - Group Ah = sum of its cells' Ah; the spread (highest - lowest group) should be within the Ah tolerance
 *   (BR-MFG-008, default 20 mAh).
 * - Group resistance = its P cells in parallel: 1 / sum(1 / IR). The spread between groups as small as possible.
 * - Inside a group the cells' IR spread within the tolerance (BR-MFG-002, default 1.0 mOhm).
 * - Then the spread of group average voltage.
 * With more cells than S x P, the S x P cells with the closest IR are used and the rest are spares;
 * spares can still swap in during balancing. Pure functions; nothing is saved.
 */

export interface InputCell {
  /** Number the page gives the cell (1, 2, 3 ...); the operator writes it on the cell. */
  no: number;
  /** What is already written on the cell, if anything (optional). */
  label: string;
  mah: number;
  /** mV, optional */
  mv: number | null;
  /** mOhm, optional (all cells or none) */
  mohm: number | null;
}

export interface GroupBalanceOptions {
  toleranceMah?: number;
  irSpreadMohm?: number;
  /** Most improvement passes. Default 300. */
  maxPasses?: number;
}

export interface GroupStat {
  /** 1-based series group */
  s: number;
  cells: InputCell[];
  mah: number;
  /** mOhm, group in parallel; null without IR */
  mohm: number | null;
  /** mOhm, highest - lowest IR inside the group; null without IR */
  irSpread: number | null;
  /** mV average; null without voltage */
  mv: number | null;
}

export interface BalanceSummary {
  groups: GroupStat[];
  spares: InputCell[];
  ahSpread: number;
  /** µOhm between the highest and lowest group resistance; null without IR */
  rSpreadMicro: number | null;
  /** mOhm, the widest IR spread inside one group; null without IR */
  worstIrSpread: number | null;
  vSpread: number | null;
  /** mOhm, highest - lowest IR of all cells in the pack; wider than the IR gap = groups cannot all be alike */
  irRange: number | null;
  ahOk: boolean;
  irOk: boolean | null;
  toleranceMah: number;
  irSpreadMohm: number;
}

export interface ParseResult {
  cells: InputCell[];
  /** line number (1-based) and what is wrong */
  errors: Array<{ line: number; text: string }>;
}

const toMah = (x: number) => (x < 1000 ? x * 1000 : x);
const toMv = (x: number) => (x < 100 ? x * 1000 : x);
const toMohm = (x: number) => (x > 0 && x < 0.1 ? x * 1000 : x);

/**
 * One cell per line: Ah, voltage, IR (voltage and IR may be left out), or a label first then Ah, voltage, IR.
 * Values may be separated by tabs (pasted from Excel), commas, semicolons or spaces. Ah in Ah or mAh, voltage in
 * V or mV, IR in mOhm (or Ohm below 0.1). A first line with words (a header) is skipped.
 */
export function parseCells(text: string): ParseResult {
  const cells: InputCell[] = [];
  const errors: ParseResult['errors'] = [];
  const lines = text.split(/\r?\n/);
  lines.forEach((raw, i) => {
    const line = raw.trim();
    if (!line) return;
    const parts = line.split(/[\t,;]+|\s+/).map((p) => p.trim()).filter(Boolean);
    const nums = parts.map((p) => (/^-?\d+(\.\d+)?$/.test(p) ? Number(p) : null));
    if (cells.length === 0 && errors.length === 0 && nums.every((n) => n === null)) return; // header
    let label = '';
    let vals = nums;
    if (nums[0] === null || (parts.length === 4 && nums.every((n) => n !== null))) {
      label = parts[0];
      vals = nums.slice(1);
    }
    if (vals.length < 1 || vals.length > 3 || vals.some((n) => n === null)) {
      errors.push({ line: i + 1, text: 'Write Ah, voltage and IR as numbers (a label first is allowed).' });
      return;
    }
    const [ah, v, r] = vals as number[];
    if (!(ah > 0)) return void errors.push({ line: i + 1, text: 'Ah must be more than 0.' });
    if (v !== undefined && !(v > 0)) return void errors.push({ line: i + 1, text: 'Voltage must be more than 0.' });
    if (r !== undefined && !(r > 0)) return void errors.push({ line: i + 1, text: 'IR must be more than 0.' });
    cells.push({ no: cells.length + 1, label, mah: toMah(ah), mv: v === undefined ? null : toMv(v), mohm: r === undefined ? null : toMohm(r) });
  });
  return { cells, errors };
}

/** What stops balancing, or null. */
export function balanceProblem(cells: InputCell[], s: number, p: number): string | null {
  if (!Number.isInteger(s) || !Number.isInteger(p) || s < 1 || p < 1) return 'Enter the series and parallel counts.';
  if (cells.length < s * p) return `A ${s}S${p}P pack needs ${s * p} cells; ${cells.length} entered.`;
  const withIr = cells.filter((c) => c.mohm !== null).length;
  if (withIr > 0 && withIr < cells.length) return `Enter the IR for every cell or for none (${cells.length - withIr} without IR).`;
  const withV = cells.filter((c) => c.mv !== null).length;
  if (withV > 0 && withV < cells.length) return `Enter the voltage for every cell or for none (${cells.length - withV} without voltage).`;
  return null;
}

const spread = (xs: number[]) => (xs.length ? Math.max(...xs) - Math.min(...xs) : 0);

function groupStat(cells: InputCell[], s: number): GroupStat {
  const ir = cells.every((c) => c.mohm !== null) ? cells.map((c) => c.mohm as number) : null;
  const mv = cells.every((c) => c.mv !== null) ? cells.map((c) => c.mv as number) : null;
  return {
    s,
    cells,
    mah: cells.reduce((t, c) => t + c.mah, 0),
    mohm: ir ? 1 / ir.reduce((t, r) => t + 1 / r, 0) : null,
    irSpread: ir ? spread(ir) : null,
    mv: mv ? mv.reduce((t, v) => t + v, 0) / mv.length : null,
  };
}

/** Score of a layout: compared item by item, lower is better. */
function score(groups: InputCell[][], tolMah: number, irTol: number): number[] {
  const st = groups.map((g, i) => groupStat(g, i + 1));
  const ah = spread(st.map((g) => g.mah));
  const irExcess = st.reduce((t, g) => t + Math.max(0, (g.irSpread ?? 0) - irTol), 0);
  const r = st[0].mohm === null ? 0 : spread(st.map((g) => g.mohm as number)) * 1000;
  const v = st[0].mv === null ? 0 : spread(st.map((g) => g.mv as number));
  const ahExcess = Math.max(0, ah - tolMah);
  // while the Ah gap is too wide, also count how far every group is from the average, so a move that brings
  // a middle group closer still counts (the gap alone only changes when the highest or lowest group moves)
  const mean = st.reduce((t, g) => t + g.mah, 0) / st.length;
  const ahDev = ahExcess > 0 ? st.reduce((t, g) => t + (g.mah - mean) ** 2, 0) : 0;
  return [round(irExcess, 3), round(ahExcess, 1), round(ahDev, 0), round(r, 2), round(ah, 1), round(v, 1)];
}
const round = (x: number, dp: number) => Math.round(x * 10 ** dp) / 10 ** dp;
const better = (a: number[], b: number[]) => {
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] < b[i];
  return false;
};

/** The S x P cells to start from: the window of cells with the closest IR (then the closest Ah); the rest are spares. */
function pick(cells: InputCell[], n: number): { used: InputCell[]; spares: InputCell[] } {
  if (cells.length === n) return { used: [...cells], spares: [] };
  const byIr = [...cells].sort((a, b) => (a.mohm ?? 0) - (b.mohm ?? 0) || a.mah - b.mah);
  let best = 0;
  let bestKey: number[] | null = null;
  for (let i = 0; i + n <= byIr.length; i++) {
    const w = byIr.slice(i, i + n);
    const key = [spread(w.map((c) => c.mohm ?? 0)), spread(w.map((c) => c.mah))];
    if (!bestKey || key[0] < bestKey[0] - 1e-9 || (Math.abs(key[0] - bestKey[0]) <= 1e-9 && key[1] < bestKey[1])) {
      best = i;
      bestKey = key;
    }
  }
  const used = byIr.slice(best, best + n);
  const set = new Set(used);
  return { used, spares: cells.filter((c) => !set.has(c)) };
}

/** Places the cells: S series groups of P cells, every group as alike as possible. */
export function balancePack(cells: InputCell[], s: number, p: number, opts: GroupBalanceOptions = {}): BalanceSummary {
  const tolMah = opts.toleranceMah ?? 20;
  const irTol = opts.irSpreadMohm ?? 1.0;
  const problem = balanceProblem(cells, s, p);
  if (problem) throw new Error(problem);
  const { used, spares } = pick(cells, s * p);
  // start: sort by IR, deal the cells in a snake so every group gets low, middle and high IR; then even the Ah
  const sorted = [...used].sort((a, b) => (a.mohm ?? 0) - (b.mohm ?? 0) || b.mah - a.mah);
  const groups: InputCell[][] = Array.from({ length: s }, () => []);
  sorted.forEach((c, i) => {
    const round_ = Math.floor(i / s);
    const k = i % s;
    groups[round_ % 2 === 0 ? k : s - 1 - k].push(c);
  });
  const pool = [...spares];
  let cur = score(groups, tolMah, irTol);
  const maxPasses = opts.maxPasses ?? 300;
  for (let pass = 0; pass < maxPasses; pass++) {
    let best: { kind: 'swap'; a: [number, number]; b: [number, number] } | { kind: 'spare'; a: [number, number]; k: number } | null = null;
    let bestScore = cur;
    for (let g1 = 0; g1 < s; g1++)
      for (let i1 = 0; i1 < p; i1++) {
        for (let g2 = g1 + 1; g2 < s; g2++)
          for (let i2 = 0; i2 < p; i2++) {
            const x = groups[g1][i1];
            groups[g1][i1] = groups[g2][i2];
            groups[g2][i2] = x;
            const sc = score(groups, tolMah, irTol);
            if (better(sc, bestScore)) {
              bestScore = sc;
              best = { kind: 'swap', a: [g1, i1], b: [g2, i2] };
            }
            groups[g2][i2] = groups[g1][i1];
            groups[g1][i1] = x;
          }
        for (let k = 0; k < pool.length; k++) {
          const x = groups[g1][i1];
          groups[g1][i1] = pool[k];
          const sc = score(groups, tolMah, irTol);
          if (better(sc, bestScore)) {
            bestScore = sc;
            best = { kind: 'spare', a: [g1, i1], k };
          }
          groups[g1][i1] = x;
        }
      }
    if (!best) break;
    if (best.kind === 'swap') {
      const [g1, i1] = best.a;
      const [g2, i2] = best.b;
      const x = groups[g1][i1];
      groups[g1][i1] = groups[g2][i2];
      groups[g2][i2] = x;
    } else {
      const [g1, i1] = best.a;
      const x = groups[g1][i1];
      groups[g1][i1] = pool[best.k];
      pool[best.k] = x;
    }
    cur = bestScore;
  }
  const stats = groups.map((g, i) => groupStat([...g].sort((a, b) => a.no - b.no), i + 1));
  const hasIr = stats[0].mohm !== null;
  const hasV = stats[0].mv !== null;
  const ahSpread = spread(stats.map((g) => g.mah));
  const worstIr = hasIr ? Math.max(...stats.map((g) => g.irSpread as number)) : null;
  return {
    groups: stats,
    spares: [...pool].sort((a, b) => a.no - b.no),
    ahSpread,
    rSpreadMicro: hasIr ? spread(stats.map((g) => g.mohm as number)) * 1000 : null,
    worstIrSpread: worstIr,
    vSpread: hasV ? spread(stats.map((g) => g.mv as number)) : null,
    irRange: hasIr ? spread(stats.flatMap((g) => g.cells.map((c) => c.mohm as number))) : null,
    ahOk: ahSpread <= tolMah + 1e-9,
    irOk: worstIr === null ? null : worstIr <= irTol + 1e-9,
    toleranceMah: tolMah,
    irSpreadMohm: irTol,
  };
}

/** The layout as CSV rows: one row per cell with its position, then group totals. */
export function layoutCsv(b: BalanceSummary): string {
  const rows = [['Series group', 'Position', 'Cell no.', 'Label', 'mAh', 'mV', 'IR mOhm', 'Group mAh', 'Group mOhm']];
  for (const g of b.groups)
    g.cells.forEach((c, i) =>
      rows.push([`S${g.s}`, `P${i + 1}`, String(c.no), c.label, String(c.mah), c.mv === null ? '' : String(c.mv), c.mohm === null ? '' : String(c.mohm), i === 0 ? String(g.mah) : '', i === 0 && g.mohm !== null ? g.mohm.toFixed(3) : '']),
    );
  for (const c of b.spares) rows.push(['Spare', '', String(c.no), c.label, String(c.mah), c.mv === null ? '' : String(c.mv), c.mohm === null ? '' : String(c.mohm), '', '']);
  return rows.map((r) => r.map((x) => (/[",\n]/.test(x) ? `"${x.replace(/"/g, '""')}"` : x)).join(',')).join('\n');
}
