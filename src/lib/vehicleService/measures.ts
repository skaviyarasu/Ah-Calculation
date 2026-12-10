/**
 * Customer measures (KAN-98, TPS): what the customer experiences, for job cards delivered in a period.
 *   lead time = received → delivered;
 *   work      = time any stage was running (overlapping stages counted once), within the lead time;
 *   waiting   = lead time − work;
 *   on time   = delivered by the ORIGINAL promise (headline) and by the latest promise.
 * Clock time; working hours wait for the shop calendar (KAN-92).
 */
import { PHASES } from './phase.ts';
import type { CustomerContact, JobCard, JobCardPhase, PhaseLogEntry, StageLog } from './types.ts';

export interface DeliveredCard {
  card: JobCard;
  stageLogs: StageLog[];
  phaseLog: PhaseLogEntry[];
  contacts?: Pick<CustomerContact, 'contacted_at' | 'reached'>[];
}

export interface CardMeasure {
  card: JobCard;
  leadMinutes: number;
  workMinutes: number;
  waitingMinutes: number;
  /** Minutes delivered after the original / latest promise (negative = early); null = no promise. */
  vsOriginal: number | null;
  vsLatest: number | null;
  onTimeOriginal: boolean | null;
  onTimeLatest: boolean | null;
  /** The promise was revised to a later time. */
  moved: boolean;
  /** Late against the original promise, or the promise was moved later (needs an original promise). */
  slipped: boolean;
  /** For a slipped card: the customer was reached before the original promise passed (KAN-99). */
  informedInTime: boolean | null;
  phaseMinutes: Partial<Record<JobCardPhase, number>>;
}

const ms = (iso: string) => Date.parse(iso);

/** Total minutes covered by the intervals inside [from, to], overlaps counted once. */
export function unionMinutes(intervals: Array<[number, number]>, from: number, to: number): number {
  const clipped = intervals
    .map(([a, b]) => [Math.max(a, from), Math.min(b, to)] as [number, number])
    .filter(([a, b]) => b > a)
    .sort((x, y) => x[0] - y[0]);
  let total = 0;
  let curStart = -Infinity;
  let curEnd = -Infinity;
  for (const [a, b] of clipped) {
    if (a > curEnd) {
      if (curEnd > curStart) total += curEnd - curStart;
      curStart = a;
      curEnd = b;
    } else if (b > curEnd) curEnd = b;
  }
  if (curEnd > curStart) total += curEnd - curStart;
  return total / 60000;
}

/** Measures for one delivered job card. Stage logs still running at delivery count up to delivery. */
export function cardMeasure({ card, stageLogs, phaseLog, contacts = [] }: DeliveredCard): CardMeasure {
  const start = ms(card.received_at);
  const end = ms(card.delivered_at as string);
  const leadMinutes = Math.max(0, (end - start) / 60000);
  const workMinutes = Math.min(leadMinutes, unionMinutes(stageLogs.map((l) => [ms(l.started_at), l.ended_at ? ms(l.ended_at) : end]), start, end));
  const vsOriginal = card.expected_delivery_at ? (end - ms(card.expected_delivery_at)) / 60000 : null;
  const latest = card.revised_delivery_at ?? card.expected_delivery_at;
  const vsLatest = latest ? (end - ms(latest)) / 60000 : null;
  const phaseMinutes: Partial<Record<JobCardPhase, number>> = {};
  for (const visit of phaseLog) {
    const minutes = Math.max(0, (Math.min(visit.left_at ? ms(visit.left_at) : end, end) - ms(visit.entered_at)) / 60000);
    phaseMinutes[visit.phase] = (phaseMinutes[visit.phase] ?? 0) + minutes;
  }
  const moved = Boolean(card.revised_delivery_at && card.expected_delivery_at && ms(card.revised_delivery_at) > ms(card.expected_delivery_at));
  const slipped = vsOriginal !== null && (vsOriginal > 0 || moved);
  const informedInTime = slipped ? contacts.some((c) => c.reached && ms(c.contacted_at) <= ms(card.expected_delivery_at as string)) : null;
  return {
    card,
    leadMinutes,
    workMinutes,
    waitingMinutes: leadMinutes - workMinutes,
    vsOriginal,
    vsLatest,
    onTimeOriginal: vsOriginal === null ? null : vsOriginal <= 0,
    onTimeLatest: vsLatest === null ? null : vsLatest <= 0,
    moved,
    slipped,
    informedInTime,
    phaseMinutes,
  };
}

export interface MeasureSummary {
  delivered: number;
  /** Cards that had an original promise (the base of the on-time and moved rates). */
  withPromise: number;
  /** 0–1; null when no card had a promise. */
  onTimeOriginal: number | null;
  onTimeLatest: number | null;
  moved: number | null;
  /** Cards that slipped (late vs original promise, or promise moved later). */
  slipped: number;
  /** Share of slipped cards where the customer was reached before the original promise; null = none slipped. */
  informedInTime: number | null;
  avgLeadMinutes: number | null;
  medianLeadMinutes: number | null;
  /** Work as a share of all lead time, 0–1. */
  workShare: number | null;
  avgWorkMinutes: number | null;
  avgWaitingMinutes: number | null;
  /** Average minutes per delivered card spent in each phase (cards that skipped a phase count 0). */
  avgPhaseMinutes: Record<JobCardPhase, number>;
}

export function median(values: number[]): number | null {
  if (!values.length) return null;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

const share = (part: number, whole: number) => (whole ? part / whole : null);

export function summarizeMeasures(measures: CardMeasure[]): MeasureSummary {
  const n = measures.length;
  const promised = measures.filter((m) => m.vsOriginal !== null);
  const latestPromised = measures.filter((m) => m.vsLatest !== null);
  const lead = measures.reduce((t, m) => t + m.leadMinutes, 0);
  const work = measures.reduce((t, m) => t + m.workMinutes, 0);
  const avgPhaseMinutes = Object.fromEntries(PHASES.map((p) => [p, n ? measures.reduce((t, m) => t + (m.phaseMinutes[p] ?? 0), 0) / n : 0])) as Record<JobCardPhase, number>;
  return {
    delivered: n,
    withPromise: promised.length,
    onTimeOriginal: share(promised.filter((m) => m.onTimeOriginal).length, promised.length),
    onTimeLatest: share(latestPromised.filter((m) => m.onTimeLatest).length, latestPromised.length),
    moved: share(promised.filter((m) => m.moved).length, promised.length),
    slipped: measures.filter((m) => m.slipped).length,
    informedInTime: share(measures.filter((m) => m.informedInTime).length, measures.filter((m) => m.slipped).length),
    avgLeadMinutes: n ? lead / n : null,
    medianLeadMinutes: median(measures.map((m) => m.leadMinutes)),
    workShare: lead ? work / lead : null,
    avgWorkMinutes: n ? work / n : null,
    avgWaitingMinutes: n ? (lead - work) / n : null,
    avgPhaseMinutes,
  };
}

/** Monday (local) of the week a time falls in, as YYYY-MM-DD. */
export function weekStart(iso: string): string {
  const d = new Date(iso);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Summary per delivery week, oldest first. */
export function measuresByWeek(measures: CardMeasure[]): Array<{ week: string; summary: MeasureSummary }> {
  const weeks = new Map<string, CardMeasure[]>();
  for (const m of measures) {
    const w = weekStart(m.card.delivered_at as string);
    weeks.set(w, [...(weeks.get(w) ?? []), m]);
  }
  return [...weeks.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([week, list]) => ({ week, summary: summarizeMeasures(list) }));
}

export const formatShare = (value: number | null) => (value === null ? '—' : `${Math.round(value * 100)}%`);
