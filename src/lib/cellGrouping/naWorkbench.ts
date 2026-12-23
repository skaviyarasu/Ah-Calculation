/**
 * NA workbench: cells that no grouping step matched ("NA", the catch-all group), why, and new
 * rules that would group them, checked against already graded cells before publishing.
 * Pure functions on frames read from the grouped reports saved with each run.
 */
import { parseDocument, isMap, isSeq } from 'yaml';
import { evalCondition } from './conditions.ts';
import { applySteps } from './engine.ts';
import { parseRules } from './loadRules.ts';
import type { Cell, Condition, Frame, GroupingResult, RuleScalar, RuleSet, Step } from './types.ts';
import { PyFloat } from './types.ts';

// ---------------------------------------------------------------------------
// Frames
// ---------------------------------------------------------------------------

/** The frame without one column (the saved group column must go before grouping again). */
export function dropColumn(frame: Frame, col: string): Frame {
  if (!frame.columns.includes(col)) return frame;
  const data = { ...frame.data };
  const kinds = { ...frame.kinds };
  delete data[col];
  delete kinds[col];
  return { columns: frame.columns.filter((c) => c !== col), data, kinds, length: frame.length };
}

function rowFrame(frame: Frame, row: number): Frame {
  const data: Frame['data'] = {};
  for (const c of frame.columns) data[c] = [frame.data[c][row]];
  return { columns: frame.columns, data, kinds: frame.kinds, length: 1 };
}

/** Column that names a cell in a report: "Number" (the channel), else "cell No.", else none. */
export function cellIdColumn(frame: Pick<Frame, 'columns'>): string | null {
  return ['Number', 'cell No.', 'Cell ID', 'Cell'].find((c) => frame.columns.includes(c)) ?? null;
}

const text = (c: Cell | undefined): string => (c === null || c === undefined ? '' : String(c));

/** Names of the catch-all steps (no filter), e.g. "NA". */
export function catchAllNames(rules: RuleSet): Set<string> {
  return new Set(rules.steps.filter((s) => s.filter === null).map((s) => String(s.name)));
}

/**
 * Rows of a saved report that are NA: an empty group (the CSV reader reads the text "NA" as
 * missing, like pandas) or the name of a catch-all step.
 */
export function unassignedRows(frame: Frame, groupCol: string, rules: RuleSet): number[] {
  if (!frame.columns.includes(groupCol)) return [];
  const catchAll = catchAllNames(rules);
  return frame.data[groupCol].flatMap((g, i) => (g === null || text(g).trim() === '' || catchAll.has(text(g)) ? [i] : []));
}

// ---------------------------------------------------------------------------
// Nearest group and failed conditions
// ---------------------------------------------------------------------------

const num = (r: RuleScalar | Cell | undefined): number | undefined => {
  if (r instanceof PyFloat) return r.value;
  if (typeof r === 'number') return Number.isFinite(r) ? r : undefined;
  if (typeof r === 'boolean') return Number(r);
  if (typeof r === 'string' && r.trim() !== '' && Number.isFinite(Number(r))) return Number(r);
  return undefined;
};
const scalarText = (r: RuleScalar | undefined): string => (r instanceof PyFloat ? String(r.value) : r === null || r === undefined ? 'None' : String(r));
const fmt = (x: number) => String(Number(x.toPrecision(12)));

/** A condition written for people: "4Fast_R(mOhm) 4.51 - 5.5". */
export function conditionText(c: Condition): string {
  if (c.between) return `${c.col} ${scalarText(c.between[0])} - ${scalarText(c.between[1])}`;
  if (c.regex !== undefined) return `${c.col ?? 'row'} ~ /${c.regex}/`;
  if (c.values) return `${c.col} ${c.op} [${c.values.map(scalarText).join(', ')}]`;
  return `${c.col} ${c.op} ${scalarText(c.value)}`;
}

export interface ConditionCheck {
  condition: Condition;
  text: string;
  passed: boolean;
  /** The cell's value in the condition's column. */
  actual: Cell;
  /** How far outside, in the column's units (numeric conditions only). */
  distance: number | null;
  /** Distance relative to the span the rules cover in this column (comparable across columns). */
  relative: number;
  /** e.g. "5.6 > 5.5 (+0.1)" or "missing". */
  detail: string;
}

/**
 * Per column, the span between the lowest and highest limit any step uses (e.g. Fast_R 0 - 5.5,
 * capacity 14950 - 15249.99), so a distance in mOhm and one in mAh can be compared.
 */
export function columnSpans(rules: RuleSet): Map<string, number> {
  const limits = new Map<string, number[]>();
  for (const step of rules.steps) {
    for (const c of step.filter?.conditions ?? []) {
      if (c.col === undefined) continue;
      const xs = (c.between ?? [c.value]).map(num).filter((x): x is number => x !== undefined);
      if (xs.length) limits.set(c.col, [...(limits.get(c.col) ?? []), ...xs]);
    }
  }
  const spans = new Map<string, number>();
  for (const [col, xs] of limits) {
    const span = Math.max(...xs) - Math.min(...xs);
    spans.set(col, span > 0 ? span : Math.max(Math.abs(xs[0]), 1));
  }
  return spans;
}

/** Checks one condition on one row and says how far off a numeric value is. */
export function checkCondition(frame: Frame, row: number, c: Condition, spans?: Map<string, number>): ConditionCheck {
  const scale = (fallback: number) => (c.col !== undefined && spans?.get(c.col)) || fallback;
  const one = rowFrame(frame, row);
  const actual = c.col !== undefined && frame.columns.includes(c.col) ? frame.data[c.col][row] : null;
  const base = { condition: c, text: conditionText(c), actual };
  let passed: boolean;
  try {
    passed = evalCondition(one, c)[0];
  } catch (e) {
    return { ...base, passed: false, distance: null, relative: Infinity, detail: (e as Error).message };
  }
  if (passed) return { ...base, passed, distance: 0, relative: 0, detail: '' };
  if (c.col !== undefined && !frame.columns.includes(c.col)) return { ...base, passed, distance: null, relative: Infinity, detail: 'column not in the report' };
  const x = num(actual);
  if (x === undefined) return { ...base, passed, distance: null, relative: Infinity, detail: actual === null ? 'missing' : `not a number: ${text(actual)}` };
  if (c.between) {
    const lo = num(c.between[0]);
    const hi = num(c.between[1]);
    if (lo !== undefined && hi !== undefined) {
      const d = x < lo ? lo - x : x - hi;
      const width = scale(Math.max(hi - lo, Math.abs(hi) * 1e-9, 1e-9));
      return { ...base, passed, distance: d, relative: d / width, detail: x < lo ? `${fmt(x)} < ${fmt(lo)} (-${fmt(d)})` : `${fmt(x)} > ${fmt(hi)} (+${fmt(d)})` };
    }
  }
  const v = num(c.value);
  if (v !== undefined && ['>', '>=', '<', '<=', '==', '!='].includes(c.op)) {
    const d = Math.abs(x - v);
    return { ...base, passed, distance: d, relative: d / scale(Math.max(Math.abs(v), 1e-9)), detail: `${fmt(x)} is not ${c.op} ${fmt(v)}` };
  }
  return { ...base, passed, distance: null, relative: Infinity, detail: `${text(actual)} does not match` };
}

export interface NearestGroup {
  stepIndex: number;
  name: string;
  /** Conditions the cell does not meet (empty = it would be grouped here). */
  failed: ConditionCheck[];
}

/**
 * Grouping steps ranked by how close the cell is to them: fewest failed conditions first, then the
 * smallest distance (relative to each column's span in the rules). Steps without a filter
 * (catch-all), drop steps and retest groups (KAN-220) are left out.
 */
export function nearestGroups(frame: Frame, row: number, rules: RuleSet, limit = 3, spans = columnSpans(rules)): NearestGroup[] {
  const ranked = rules.steps.flatMap((step, stepIndex) => {
    if (step.filter === null || step.action !== 'keep' || isRetestStep(step)) return [];
    const checks = step.filter.conditions.map((c) => checkCondition(frame, row, c, spans));
    const failed = step.filter.mode === 'any' && checks.some((k) => k.passed) ? [] : checks.filter((k) => !k.passed);
    const anyBest = step.filter.mode === 'any' && failed.length ? [failed.reduce((a, b) => (b.relative < a.relative ? b : a))] : failed;
    const score = anyBest.reduce((s, k) => s + (Number.isFinite(k.relative) ? k.relative : 1e6), 0);
    return [{ stepIndex, name: String(step.name), failed: anyBest, score }];
  });
  ranked.sort((a, b) => a.failed.length - b.failed.length || a.score - b.score || a.stepIndex - b.stepIndex);
  return ranked.slice(0, limit).map(({ stepIndex, name, failed }) => ({ stepIndex, name, failed }));
}

// ---------------------------------------------------------------------------
// NA cells of saved runs
// ---------------------------------------------------------------------------

export interface RunReport {
  /** Grading history run id. */
  runId: string;
  /** Shown to people, e.g. the run date and input file. */
  label: string;
  chemistry: string;
  /** The saved grouped report. */
  frame: Frame;
  groupCol: string;
}

export interface UnassignedCell {
  runId: string;
  runLabel: string;
  chemistry: string;
  row: number;
  cellId: string;
  /** The ERROR column (why a cell was not converted), when the report has one. */
  error: string;
  /** Rule columns with no value for this cell (e.g. a step of the test is missing). */
  missing: string[];
  /** Complete data: converted (no error) and a value in every column the rules check. Only these get rules generated. */
  complete: boolean;
  /** Group the given (current) rules already give this cell, '' if none: NA only in its saved report, a rerun is pending. */
  identifiedGroup: string;
  nearest: NearestGroup[];
}

/** Columns the grouping steps check (keep steps with a filter). */
export function ruleColumns(rules: RuleSet): string[] {
  const cols = new Set<string>();
  for (const st of rules.steps) if (st.filter) for (const c of st.filter.conditions) if (c.col !== undefined) cols.add(c.col);
  return [...cols];
}

/** Why a row's data is incomplete: its ERROR (not converted) and the rule columns without a value. */
export function rowCompleteness(frame: Frame, row: number, cols: string[]): { error: string; missing: string[]; complete: boolean } {
  const raw = frame.columns.includes('ERROR') ? text(frame.data.ERROR[row]) : '';
  const error = raw === '---' ? '' : raw;
  const missing = cols.filter((c) => !frame.columns.includes(c) || text(frame.data[c][row]).trim() === '');
  return { error, missing, complete: error === '' && missing.length === 0 };
}

/** The frame with only the given rows, in that order. */
function selectRows(frame: Frame, rows: number[]): Frame {
  const data: Frame['data'] = {};
  for (const c of frame.columns) data[c] = rows.map((r) => frame.data[c][r]);
  return { columns: frame.columns, data, kinds: frame.kinds, length: rows.length };
}

export interface DuplicateCell {
  cellId: string;
  /** The older run whose copy is skipped. */
  runLabel: string;
  /** The newest run with the same cell and the same values in the rule columns, which is kept. */
  keptIn: string;
}

/**
 * Counts each cell once when the same batch was graded more than once: a row is skipped when a
 * newer run (runs are given newest first) has a row with the same chemistry, cell ID, ERROR and
 * values in the columns the grouping rules use (e.g. capacity, Fast_R, CC ratio). Other columns
 * (times, file details) may differ between gradings and are not compared. The same channel in
 * another batch has other values, so it is kept. Runs left without rows are dropped.
 * ruleColumnsFor gives the rule columns per chemistry; without them every column is compared
 * (except the group and the position "cell No.").
 */
export function latestCellRows(
  runs: RunReport[],
  ruleColumnsFor: (chemistry: string) => string[] | undefined = () => undefined,
): { runs: RunReport[]; duplicates: DuplicateCell[] } {
  const seen = new Map<string, string>();
  const duplicates: DuplicateCell[] = [];
  const kept: RunReport[] = [];
  for (const run of runs) {
    const idCol = cellIdColumn(run.frame);
    if (!idCol) {
      kept.push(run);
      continue;
    }
    const ruleCols = ruleColumnsFor(run.chemistry);
    const cols = ruleCols?.length
      ? [idCol, 'ERROR', ...ruleCols]
      : run.frame.columns.filter((c) => c !== run.groupCol && c !== 'cell No.');
    const rows: number[] = [];
    for (let row = 0; row < run.frame.length; row++) {
      const key = `${run.chemistry}\u0000${cols.map((c) => `${c}=${text(run.frame.data[c]?.[row])}`).join('\u0000')}`;
      const newer = seen.get(key);
      if (newer !== undefined) duplicates.push({ cellId: text(run.frame.data[idCol][row]), runLabel: run.label, keptIn: newer });
      else {
        seen.set(key, run.label);
        rows.push(row);
      }
    }
    if (rows.length === run.frame.length) kept.push(run);
    else if (rows.length) kept.push({ ...run, frame: selectRows(run.frame, rows) });
  }
  return { runs: kept, duplicates };
}

/** NA cells to write rules for: complete data and no group identified yet. */
export function actionableCells(cells: UnassignedCell[]): UnassignedCell[] {
  return cells.filter((c) => c.complete && !c.identifiedGroup);
}

/** Every NA cell of the runs, with its nearest groups under the given rules. */
export function unassignedCells(runs: RunReport[], rules: RuleSet): UnassignedCell[] {
  const spans = columnSpans(rules);
  const cols = ruleColumns(rules);
  return runs.flatMap((run) => {
    const idCol = cellIdColumn(run.frame);
    const frame = dropColumn(run.frame, run.groupCol);
    let current: GroupingResult | null = null;
    try {
      current = applySteps(frame, rules, { groupCol: run.groupCol });
    } catch {
      current = null; // the rules cannot group this report (e.g. a column is missing): nothing identified
    }
    return unassignedRows(run.frame, run.groupCol, rules).map((row) => {
      const { error, missing, complete } = rowCompleteness(frame, row, cols);
      return {
        missing,
        complete,
        identifiedGroup: current ? groupOf(current, row) : '',
        runId: run.runId,
        runLabel: run.label,
        chemistry: run.chemistry,
        row,
        cellId: idCol ? text(run.frame.data[idCol][row]) : `row ${row + 1}`,
        error,
        nearest: nearestGroups(frame, row, rules, 3, spans),
      };
    });
  });
}

// ---------------------------------------------------------------------------
// Suggestions
// ---------------------------------------------------------------------------

export interface Suggestion {
  /**
   * Proposed group code: the published code with the letter (or digit) of the changed range moved on
   * (e.g. BC + the next Fast_R band → BD), or NEW-n when the rules' codes do not follow one scheme.
   */
  name: string;
  /** The step it is copied from. */
  fromStep: string;
  fromIndex: number;
  /** The condition that changes: its column and new band. */
  col: string;
  between: [number, number];
  /** How many bands away from the step it is copied from (1 = right next to it). */
  bandsAway: number;
  /** NA cells the new step would group (run label + cell). Empty for a copy into another band. */
  cells: string[];
  /** Set on a copy that adds the same new band to another group (the "every band" option). */
  copyOf?: string;
}

const decimals = (x: number) => {
  const s = fmt(x);
  return s.includes('.') ? s.length - s.indexOf('.') - 1 : 0;
};

/** The band of the same width k bands from [lo, hi] that contains x, and k. */
function nextBand(lo: number, hi: number, x: number): { band: [number, number]; k: number } {
  const dp = Math.max(decimals(lo), decimals(hi));
  const gap = dp > 0 ? 10 ** -dp : 1;
  const width = hi - lo;
  const pitch = width + gap;
  const round = (v: number) => Number(v.toFixed(dp));
  if (x > hi) {
    const k = Math.max(1, Math.ceil((x - hi - gap) / pitch + 1e-9));
    const newLo = round(hi + gap + (k - 1) * pitch);
    return { band: [newLo, round(newLo + width)], k };
  }
  const k = Math.max(1, Math.ceil((lo - gap - x) / pitch + 1e-9));
  const newHi = round(lo - gap - (k - 1) * pitch);
  return { band: [round(newHi - width), newHi], k };
}

/**
 * The band of the same width next to [lo, hi] (or k bands away) that contains x, keeping the gap
 * the rules use between bands (e.g. 4.51 - 5.5 → 5.51 - 6.5; 14950 - 15099.99 → 15100 - 15249.99).
 */
export function adjacentBand(lo: number, hi: number, x: number): [number, number] {
  return nextBand(lo, hi, x).band;
}

// ---------------------------------------------------------------------------
// Group codes (KAN-164): one character of the code per range, e.g. LFP "BD" = capacity band B,
// Fast_R band D; the provisional "C2R1" = capacity 2, Fast_R 1.
// ---------------------------------------------------------------------------

/**
 * Groups for cells whose test did not run as it should, so they are tested again instead of graded:
 * RC = step 1 did not charge (NMC 1Capacity(mAh) = 0; owner, 23 Dec 2026, KAN-220). They come before
 * the grades and check columns the grades do not, so they are not grades: left out of the code scheme,
 * the nearest groups of an NA cell and the overlap check (a retest group takes its cells first).
 */
export const RETEST_GROUPS: ReadonlySet<string> = new Set(['RC']);

/** True for a retest group (RETEST_GROUPS). */
export const isRetestStep = (step: Step): boolean => RETEST_GROUPS.has(String(step.name));

/** Grade steps: keep steps with conditions, retest groups left out. */
const groupingSteps = (rules: RuleSet) => rules.steps.filter((s) => s.filter !== null && s.action === 'keep' && !isRetestStep(s));

function betweenOn(step: Step, col: string): [number, number] | null {
  const c = step.filter?.conditions.find((x) => x.col === col && x.between);
  if (!c?.between) return null;
  const lo = num(c.between[0]);
  const hi = num(c.between[1]);
  return lo === undefined || hi === undefined ? null : [lo, hi];
}

const bandKey = (b: [number, number]) => `${fmt(b[0])}|${fmt(b[1])}`;

interface CodeScheme {
  /** Position of the character that names the column's range. */
  pos: number;
  /** Range → character, and character → range, over the published steps. */
  charOf: Map<string, string>;
  bandOf: Map<string, string>;
}

/**
 * Which character of the group codes names the ranges of one column: every grouping step has a range
 * on the column, and one position (within the shortest code) has one character per range (and one
 * range per character). Codes may differ in length: a series adds a letter (LFP low CC ratio "L",
 * BA -> BAL, KAN-166). Null when the codes do not follow such a scheme.
 */
export function codeScheme(rules: RuleSet, col: string): CodeScheme | null {
  const steps = groupingSteps(rules);
  if (!steps.length) return null;
  const names = steps.map((s) => String(s.name));
  const len = Math.min(...names.map((n) => n.length));
  if (len < 1) return null;
  const bands = steps.map((s) => betweenOn(s, col));
  if (bands.some((b) => b === null)) return null;
  for (let pos = 0; pos < len; pos++) {
    const charOf = new Map<string, string>();
    const bandOf = new Map<string, string>();
    let ok = true;
    steps.forEach((_, i) => {
      const key = bandKey(bands[i]!);
      const ch = names[i][pos];
      if ((charOf.get(key) ?? ch) !== ch || (bandOf.get(ch) ?? key) !== key) ok = false;
      charOf.set(key, ch);
      bandOf.set(ch, key);
    });
    if (ok && charOf.size > 1) return { pos, charOf, bandOf };
  }
  return null;
}

/** The character `k` places after (or before) `ch` in its own run: A-Z or 0-9. */
function shiftChar(ch: string, k: number): string | null {
  const runs = ['ABCDEFGHIJKLMNOPQRSTUVWXYZ', '0123456789', 'abcdefghijklmnopqrstuvwxyz'];
  const run = runs.find((r) => r.includes(ch));
  if (!run) return null;
  const i = run.indexOf(ch) + k;
  return i >= 0 && i < run.length ? run[i] : null;
}

/**
 * Code for a copy of `step` with `col` moved to `band` (`k` bands up, or down when negative):
 * the step's code with the range character moved on by k. Null when there is no scheme, the
 * character is taken by another range, or the code is already used.
 */
function newCode(rules: RuleSet, step: Step, col: string, band: [number, number], k: number, used: Set<string>): string | null {
  const scheme = codeScheme(rules, col);
  const from = betweenOn(step, col);
  if (!scheme || !from) return null;
  const name = String(step.name);
  const ch = shiftChar(name[scheme.pos], k);
  if (!ch) return null;
  const taken = scheme.bandOf.get(ch);
  if (taken !== undefined && taken !== bandKey(band)) return null;
  const code = name.slice(0, scheme.pos) + ch + name.slice(scheme.pos + 1);
  return used.has(code) ? null : code;
}

// ---------------------------------------------------------------------------
// Overlap: could one cell match two steps?
// ---------------------------------------------------------------------------

/**
 * True when one cell could match both steps (so the new one could take cells from the existing
 * one): every column both steps check has ranges that meet. Steps with conditions other than
 * ranges, or "any" filters, are taken as overlapping unless their conditions on a column are the
 * same text, because that cannot be ruled out.
 */
export function stepsOverlap(a: Step, b: Step): boolean {
  if (!a.filter || !b.filter) return true;
  if (a.filter.mode !== 'all' || b.filter.mode !== 'all') return true;
  const cols = new Set(a.filter.conditions.map((c) => c.col));
  for (const col of cols) {
    if (col === undefined) return true;
    const ca = a.filter.conditions.filter((c) => c.col === col);
    const cb = b.filter.conditions.filter((c) => c.col === col);
    if (!cb.length) continue;
    const ra = betweenOn(a, col);
    const rb = betweenOn(b, col);
    if (ra && rb && ca.length === 1 && cb.length === 1) {
      if (ra[1] < rb[0] || rb[1] < ra[0]) return false;
      continue;
    }
    const ta = ca.map(conditionText).sort().join('&');
    const tb = cb.map(conditionText).sort().join('&');
    if (ta !== tb) return true;
  }
  return true;
}

/** A step written from a suggestion, to check it (the copy with the new range). */
function suggestedStep(rules: RuleSet, s: Suggestion): Step {
  const base = rules.steps[s.fromIndex];
  return {
    ...base,
    name: s.name,
    filter: {
      mode: base.filter!.mode,
      conditions: base.filter!.conditions.map((c) =>
        c.col === s.col && c.between ? { ...c, between: [new PyFloat(s.between[0]), new PyFloat(s.between[1])] } : c,
      ),
    },
  };
}

/** Names of published grouping steps a suggestion would overlap (it must overlap none). */
function overlapsWith(rules: RuleSet, s: Suggestion): string[] {
  const step = suggestedStep(rules, s);
  return groupingSteps(rules)
    .filter((g) => stepsOverlap(step, g))
    .map((g) => String(g.name));
}

/**
 * New steps for NA cells that miss their nearest group by exactly one numeric band: a copy of that
 * group with the band moved next to it so the cell falls in (cells needing the same band share one
 * suggestion). Only cells with complete data and no group identified yet are used; cells that miss
 * by more than one condition get none. Only new groups: a suggestion never changes a published
 * step, and one that could overlap a published group is left out (KAN-164).
 */
export function suggestSteps(cells: UnassignedCell[], rules: RuleSet): Suggestion[] {
  const byKey = new Map<string, Suggestion & { k: number }>();
  for (const cell of actionableCells(cells)) {
    const best = cell.nearest[0];
    if (!best || best.failed.length !== 1) continue;
    const kc = best.failed[0];
    const c = kc.condition;
    const x = num(kc.actual);
    const lo = c.between ? num(c.between[0]) : undefined;
    const hi = c.between ? num(c.between[1]) : undefined;
    if (!c.between || c.col === undefined || x === undefined || lo === undefined || hi === undefined || hi < lo) continue;
    const { band, k } = nextBand(lo, hi, x);
    const key = `${best.stepIndex}|${c.col}|${band[0]}|${band[1]}`;
    if (!byKey.has(key)) {
      byKey.set(key, { name: '', fromStep: best.name, fromIndex: best.stepIndex, col: c.col, between: band, bandsAway: k, cells: [], k: x > hi ? k : -k });
    }
    byKey.get(key)!.cells.push(`${cell.runLabel}: ${cell.cellId}`);
  }
  return nameSuggestions(rules, [...byKey.values()]);
}

/** Gives each suggestion its code (or NEW-n) and drops those that could overlap a published group. */
function nameSuggestions(rules: RuleSet, list: Array<Suggestion & { k: number }>): Suggestion[] {
  const used = new Set(rules.steps.map((s) => String(s.name)));
  let n = 0;
  const out: Suggestion[] = [];
  for (const { k, ...s } of list) {
    let name = newCode(rules, rules.steps[s.fromIndex], s.col, s.between, k, used);
    if (!name) {
      do name = `NEW-${++n}`;
      while (used.has(name));
    }
    const named = { ...s, name };
    if (overlapsWith(rules, named).length) continue;
    used.add(name);
    out.push(named);
  }
  return out;
}

/**
 * The "every band" option: the same new range added to every other group that has the same range
 * on that column as the group a suggestion is copied from and differs only in other ranges. E.g.
 * BD (BC with Fast_R 6.51 - 7.5) also makes AD, CD, ZD and YD from AC, CC, ZC and YC. Only new
 * groups, none overlapping a published one or each other.
 */
export function suggestionsForEveryBand(suggestions: Suggestion[], rules: RuleSet): Suggestion[] {
  const used = new Set([...rules.steps.map((s) => String(s.name)), ...suggestions.map((s) => s.name)]);
  const out: Suggestion[] = [];
  const steps = rules.steps;
  const colsOf = (st: Step) => st.filter!.conditions.map((c) => c.col ?? '').sort().join('|');
  for (const s of suggestions.filter((x) => !x.copyOf)) {
    const from = steps[s.fromIndex];
    const fromBand = betweenOn(from, s.col);
    if (!from.filter || !fromBand) continue;
    const k = s.between[0] > fromBand[1] ? s.bandsAway : -s.bandsAway;
    steps.forEach((st, i) => {
      if (i === s.fromIndex || !st.filter || st.action !== 'keep' || st.filter.mode !== from.filter!.mode) return;
      const band = betweenOn(st, s.col);
      if (!band || bandKey(band) !== bandKey(fromBand) || colsOf(st) !== colsOf(from)) return;
      const name = newCode(rules, st, s.col, s.between, k, used);
      if (!name) return;
      const copy: Suggestion = { name, fromStep: String(st.name), fromIndex: i, col: s.col, between: s.between, bandsAway: s.bandsAway, cells: [], copyOf: s.name };
      const mine = suggestedStep(rules, copy);
      if (overlapsWith(rules, copy).length) return;
      if ([...suggestions, ...out].some((o) => stepsOverlap(mine, suggestedStep(rules, o)))) return;
      used.add(name);
      out.push(copy);
    });
  }
  return out;
}

const yamlScalar = (r: RuleScalar | undefined): string => {
  if (r instanceof PyFloat) return Number.isInteger(r.value) ? `${r.value}.0` : String(r.value);
  if (typeof r === 'string') return JSON.stringify(r);
  if (r === null || r === undefined) return 'null';
  return String(r);
};

function conditionYaml(c: Condition, between?: [number, number]): string {
  const parts: string[] = [];
  if (c.col !== undefined) parts.push(`col: ${JSON.stringify(c.col)}`);
  if (between) parts.push(`between: [${between.map(fmt).join(', ')}]`);
  else if (c.between) parts.push(`between: [${c.between.map(yamlScalar).join(', ')}]`);
  else {
    if (c.regex !== undefined) parts.push(`regex: ${JSON.stringify(c.regex)}`);
    if (c.regex === undefined) parts.push(`op: ${JSON.stringify(c.op)}`);
    if (c.values) parts.push(`values: [${c.values.map(yamlScalar).join(', ')}]`);
    else if (c.value !== undefined) parts.push(`value: ${yamlScalar(c.value)}`);
  }
  if (c.caseInsensitive) parts.push('case_insensitive: true');
  return `{ ${parts.join(', ')} }`;
}

function stepYaml(step: Step, s: Suggestion, indent: string): string {
  const filter = step.filter!;
  const lines = [
    `${indent}- name: ${JSON.stringify(s.name)}   # ${s.copyOf ? `new band of ${s.copyOf}, from ${step.name}` : `suggested from ${step.name}`}: ${s.col} ${fmt(s.between[0])} - ${fmt(s.between[1])}${s.copyOf ? '' : ` (${s.cells.length} NA cell${s.cells.length === 1 ? '' : 's'})`}`,
    `${indent}  filter:`,
    `${indent}    ${filter.mode}:`,
    ...filter.conditions.map((c) => `${indent}      - ${conditionYaml(c, c.col === s.col && c.between ? s.between : undefined)}`),
    `${indent}  then:`,
    `${indent}    action: ${step.action}`,
  ];
  if (step.set.length) {
    lines.push(`${indent}    set:`);
    for (const [k, v] of step.set) lines.push(`${indent}      ${JSON.stringify(k)}: ${yamlScalar(v)}`);
  }
  if (!step.once) lines.push(`${indent}  once: false`);
  return lines.join('\n') + '\n';
}

/**
 * The rules text with the suggested steps inserted before the first catch-all step (or at the end
 * of `steps`). The rest of the file, comments and formatting included, is left as it is.
 */
export function applySuggestions(yamlText: string, suggestions: Suggestion[], rules: RuleSet): string {
  if (!suggestions.length) return yamlText;
  const doc = parseDocument(yamlText, { version: '1.1', uniqueKeys: false });
  const steps = isMap(doc.contents) ? doc.contents.get('steps', true) : undefined;
  if (!isSeq(steps) || !steps.items.length) throw new Error("The rules have no 'steps' list to add to.");
  const catchAll = rules.steps.findIndex((s) => s.filter === null);
  const anchor = catchAll >= 0 ? steps.items[catchAll] : null;
  const lineStart = (offset: number) => yamlText.lastIndexOf('\n', offset - 1) + 1;
  let insertAt: number;
  let indent: string;
  if (anchor && (anchor as { range?: number[] }).range) {
    const start = (anchor as { range: number[] }).range[0];
    insertAt = lineStart(start);
    const line = yamlText.slice(insertAt, start);
    indent = line.slice(0, line.indexOf('-') >= 0 ? line.indexOf('-') : 0);
  } else {
    const last = steps.items[steps.items.length - 1] as { range?: number[] };
    const first = steps.items[0] as { range?: number[] };
    const firstLine = yamlText.slice(lineStart(first.range![0]), first.range![0]);
    indent = firstLine.slice(0, Math.max(0, firstLine.indexOf('-')));
    const end = last.range![2];
    insertAt = yamlText.indexOf('\n', end - 1) + 1 || yamlText.length;
  }
  const block = suggestions.map((s) => stepYaml(rules.steps[s.fromIndex], s, indent)).join('\n') + '\n';
  const before = yamlText.slice(0, insertAt);
  return (before.endsWith('\n') || before === '' ? before : before + '\n') + block + yamlText.slice(insertAt);
}

// ---------------------------------------------------------------------------
// Validation
// ---------------------------------------------------------------------------

export interface CellChange {
  runLabel: string;
  /** The run and row of the saved report (for the validation sheet). */
  runId?: string;
  row?: number;
  cellId: string;
  /** Group in the saved report ('' = NA). */
  from: string;
  /** Group under the proposed rules ('' = NA). */
  to: string;
}

export interface ValidationReport {
  /** Problems in the rules file; nothing else is checked when there are any. */
  errors: string[];
  warnings: string[];
  /** Runs that could not be grouped with the proposed rules (e.g. a column missing). */
  runErrors: Array<{ runLabel: string; message: string }>;
  cellsChecked: number;
  /** NA cells that the proposed rules group. */
  nowGrouped: CellChange[];
  /** Cells with complete data that stay NA. */
  stillUnassigned: CellChange[];
  /** NA cells with incomplete data (not converted or a value missing) that stay NA: ignored. */
  incomplete: CellChange[];
  /** Cells with a group that the proposed rules would move (including to NA) where the published rules keep them: not allowed. */
  changed: CellChange[];
  /**
   * Cells whose saved group differs from what the published rules give them today (graded with
   * older rules, e.g. the names C2R1 / C3R2 before BA / CB); the proposed rules give the same
   * group as the published ones, so the new groups do not change them (KAN-165). Information only.
   */
  gradedEarlier: CellChange[];
  /** Cells per group under the proposed rules. */
  groupCounts: Record<string, number>;
}

function groupOf(result: GroupingResult, row: number): string {
  const s = result.sourceStep[row];
  if (s === null || result.rules.steps[s].filter === null) return '';
  return text(result.frame.data[result.groupCol][row]);
}

/**
 * Groups every cell of the runs again with the proposed rules and compares with the saved reports:
 * which NA cells get a group, which stay NA, and which already grouped cells would move.
 */
export function validateProposal(yamlText: string, runs: RunReport[], currentRules: RuleSet): ValidationReport {
  const parsed = parseRules(yamlText);
  const report: ValidationReport = {
    errors: parsed.errors.map((e) => (e.path ? `${e.path}: ${e.message}` : e.message)),
    warnings: parsed.warnings.map((w) => (w.path ? `${w.path}: ${w.message}` : w.message)),
    runErrors: [],
    cellsChecked: 0,
    nowGrouped: [],
    stillUnassigned: [],
    incomplete: [],
    changed: [],
    gradedEarlier: [],
    groupCounts: {},
  };
  if (report.errors.length || !parsed.rules) return report;
  const oldCatchAll = catchAllNames(currentRules);
  const cols = ruleColumns(currentRules);
  for (const run of runs) {
    const idCol = cellIdColumn(run.frame);
    let result: GroupingResult;
    try {
      result = applySteps(dropColumn(run.frame, run.groupCol), parsed.rules, { groupCol: run.groupCol });
    } catch (e) {
      report.runErrors.push({ runLabel: run.label, message: (e as Error).message });
      continue;
    }
    // What the published rules give each cell today: a cell only "changes" if the new rules move it from there.
    let base: GroupingResult | null = null;
    try {
      base = applySteps(dropColumn(run.frame, run.groupCol), currentRules, { groupCol: run.groupCol });
    } catch {
      base = null;
    }
    const saved = run.frame.columns.includes(run.groupCol) ? run.frame.data[run.groupCol] : [];
    for (let row = 0; row < run.frame.length; row++) {
      const fromRaw = text(saved[row]);
      const from = oldCatchAll.has(fromRaw) ? '' : fromRaw.trim();
      const to = groupOf(result, row);
      const change = { runLabel: run.label, runId: run.runId, row, cellId: idCol ? text(run.frame.data[idCol][row]) : `row ${row + 1}`, from, to };
      report.cellsChecked++;
      const key = to || 'NA';
      report.groupCounts[key] = (report.groupCounts[key] ?? 0) + 1;
      if (from === '' && to) report.nowGrouped.push(change);
      else if (from === '') (rowCompleteness(run.frame, row, cols).complete ? report.stillUnassigned : report.incomplete).push(change);
      else if (to !== from) (base && to === groupOf(base, row) ? report.gradedEarlier : report.changed).push(change);
    }
  }
  return report;
}

// ---------------------------------------------------------------------------
// Add-only check and validation sheet (KAN-164)
// ---------------------------------------------------------------------------

/**
 * Why new rules are not only new groups added to the published ones (empty = they are): an
 * existing group removed, changed or moved, the default or preprocessing changed, or a new group
 * that is not a plain range group placed before the catch-all (NA) step, or that could overlap an
 * existing group or another new one. Retest groups (RC, KAN-220) take their cells before the grades,
 * so overlapping one is not a problem. Existing groups and their ranges are never changed, because
 * that would change cells already graded (owner, 17 Dec 2026).
 */
export function addOnlyProblems(current: RuleSet, next: RuleSet): string[] {
  const problems: string[] = [];
  const name = (s: Step) => String(s.name);
  const curNames = new Set(current.steps.map(name));
  const nextByName = new Map(next.steps.map((s) => [name(s), s]));
  const lines = (s: Step) => JSON.stringify([s.filter, s.action, s.set, s.once], (_k, v) => (v instanceof PyFloat ? { f: v.value } : v));
  for (const s of current.steps) {
    const n = nextByName.get(name(s));
    if (!n) problems.push(`Group ${name(s)} was removed.`);
    else if (lines(n) !== lines(s)) problems.push(`Group ${name(s)} was changed: existing groups and their ranges must stay as published.`);
  }
  const order = (steps: Step[]) => steps.map(name).filter((x) => curNames.has(x) && nextByName.has(x));
  if (order(current.steps).join('\u0000') !== order(next.steps).join('\u0000')) problems.push('The order of the existing groups changed.');
  if (current.defaultAction !== next.defaultAction) problems.push(`default_action changed (${current.defaultAction} → ${next.defaultAction}).`);
  if (JSON.stringify(current.preprocess ?? null) !== JSON.stringify(next.preprocess ?? null)) problems.push('The preprocess block changed.');
  const firstCatchAll = next.steps.findIndex((s) => s.filter === null);
  const added = next.steps.map((s, i) => ({ s, i })).filter(({ s }) => !curNames.has(name(s)));
  const existing = groupingSteps(current);
  added.forEach(({ s, i }) => {
    if (!s.filter) problems.push(`New group ${name(s)} has no conditions: it would take every cell not grouped above.`);
    else if (s.action !== 'keep' || s.set.length || !s.once) problems.push(`New group ${name(s)} must be a plain group (action keep, nothing set, once).`);
    if (firstCatchAll >= 0 && i > firstCatchAll) problems.push(`New group ${name(s)} comes after the NA step: it would never get a cell.`);
    if (!s.filter || isRetestStep(s)) return;
    const hit = existing.filter((g) => stepsOverlap(s, g)).map(name);
    if (hit.length) problems.push(`New group ${name(s)} overlaps ${hit.join(', ')}: a cell could match both.`);
  });
  for (let a = 0; a < added.length; a++)
    for (let b = a + 1; b < added.length; b++)
      if (added[a].s.filter && added[b].s.filter && !isRetestStep(added[a].s) && !isRetestStep(added[b].s) && stepsOverlap(added[a].s, added[b].s))
        problems.push(`New groups ${name(added[a].s)} and ${name(added[b].s)} overlap.`);
  return problems;
}

const csvField = (v: string) => (/[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);

/**
 * The validation sheet to check new rules outside the app: one row per cell whose group the new
 * rules give or keep from NA, and per already graded cell that would move, with the values the
 * rules check (CSV, opens in Excel).
 */
export function validationSheetCsv(report: ValidationReport, runs: RunReport[], cols: string[]): string {
  const byId = new Map(runs.map((r) => [r.runId, r]));
  const head = ['Run', 'Cell', ...cols, 'Group now', 'New group', 'Result'];
  const rows: string[][] = [];
  const add = (list: CellChange[], result: string) => {
    for (const c of list) {
      const run = c.runId !== undefined ? byId.get(c.runId) : undefined;
      const values = cols.map((col) => (run && c.row !== undefined && run.frame.columns.includes(col) ? text(run.frame.data[col][c.row]) : ''));
      rows.push([c.runLabel, c.cellId, ...values, c.from || 'NA', c.to || 'NA', result]);
    }
  };
  add(report.nowGrouped, 'NA → new group');
  add(report.stillUnassigned, 'Stays NA');
  add(report.changed, 'Would change group (not allowed)');
  add(report.gradedEarlier ?? [], 'Graded with older rules (not changed by the new groups)');
  return [head, ...rows].map((r) => r.map(csvField).join(',')).join('\r\n') + '\r\n';
}
