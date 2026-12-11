/**
 * Planned against actual time on a job card (KAN-95): per stage (and problem), per problem and per
 * phase, with the same tolerance the database uses to record deviations. Running stage logs and the
 * current phase count up to `now`, so the screen can show an overrun before it is recorded.
 */
import { workingMinutes } from './calendar.ts';
import { logMinutes } from './durations.ts';
import { PHASE_LABEL } from './phase.ts';
import { formatMoney } from './totals.ts';
import type { Deviation, DeviationReason, DeviationRow, JobCardPhase, PhaseLimit, PhaseLogEntry, Problem, ServiceStage, ShopCalendar, StageLog } from './types.ts';

/** no_target: nothing to compare; on_plan: within the plan; in_tolerance: over plan but within the tolerance; over: a deviation. */
export type TimeState = 'no_target' | 'on_plan' | 'in_tolerance' | 'over';

export function timeState(plannedMinutes: number | null, actualMinutes: number, tolerancePct: number): TimeState {
  if (plannedMinutes === null || !(plannedMinutes > 0)) return 'no_target';
  if (actualMinutes <= plannedMinutes) return 'on_plan';
  return actualMinutes > plannedMinutes * (1 + tolerancePct / 100) ? 'over' : 'in_tolerance';
}

export interface TimeRow {
  plannedMinutes: number | null;
  actualMinutes: number;
  /** Still counting (a running stage log, or the phase the card is in). */
  running: boolean;
}

export interface StageTimeRow extends TimeRow {
  stageId: string;
  problemId: string | null;
}

/** Time per stage and problem, as the database groups it for stage deviations. */
export function stageTimes(logs: StageLog[], stages: ServiceStage[], now: Date = new Date()): StageTimeRow[] {
  const standard = new Map(stages.map((s) => [s.id, s.standard_minutes]));
  const order = new Map(stages.map((s) => [s.id, s.sort_order]));
  const rows = new Map<string, StageTimeRow>();
  for (const log of logs) {
    const key = `${log.stage_id}|${log.problem_id ?? ''}`;
    const row = rows.get(key) ?? { stageId: log.stage_id, problemId: log.problem_id, plannedMinutes: standard.get(log.stage_id) ?? null, actualMinutes: 0, running: false };
    row.actualMinutes += logMinutes(log, now);
    row.running ||= !log.ended_at;
    rows.set(key, row);
  }
  return [...rows.values()].sort((a, b) => (order.get(a.stageId) ?? 0) - (order.get(b.stageId) ?? 0));
}

export interface ProblemTimeRow extends TimeRow {
  problemId: string;
}

/** Time per problem (stage logs linked to it) against its estimate. Every problem gets a row. */
export function problemTimes(logs: StageLog[], problems: Problem[], now: Date = new Date()): ProblemTimeRow[] {
  return problems.map((p) => {
    const own = logs.filter((l) => l.problem_id === p.id);
    return {
      problemId: p.id,
      plannedMinutes: p.estimated_hours === null ? null : p.estimated_hours * 60,
      actualMinutes: own.reduce((t, l) => t + logMinutes(l, now), 0),
      running: own.some((l) => !l.ended_at),
    };
  });
}

export interface PhaseTimeRow extends TimeRow {
  phase: JobCardPhase;
  visits: number;
}

/** Time per phase (all visits added up) against the service type's limit, in process order. */
/** Phase time counts shop working hours when a calendar is given (KAN-100), as the database does. */
export function phaseTimes(log: PhaseLogEntry[], limits: PhaseLimit[], phases: JobCardPhase[], now: Date = new Date(), calendar: ShopCalendar | null = null): PhaseTimeRow[] {
  const limit = new Map(limits.map((l) => [l.phase, l.limit_hours * 60]));
  return phases
    .map((phase) => {
      const visits = log.filter((v) => v.phase === phase);
      return {
        phase,
        visits: visits.length,
        plannedMinutes: limit.get(phase) ?? null,
        actualMinutes: visits.reduce(
          (t, v) => t + (calendar ? workingMinutes(calendar, v.entered_at, v.left_at ?? now) : logMinutes({ started_at: v.entered_at, ended_at: v.left_at }, now)),
          0,
        ),
        running: visits.some((v) => !v.left_at),
      };
    })
    .filter((r) => r.visits > 0 || r.plannedMinutes !== null);
}

export const unexplainedCount = (deviations: Pick<Deviation, 'reason_id'>[]): number => deviations.filter((d) => d.reason_id === null).length;

export const DEVIATION_KIND_LABEL: Record<Deviation['kind'], string> = {
  stage: 'Stage',
  problem: 'Problem',
  phase: 'Phase',
  delivery: 'Delivery',
  analysis: 'Analysis',
  quote: 'Over quote',
};

/** Planned / actual / over as text: rupees incl. GST for 'quote', time for the other kinds. */
export function deviationFigures(d: Pick<Deviation, 'kind' | 'planned_minutes' | 'actual_minutes' | 'over_minutes' | 'planned_amount' | 'actual_amount'>, formatTime: (m: number) => string) {
  if (d.kind === 'quote') {
    const planned = Number(d.planned_amount ?? 0);
    const actual = Number(d.actual_amount ?? 0);
    return { planned: `₹${formatMoney(planned)}`, actual: `₹${formatMoney(actual)}`, over: `₹${formatMoney(Math.round((actual - planned) * 100) / 100)}` };
  }
  return { planned: formatTime(Number(d.planned_minutes)), actual: formatTime(Number(d.actual_minutes)), over: formatTime(Number(d.over_minutes)) };
}

/** "Washing · Brake noise", "Brake noise", "Inspection", "Delivery promise". */
export function deviationSubject(
  d: Pick<Deviation, 'kind' | 'stage_id' | 'problem_id' | 'phase'>,
  stageName: (id: string) => string,
  problemName: (id: string) => string,
): string {
  switch (d.kind) {
    case 'stage':
      return d.stage_id ? stageName(d.stage_id) + (d.problem_id ? ` · ${problemName(d.problem_id)}` : '') : 'Stage';
    case 'problem':
    case 'analysis':
    case 'quote':
      return d.problem_id ? problemName(d.problem_id) : 'Problem';
    case 'phase':
      return d.phase ? PHASE_LABEL[d.phase] : 'Phase';
    default:
      return 'Delivery promise';
  }
}

export interface ReasonCount {
  /** null = not explained yet. */
  reasonId: string | null;
  name: string;
  count: number;
  overMinutes: number;
}

/** Deviations per reason, most frequent first; unexplained ones last. */
export function countByReason(rows: Pick<DeviationRow, 'reason_id' | 'over_minutes'>[], reasons: DeviationReason[]): ReasonCount[] {
  const names = new Map(reasons.map((r) => [r.id, r.name]));
  const counts = new Map<string | null, ReasonCount>();
  for (const r of rows) {
    const c = counts.get(r.reason_id) ?? { reasonId: r.reason_id, name: r.reason_id === null ? 'No reason yet' : names.get(r.reason_id) ?? 'Unknown reason', count: 0, overMinutes: 0 };
    c.count += 1;
    c.overMinutes += Number(r.over_minutes) || 0;
    counts.set(r.reason_id, c);
  }
  return [...counts.values()].sort((a, b) => (a.reasonId === null ? 1 : b.reasonId === null ? -1 : b.count - a.count || a.name.localeCompare(b.name)));
}
