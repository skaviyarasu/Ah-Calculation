/** Inspection checklists of a job card (vs_job_card_checks). */
import type { CheckResult, JobCardCheck } from './types.ts';

export const CHECK_RESULT_LABEL: Record<CheckResult, string> = { ok: 'OK', not_ok: 'Not OK', na: 'N/A' };

/** The checks of one problem, or the general checklist (problemId null), in checklist order. */
export const checksFor = (checks: JobCardCheck[], problemId: string | null): JobCardCheck[] =>
  checks.filter((c) => c.problem_id === problemId).sort((a, b) => a.sort_order - b.sort_order || a.label.localeCompare(b.label));

export const unansweredChecks = (checks: JobCardCheck[]): JobCardCheck[] => checks.filter((c) => c.result === null);

export interface CheckProgress {
  total: number;
  answered: number;
  notOk: number;
}

export function checkProgress(checks: JobCardCheck[]): CheckProgress {
  return {
    total: checks.length,
    answered: checks.filter((c) => c.result !== null).length,
    notOk: checks.filter((c) => c.result === 'not_ok').length,
  };
}

/** A Not OK general check that has not been raised as a problem yet: a gap to look at. */
export const canRaiseProblem = (check: JobCardCheck): boolean => check.problem_id === null && check.result === 'not_ok' && check.raised_problem_id === null;
