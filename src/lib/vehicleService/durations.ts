/**
 * Time spent on a job card, from its stage logs: per stage, per technician and per problem.
 * A stage that is still running counts up to `now`.
 */
import type { StageLog } from './types.ts';

/** Minutes of one log (running logs count up to now; never negative). */
export function logMinutes(log: Pick<StageLog, 'started_at' | 'ended_at'>, now: Date = new Date()): number {
  const start = Date.parse(log.started_at);
  const end = log.ended_at ? Date.parse(log.ended_at) : now.getTime();
  if (!Number.isFinite(start) || !Number.isFinite(end)) return 0;
  return Math.max(0, (end - start) / 60000);
}

export interface DurationRow {
  /** stage / technician / problem id; null = not set on the log. */
  key: string | null;
  minutes: number;
  logs: number;
  /** At least one log of this row is still running. */
  running: boolean;
}

function sumBy(logs: StageLog[], keyOf: (l: StageLog) => string | null, now: Date): DurationRow[] {
  const rows = new Map<string | null, DurationRow>();
  for (const log of logs) {
    const key = keyOf(log);
    const row = rows.get(key) ?? { key, minutes: 0, logs: 0, running: false };
    row.minutes += logMinutes(log, now);
    row.logs += 1;
    row.running ||= !log.ended_at;
    rows.set(key, row);
  }
  return [...rows.values()];
}

export interface DurationSummary {
  total: number;
  byStage: DurationRow[];
  byTechnician: DurationRow[];
  byProblem: DurationRow[];
  /** Stage logs that have not been stopped. */
  running: StageLog[];
}

export function summarizeDurations(logs: StageLog[], now: Date = new Date()): DurationSummary {
  return {
    total: logs.reduce((t, l) => t + logMinutes(l, now), 0),
    byStage: sumBy(logs, (l) => l.stage_id, now),
    byTechnician: sumBy(logs, (l) => l.technician_id, now),
    byProblem: sumBy(logs, (l) => l.problem_id, now),
    running: logs.filter((l) => !l.ended_at),
  };
}

/** "45 min", "2 h 05 min", "3 d 4 h". */
export function formatMinutes(minutes: number): string {
  const m = Math.round(minutes);
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h} h ${String(m % 60).padStart(2, '0')} min`;
  return `${Math.floor(h / 24)} d ${h % 24} h`;
}
