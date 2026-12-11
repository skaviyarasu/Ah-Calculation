/**
 * Customer measures (KAN-98, TPS): what the customer experiences, for job cards delivered in a period.
 *   lead time = received → delivered;
 *   work      = time any stage was running (overlapping stages counted once), within the lead time;
 *   waiting   = lead time − work;
 *   on time   = delivered by the FIRM promise (headline; KAN-91 — the provisional intake promise when
 *               a card never got a firm one) and by the latest promise.
 * Clock time, and also shop working hours when the card's calendar is given (KAN-100): working lead
 * time, working waiting (working lead − work, never below 0) and time per phase.
 */
import { workingMinutes } from './calendar.ts';
import { baselinePromise } from './delivery.ts';
import { PHASES } from './phase.ts';
import type { CustomerContact, JobCard, JobCardPhase, PhaseLogEntry, ShopCalendar, StageLog, JobCardWait, Problem, QualityCheck } from './types.ts';

export interface DeliveredCard {
  card: JobCard;
  stageLogs: StageLog[];
  phaseLog: PhaseLogEntry[];
  contacts?: Pick<CustomerContact, 'contacted_at' | 'reached'>[];
  /** Recorded waiting periods (KAN-92). */
  waits?: JobCardWait[];
  /** Quality checks with items, and the problems they cover (KAN-101). */
  qualityChecks?: QualityCheck[];
  problems?: Array<Pick<Problem, 'id' | 'technician_id' | 'problem_type_id'> & Partial<Pick<Problem, 'approval'>>>;
  /** Ids of this card's problems that came back (a confirmed comeback points at them; KAN-102). */
  cameBack?: string[];
  /** The card's shop calendar; without one, working figures equal clock figures. */
  calendar?: ShopCalendar | null;
}

export interface CardMeasure {
  card: JobCard;
  leadMinutes: number;
  workMinutes: number;
  waitingMinutes: number;
  /** Lead time and waiting in shop working hours. */
  workingLeadMinutes: number;
  workingWaitingMinutes: number;
  /** Minutes delivered after the firm (baseline) / latest promise (negative = early); null = no promise. */
  vsOriginal: number | null;
  vsLatest: number | null;
  onTimeOriginal: boolean | null;
  onTimeLatest: boolean | null;
  /** The promise was revised to a later time. */
  moved: boolean;
  /** Late against the firm promise, or the promise was moved later (needs a baseline promise). */
  slipped: boolean;
  /** For a slipped card: the customer was reached before the firm promise passed (KAN-99). */
  informedInTime: boolean | null;
  phaseMinutes: Partial<Record<JobCardPhase, number>>;
  /** Time per phase in shop working hours. */
  workingPhaseMinutes: Partial<Record<JobCardPhase, number>>;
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
export function cardMeasure({ card, stageLogs, phaseLog, contacts = [], calendar = null }: DeliveredCard): CardMeasure {
  const start = ms(card.received_at);
  const end = ms(card.delivered_at as string);
  const leadMinutes = Math.max(0, (end - start) / 60000);
  const workMinutes = Math.min(leadMinutes, unionMinutes(stageLogs.map((l) => [ms(l.started_at), l.ended_at ? ms(l.ended_at) : end]), start, end));
  const baseline = baselinePromise(card);
  const vsOriginal = baseline ? (end - ms(baseline)) / 60000 : null;
  const latest = card.revised_delivery_at ?? baseline;
  const vsLatest = latest ? (end - ms(latest)) / 60000 : null;
  const workingLeadMinutes = calendar ? workingMinutes(calendar, start, end) : leadMinutes;
  const phaseMinutes: Partial<Record<JobCardPhase, number>> = {};
  const workingPhaseMinutes: Partial<Record<JobCardPhase, number>> = {};
  for (const visit of phaseLog) {
    const left = Math.min(visit.left_at ? ms(visit.left_at) : end, end);
    const minutes = Math.max(0, (left - ms(visit.entered_at)) / 60000);
    phaseMinutes[visit.phase] = (phaseMinutes[visit.phase] ?? 0) + minutes;
    workingPhaseMinutes[visit.phase] = (workingPhaseMinutes[visit.phase] ?? 0) + (calendar ? workingMinutes(calendar, ms(visit.entered_at), left) : minutes);
  }
  const moved = Boolean(card.revised_delivery_at && baseline && ms(card.revised_delivery_at) > ms(baseline));
  const slipped = vsOriginal !== null && (vsOriginal > 0 || moved);
  const informedInTime = slipped ? contacts.some((c) => c.reached && ms(c.contacted_at) <= ms(baseline as string)) : null;
  return {
    card,
    leadMinutes,
    workMinutes,
    waitingMinutes: leadMinutes - workMinutes,
    workingLeadMinutes,
    workingWaitingMinutes: Math.max(0, workingLeadMinutes - workMinutes),
    vsOriginal,
    vsLatest,
    onTimeOriginal: vsOriginal === null ? null : vsOriginal <= 0,
    onTimeLatest: vsLatest === null ? null : vsLatest <= 0,
    moved,
    slipped,
    informedInTime,
    phaseMinutes,
    workingPhaseMinutes,
  };
}

export interface MeasureSummary {
  delivered: number;
  /** Cards that had a firm (or provisional) promise: the base of the on-time and moved rates. */
  withPromise: number;
  /** 0–1; null when no card had a promise. */
  onTimeOriginal: number | null;
  onTimeLatest: number | null;
  moved: number | null;
  /** Cards that slipped (late vs the firm promise, or promise moved later). */
  slipped: number;
  /** Share of slipped cards where the customer was reached before the firm promise; null = none slipped. */
  informedInTime: number | null;
  avgLeadMinutes: number | null;
  medianLeadMinutes: number | null;
  /** Work as a share of all lead time, 0–1. */
  workShare: number | null;
  avgWorkMinutes: number | null;
  avgWaitingMinutes: number | null;
  /** Average minutes per delivered card spent in each phase (cards that skipped a phase count 0). */
  avgPhaseMinutes: Record<JobCardPhase, number>;
  /** The same figures in shop working hours. */
  avgWorkingLeadMinutes: number | null;
  medianWorkingLeadMinutes: number | null;
  /** Work as a share of working lead time, 0–1 (capped at 1). */
  workingWorkShare: number | null;
  avgWorkingWaitingMinutes: number | null;
  avgWorkingPhaseMinutes: Record<JobCardPhase, number>;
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
  const workingLead = measures.reduce((t, m) => t + m.workingLeadMinutes, 0);
  const workingWaiting = measures.reduce((t, m) => t + m.workingWaitingMinutes, 0);
  const perPhase = (pick: (m: CardMeasure) => Partial<Record<JobCardPhase, number>>) =>
    Object.fromEntries(PHASES.map((p) => [p, n ? measures.reduce((t, m) => t + (pick(m)[p] ?? 0), 0) / n : 0])) as Record<JobCardPhase, number>;
  const avgPhaseMinutes = perPhase((m) => m.phaseMinutes);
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
    avgWorkingLeadMinutes: n ? workingLead / n : null,
    medianWorkingLeadMinutes: median(measures.map((m) => m.workingLeadMinutes)),
    workingWorkShare: workingLead ? Math.min(1, work / workingLead) : null,
    avgWorkingWaitingMinutes: n ? workingWaiting / n : null,
    avgWorkingPhaseMinutes: perPhase((m) => m.workingPhaseMinutes),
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
