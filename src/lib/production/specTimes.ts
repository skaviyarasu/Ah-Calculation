/**
 * KAN-245: value and non-value time per stage for each battery specification (chemistry + voltage + capacity),
 * current period against earlier history, so the gap shows where a specification got slower or faster.
 * - Value time at a stage: working minutes from start to finish there.
 * - Non-value time before a stage: working minutes the pack waited from being ready (its previous stage finished,
 *   or its release) to the start; before Packing this is the pack supermarket.
 * Times are in working minutes of the shop calendar. Failed and cancelled logs are left out, as in the Bottleneck tab.
 */
import type { ShopCalendar } from '../vehicleService/types.ts';
import { workingMinutes } from '../vehicleService/calendar.ts';
import { median, modelLabel } from './index.ts';
import type { Pack, Stage, StageLog, WorkOrderLine } from './index.ts';

export interface TimePair {
  /** Median minutes in the current period (null = nothing measured). */
  current: number | null;
  /** Median minutes before the current period. */
  history: number | null;
  currentCount: number;
  historyCount: number;
  /** current − history in minutes (positive = slower now); null unless both are measured. */
  gap: number | null;
  /** gap as a share of history (0.25 = 25 % slower); null when history is 0 or missing. */
  gapShare: number | null;
}

export interface StageTimes {
  stage: Stage;
  value: TimePair;
  nonValue: TimePair;
}

export interface SpecTimes {
  key: string;
  label: string;
  stages: StageTimes[];
  /** Sum of the stage medians (stages with a time). */
  value: TimePair;
  nonValue: TimePair;
  /** Value time / (value + non-value), current and history (null when nothing measured). */
  valueShare: { current: number | null; history: number | null };
  /** Packs with at least one finished stage in the current period / before. */
  currentPacks: number;
  historyPacks: number;
}

export const specKey = (l: { chemistry: string; voltage_v: number | string; capacity_ah: number | string }) => `${l.chemistry}|${Number(l.voltage_v)}|${Number(l.capacity_ah)}`;

function pair(cur: number[], hist: number[]): TimePair {
  const current = median(cur);
  const history = median(hist);
  const gap = current !== null && history !== null ? current - history : null;
  return { current, history, currentCount: cur.length, historyCount: hist.length, gap, gapShare: gap !== null && history ? gap / history : null };
}

/** Pair of totals from the stage medians: sums of the measured stages on each side. */
function totalPair(pairs: TimePair[]): TimePair {
  const cur = pairs.filter((p) => p.current !== null);
  const hist = pairs.filter((p) => p.history !== null);
  const current = cur.length ? cur.reduce((s, p) => s + (p.current as number), 0) : null;
  const history = hist.length ? hist.reduce((s, p) => s + (p.history as number), 0) : null;
  const gap = current !== null && history !== null ? current - history : null;
  return {
    current,
    history,
    currentCount: Math.max(0, ...cur.map((p) => p.currentCount)),
    historyCount: Math.max(0, ...hist.map((p) => p.historyCount)),
    gap,
    gapShare: gap !== null && history ? gap / history : null,
  };
}

const share = (v: number | null, n: number | null) => (v === null && n === null ? null : (v ?? 0) + (n ?? 0) > 0 ? (v ?? 0) / ((v ?? 0) + (n ?? 0)) : null);

/**
 * Times per specification and line stage. A finished stage log counts as current when it finished at or after
 * `since`, else as history. Specifications with nothing measured are left out; most current packs first.
 */
export function specTimes(stages: Stage[], packs: Pack[], lines: WorkOrderLine[], logs: StageLog[], calendar: ShopCalendar | null, since: number): SpecTimes[] {
  const line = new Map(lines.map((l) => [l.id, l]));
  const packById = new Map(packs.map((p) => [p.id, p]));
  const onLine = [...stages].filter((s) => s.on_line).sort((a, b) => a.seq - b.seq);
  const onLineIds = new Set(onLine.map((s) => s.id));
  const logsByPack = new Map<string, StageLog[]>();
  for (const l of logs) logsByPack.set(l.pack_id, [...(logsByPack.get(l.pack_id) ?? []), l]);

  type Bucket = { label: string; value: Map<string, [number[], number[]]>; wait: Map<string, [number[], number[]]>; cur: Set<string>; hist: Set<string> };
  const buckets = new Map<string, Bucket>();
  for (const l of logs) {
    if (!l.ended_at || !onLineIds.has(l.stage_id)) continue;
    if ((l.note ?? '').startsWith('Failed:') || l.note === 'Work order cancelled') continue;
    const pack = packById.get(l.pack_id);
    const spec = pack ? line.get(pack.line_id) : undefined;
    if (!pack || !spec) continue;
    const key = specKey(spec);
    let b = buckets.get(key);
    if (!b) buckets.set(key, (b = { label: modelLabel(spec), value: new Map(), wait: new Map(), cur: new Set(), hist: new Set() }));
    const side = new Date(l.ended_at).getTime() >= since ? 0 : 1;
    (side === 0 ? b.cur : b.hist).add(pack.id);
    const v = b.value.get(l.stage_id) ?? [[], []];
    v[side].push(workingMinutes(calendar, l.started_at, l.ended_at));
    b.value.set(l.stage_id, v);
    const before = (logsByPack.get(l.pack_id) ?? []).filter((o) => o.id !== l.id && o.ended_at && o.ended_at <= l.started_at).map((o) => o.ended_at as string).sort().at(-1);
    const from = before ?? pack.created_at;
    const w = b.wait.get(l.stage_id) ?? [[], []];
    w[side].push(workingMinutes(calendar, from, l.started_at));
    b.wait.set(l.stage_id, w);
  }

  return [...buckets.entries()]
    .map(([key, b]) => {
      const st = onLine.map((stage) => {
        const v = b.value.get(stage.id) ?? [[], []];
        const w = b.wait.get(stage.id) ?? [[], []];
        return { stage, value: pair(v[0], v[1]), nonValue: pair(w[0], w[1]) };
      });
      const value = totalPair(st.map((s) => s.value));
      const nonValue = totalPair(st.map((s) => s.nonValue));
      return {
        key,
        label: b.label,
        stages: st,
        value,
        nonValue,
        valueShare: { current: share(value.current, nonValue.current), history: share(value.history, nonValue.history) },
        currentPacks: b.cur.size,
        historyPacks: b.hist.size,
      };
    })
    .sort((a, b) => b.currentPacks - a.currentPacks || b.historyPacks - a.historyPacks || a.label.localeCompare(b.label));
}

/** "+25 min (+12%)", "−10 min (−5%)", "same", or null when there is no gap to show. */
export function gapText(p: TimePair, fmt: (m: number) => string): string | null {
  if (p.gap === null) return null;
  if (Math.round(p.gap) === 0) return 'same';
  const sign = p.gap > 0 ? '+' : '−';
  const pct = p.gapShare === null ? '' : ` (${sign}${Math.round(Math.abs(p.gapShare) * 100)}%)`;
  return `${sign}${fmt(Math.abs(p.gap))}${pct}`;
}
