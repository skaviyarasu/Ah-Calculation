/** Inspection checklists of a job card (vs_job_card_checks). */
import type { CheckResult, JobCardCheck } from './types.ts';

export const CHECK_RESULT_LABEL: Record<CheckResult, string> = {
  ok: 'OK',
  not_ok: 'Not OK',
  na: 'N/A',
  action_pending: 'Action started',
  action_done: 'Action done',
};

/**
 * KAN-125: a check with an action (e.g. "Battery charge level" -> "Charge the battery") is answered
 * OK (nothing to do), Action started (it takes time), Action done, Couldn't do it (Not OK) or N/A.
 * A plain check keeps OK / Not OK / N/A.
 */
export const hasAction = (check: Pick<JobCardCheck, 'action_label'>): boolean => Boolean(check.action_label?.trim());

export const resultsFor = (check: Pick<JobCardCheck, 'action_label'>): CheckResult[] =>
  hasAction(check) ? ['ok', 'action_pending', 'action_done', 'not_ok', 'na'] : ['ok', 'not_ok', 'na'];

/** The answer's label on this check: Not OK reads "Couldn't do it" on a check with an action. */
export const resultLabel = (check: Pick<JobCardCheck, 'action_label'>, result: CheckResult): string =>
  result === 'not_ok' && hasAction(check) ? "Couldn't do it" : CHECK_RESULT_LABEL[result];

/** What the note asks for, given the answer. */
export const notePrompt = (check: Pick<JobCardCheck, 'action_label'>, result: CheckResult | null): string =>
  result === 'not_ok' ? (hasAction(check) ? 'Type why it could not be done' : 'Type what is wrong') : 'Type a note (if any)';

/** Check actions still running (e.g. the battery is charging): they hold the quality check and Completed. */
export const pendingActions = (checks: Pick<JobCardCheck, 'result'>[]): number => checks.filter((c) => c.result === 'action_pending').length;

/** Why running check actions hold the job card (null = none running). Mirrors vs_record_quality_check / vs_complete_job_card. */
export function pendingActionBlocker(checks: Pick<JobCardCheck, 'result' | 'action_label'>[] | undefined): string | null {
  const running = (checks ?? []).filter((c) => c.result === 'action_pending');
  if (running.length === 0) return null;
  const what = running.map((c) => c.action_label ?? 'an action').join(', ');
  return `Finish the check action${running.length === 1 ? '' : 's'} first: ${what} still in progress (Inspection tab).`;
}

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

/** Inspection tab label: "no checks" says the tab is empty because nothing is set up or loaded (KAN-104). */
export const inspectionTabLabel = (p: CheckProgress): string => (p.total === 0 ? 'Inspection (no checks)' : `Inspection (${p.answered}/${p.total})`);

/**
 * Asked before the job card leaves Inspection (KAN-104): warn, don't block, when checks are not
 * answered or none were done. Null = nothing to warn about.
 */
export function leaveInspectionWarning(p: CheckProgress): string | null {
  if (p.total === 0) return 'No inspection checks were done on this job card (no checklist is set up or loaded).';
  const open = p.total - p.answered;
  if (open > 0) return `${open} of ${p.total} inspection check${p.total === 1 ? ' is' : 's are'} not answered yet.`;
  return null;
}
