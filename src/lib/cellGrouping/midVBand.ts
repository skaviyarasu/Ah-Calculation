/**
 * Mid_V band (KAN-221): NMC cells are matched for packs by grade + 3Mid_V band (owner,
 * 23 Dec 2026, draft standard "NMC cell matching by 3Mid_V"). A pack takes cells of one grade
 * and one band only, so the operator bins cells by both (e.g. AG-M1) when unloading the grading
 * machine: Pack manufacturing cannot see a cell's Mid_V later.
 *
 * Bands are fixed and 15 mV wide (about 5 mOhm at the 3 A discharge): M0 3685-3699 down to
 * M9 3550-3564. Below 3550 = not packed; 3700 and above = check the test. Only graded cells get a
 * band: none for NA (catch-all), rejected (drop) and retest (RC) cells, or without a Mid_V.
 * The band is its own column beside the group.
 *
 * KAN-223 (owner, 23 Dec 2026): the NMC rules now put the band in the group code as a 3rd character
 * (AG1 = AG with 3Mid_V 3670 - 3684.99). When the rules band the cells like that, no band column is
 * added (it would only repeat the 3rd character); the column stays for rules that do not.
 */
import { catchAllNames } from './naWorkbench.ts';
import { RETEST_GROUPS } from './naWorkbench.ts';
import type { Cell, Frame, GroupingResult, RuleSet } from './types.ts';

/** Machine-export column the band is read from. */
export const MID_V_SOURCE_COLUMN = '3Mid_V(mV)';
/** Column the band is written to, right after the group column. */
export const MID_V_BAND_COLUMN = 'Mid_V band';
/** Chemistries whose results get a band (the bands hold for the NMC test program only). */
export const MID_V_BAND_CHEMISTRIES: ReadonlySet<string> = new Set(['NMC']);

export const MID_V_BAND_WIDTH_MV = 15;
/** Band name and lowest Mid_V (mV) it takes; each band takes [low, low + 15). */
export const MID_V_BANDS: ReadonlyArray<readonly [string, number]> = [
  ['M0', 3685],
  ['M1', 3670],
  ['M2', 3655],
  ['M3', 3640],
  ['M4', 3625],
  ['M5', 3610],
  ['M6', 3595],
  ['M7', 3580],
  ['M8', 3565],
  ['M9', 3550],
];
export const NOT_PACKED = 'Not packed';
export const CHECK_TEST = 'Check test';

const TOP_MV = MID_V_BANDS[0][1] + MID_V_BAND_WIDTH_MV; // 3700
const BOTTOM_MV = MID_V_BANDS[MID_V_BANDS.length - 1][1]; // 3550

/** Band of one Mid_V value: M0-M9, "Not packed" below 3550, "Check test" from 3700, '' without a value. */
export function midVBand(midV: number | null): string {
  if (midV === null || !Number.isFinite(midV) || midV <= 0) return '';
  if (midV >= TOP_MV) return CHECK_TEST;
  if (midV < BOTTOM_MV) return NOT_PACKED;
  for (const [band, low] of MID_V_BANDS) if (midV >= low) return band;
  return NOT_PACKED;
}

function numberOf(v: Cell | undefined): number | null {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v !== 'string' || v.trim() === '') return null;
  const x = Number(v.trim());
  return Number.isFinite(x) ? x : null;
}

/** Group names that never get a band: NA (catch-all), rejected (drop) and retest groups of these rules. */
export function noBandGroups(rules: RuleSet[]): Set<string> {
  const names = new Set<string>(RETEST_GROUPS);
  for (const r of rules) {
    for (const n of catchAllNames(r)) names.add(n);
    for (const s of r.steps) if (s.action === 'drop') names.add(String(s.name));
  }
  return names;
}

/**
 * The frame with the Mid_V band column right after the group column (replacing an older one, e.g.
 * in a saved report that is rerun). Unchanged for other chemistries, or without a Mid_V or group column.
 */
export function withMidVBand(frame: Frame, groupCol: string, chemistry: string, rules: RuleSet[]): Frame {
  if (!MID_V_BAND_CHEMISTRIES.has(chemistry)) return frame;
  if (rules.some(rulesBandMidV)) return withoutBandColumn(frame);
  if (!frame.columns.includes(MID_V_SOURCE_COLUMN) || !frame.columns.includes(groupCol)) return frame;
  const none = noBandGroups(rules);
  const groups = frame.data[groupCol];
  const midV = frame.data[MID_V_SOURCE_COLUMN];
  const bands: Cell[] = groups.map((g, i) => {
    const label = g === null || g === undefined ? '' : String(g).trim();
    return !label || none.has(label) ? '' : midVBand(numberOf(midV[i]));
  });
  const columns = frame.columns.filter((c) => c !== MID_V_BAND_COLUMN);
  columns.splice(columns.indexOf(groupCol) + 1, 0, MID_V_BAND_COLUMN);
  return {
    ...frame,
    columns,
    data: { ...frame.data, [MID_V_BAND_COLUMN]: bands },
    kinds: { ...frame.kinds, [MID_V_BAND_COLUMN]: 'object' },
  };
}

/** True when the rules put the Mid_V band in the group code: a grade step has a 3Mid_V range (KAN-223). */
export function rulesBandMidV(rules: RuleSet): boolean {
  return rules.steps.some((s) => s.action === 'keep' && s.filter?.conditions.some((c) => c.col === MID_V_SOURCE_COLUMN && c.between));
}

/** The frame without a band column (e.g. a saved report of a run made before KAN-223, rerun with banded rules). */
function withoutBandColumn(frame: Frame): Frame {
  if (!frame.columns.includes(MID_V_BAND_COLUMN)) return frame;
  const data = { ...frame.data };
  delete data[MID_V_BAND_COLUMN];
  const kinds = { ...frame.kinds };
  delete kinds[MID_V_BAND_COLUMN];
  return { ...frame, columns: frame.columns.filter((c) => c !== MID_V_BAND_COLUMN), data, kinds };
}

/** A grading result with the Mid_V band column added (see withMidVBand). */
export function withMidVBandResult(result: GroupingResult, chemistry: string): GroupingResult {
  const frame = withMidVBand(result.frame, result.groupCol, chemistry, [result.rules]);
  return frame === result.frame ? result : { ...result, frame };
}

export interface BinCount {
  /** Bin label for the operator, e.g. "AG-M1". */
  bin: string;
  group: string;
  band: string;
  cells: number;
}

/** Cells per grade + band (the bins), among the given rows; largest grade first, then band order. Empty without a band column. */
export function binCounts(frame: Frame, groupCol: string, rows?: number[]): BinCount[] {
  if (!frame.columns.includes(MID_V_BAND_COLUMN) || !frame.columns.includes(groupCol)) return [];
  const order = [...MID_V_BANDS.map(([b]) => b), NOT_PACKED, CHECK_TEST];
  const counts = new Map<string, BinCount>();
  const perGroup = new Map<string, number>();
  for (const i of rows ?? frame.data[groupCol].map((_, k) => k)) {
    const band = String(frame.data[MID_V_BAND_COLUMN][i] ?? '');
    if (!band) continue;
    const group = String(frame.data[groupCol][i] ?? '').trim();
    const key = `${group}\u0000${band}`;
    const c = counts.get(key) ?? { bin: `${group}-${band}`, group, band, cells: 0 };
    c.cells++;
    counts.set(key, c);
    perGroup.set(group, (perGroup.get(group) ?? 0) + 1);
  }
  return [...counts.values()].sort(
    (a, b) => perGroup.get(b.group)! - perGroup.get(a.group)! || a.group.localeCompare(b.group) || order.indexOf(a.band) - order.indexOf(b.band),
  );
}
