/**
 * Final quality check (KAN-101, TPS jidoka: do not pass a defect on to the customer).
 *
 * - A named checker who did not work on the job confirms each approved problem: fixed or not,
 *   with a road/function test result and a note. Mirrors vs_record_quality_check.
 * - Completing needs the latest check passed, covering every approved problem, with no work
 *   logged after it. Mirrors vs_complete_job_card.
 * - First-time-right: the job card's first check passed (per problem for technician/type views).
 */
import { pendingActionBlocker } from './inspection.ts';
import type { Handover, JobCardCheck, Problem, QualityCheck, StageLog, Technician, TestResult } from './types.ts';

export const TEST_RESULT_LABEL: Record<TestResult, string> = {
  passed: 'Test passed',
  failed: 'Test failed',
  not_tested: 'Not tested',
};

export const HANDOVER_QUESTIONS: Array<{ key: keyof Pick<Handover, 'work_explained' | 'old_parts_shown' | 'advice_given'>; label: string }> = [
  { key: 'work_explained', label: 'Work explained to the customer' },
  { key: 'old_parts_shown', label: 'Old parts shown (or none replaced)' },
  { key: 'advice_given', label: 'Advice given (care, next service)' },
];

/** A problem fails the check when it was recorded fixed but the checker does not confirm it, or its test failed. */
export const itemPasses = (status: Problem['status'], fixed: boolean, test: TestResult): boolean => !(status === 'fixed' && !fixed) && test !== 'failed';

/** Technicians who worked on the problem: assigned to it, or logged time on it. */
export function workersOf(problem: Pick<Problem, 'id' | 'technician_id'>, logs: Pick<StageLog, 'problem_id' | 'technician_id'>[]): Set<string> {
  const out = new Set<string>();
  if (problem.technician_id) out.add(problem.technician_id);
  for (const l of logs) if (l.problem_id === problem.id && l.technician_id) out.add(l.technician_id);
  return out;
}

const approved = (problems: Problem[]) => problems.filter((p) => p.approval === 'approved');

/** Active technicians who may check every approved problem (worked on none of them). */
export function eligibleCheckers(technicians: Technician[], problems: Problem[], logs: StageLog[]): Technician[] {
  const busy = new Set<string>();
  for (const p of approved(problems)) for (const t of workersOf(p, logs)) busy.add(t);
  return technicians.filter((t) => t.active && !busy.has(t.id));
}

type Bundle = {
  card: { status: string; phase: string };
  problems: Problem[];
  stageLogs: StageLog[];
  qualityChecks: QualityCheck[];
  /** KAN-125: a running check action (e.g. charging) holds the quality check and Completed. */
  checks?: Pick<JobCardCheck, 'result' | 'action_label'>[];
};

/** Why a quality check cannot be recorded now (null = it can). */
export function qualityCheckBlocker(b: Bundle): string | null {
  if (b.card.status !== 'open' || b.card.phase !== 'in_service') return 'The quality check is done while the job card is in service.';
  if (b.stageLogs.some((l) => !l.ended_at)) return 'Stop the running stage first.';
  const actions = pendingActionBlocker(b.checks);
  if (actions) return actions;
  const open = approved(b.problems).filter((p) => p.status === 'open').length;
  if (open > 0) return `Finish the work first: ${open} approved problem${open === 1 ? '' : 's'} still open (mark fixed or not fixed).`;
  if (approved(b.problems).length === 0) return 'No approved problem to check.';
  return null;
}

export const latestCheck = (checks: QualityCheck[]): QualityCheck | null =>
  checks.reduce<QualityCheck | null>((m, c) => (m === null || c.checked_at >= m.checked_at ? c : m), null);

/** Why the job card cannot be completed yet for quality reasons (null = OK). */
export function completeQualityBlocker(b: Bundle): string | null {
  const actions = pendingActionBlocker(b.checks);
  if (actions) return actions;
  const last = latestCheck(b.qualityChecks);
  if (!last) return 'Record a passed quality check first (Quality check tab).';
  if (!last.passed) return 'The last quality check failed; fix the problems and check again.';
  const covered = new Set(last.items.map((i) => i.problem_id));
  const missing = approved(b.problems).filter((p) => !covered.has(p.id)).length;
  if (missing > 0) return `The last quality check does not cover ${missing} approved problem${missing === 1 ? '' : 's'}; check again.`;
  if (b.stageLogs.some((l) => l.started_at > last.checked_at)) return 'Work was logged after the last quality check; check again.';
  return null;
}

/** First-time-right of a job card: its first check passed; null when never checked. */
export function firstTimeRight(checks: Pick<QualityCheck, 'checked_at' | 'passed'>[]): boolean | null {
  if (checks.length === 0) return null;
  return [...checks].sort((a, b) => a.checked_at.localeCompare(b.checked_at))[0].passed;
}

export interface FtrRow {
  key: string;
  checked: number;
  right: number;
}

/**
 * First-time-right per problem, grouped (by technician or problem type): a problem is right first
 * time when the first check that included it passed it.
 */
export function ftrByProblem(
  checks: QualityCheck[],
  problems: Pick<Problem, 'id' | 'technician_id' | 'problem_type_id'>[],
  groupBy: 'technician_id' | 'problem_type_id',
): FtrRow[] {
  const first = new Map<string, boolean>();
  for (const c of [...checks].sort((a, b) => a.checked_at.localeCompare(b.checked_at))) {
    for (const i of c.items) if (!first.has(i.problem_id)) first.set(i.problem_id, i.passed);
  }
  const rows = new Map<string, FtrRow>();
  for (const p of problems) {
    const passed = first.get(p.id);
    if (passed === undefined) continue;
    const key = p[groupBy] ?? '';
    const row = rows.get(key) ?? { key, checked: 0, right: 0 };
    row.checked += 1;
    if (passed) row.right += 1;
    rows.set(key, row);
  }
  return [...rows.values()].sort((a, b) => a.right / a.checked - b.right / b.checked || b.checked - a.checked);
}
