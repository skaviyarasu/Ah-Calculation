/**
 * Phases of an open job card (vs_job_cards.phase). They change only through vs_set_job_card_phase,
 * whose checks are mirrored here so the screens explain what is missing before the call.
 */
import type { JobCardBundle, JobCardPhase, VehicleServiceAccess } from './types.ts';
import { unansweredChecks } from './inspection.ts';

export const PHASES: JobCardPhase[] = ['inspection', 'quotation', 'planning', 'scheduled', 'in_service'];

export const PHASE_LABEL: Record<JobCardPhase, string> = {
  inspection: 'Inspection',
  quotation: 'Quotation',
  planning: 'Planning',
  scheduled: 'Scheduled',
  in_service: 'In service',
};

/** What each phase is for, shown under the phase bar. */
export const PHASE_HINT: Record<JobCardPhase, string> = {
  inspection: 'Pick a problem type for each problem and answer its checklist and the general checklist.',
  quotation: 'Estimate spares and labour per problem and give the customer a quotation.',
  planning: 'Plan the approved problems: risks, hours, technician and time slot.',
  scheduled: 'The work is scheduled; start the first stage when work begins.',
  in_service: 'Work is in progress; log stages until the job card can be completed.',
};

export const nextPhase = (phase: JobCardPhase): JobCardPhase | null => PHASES[PHASES.indexOf(phase) + 1] ?? null;
export const previousPhase = (phase: JobCardPhase): JobCardPhase | null => PHASES[PHASES.indexOf(phase) - 1] ?? null;

/** Why the job card cannot move to the next phase (null = it can). */
export function phaseBlocker(bundle: Pick<JobCardBundle, 'card' | 'problems' | 'checks'>, access: VehicleServiceAccess): string | null {
  const { card } = bundle;
  if (!access.canManageJobCards) return 'Only a service advisor can move a job card to the next phase.';
  if (card.status !== 'open') return 'The phase can only change while the job card is open.';
  const next = nextPhase(card.phase);
  if (!next) return 'This is the last phase; mark the job card completed when the work is done.';
  if (next === 'quotation') {
    if (bundle.problems.length === 0) return 'Add at least one problem first.';
    const open = unansweredChecks(bundle.checks).length;
    if (open > 0) return `Answer every check first (${open} not answered).`;
  }
  return null;
}

/** Admins can move an open job card back one phase. */
export const canMovePhaseBack = (bundle: Pick<JobCardBundle, 'card'>, access: VehicleServiceAccess): boolean =>
  access.isAdmin && bundle.card.status === 'open' && previousPhase(bundle.card.phase) !== null;
