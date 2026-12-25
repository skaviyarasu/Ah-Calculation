/**
 * Phases of an open job card (vs_job_cards.phase), limited to the phases its service type uses.
 * They change only through vs_set_job_card_phase,
 * whose checks are mirrored here so the screens explain what is missing before the call.
 */
import { startBlocker } from './readiness.ts';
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
  quotation: 'Check each problem’s parts, quote spares and labour, record what the customer approves and agree a firm delivery promise.',
  planning: 'Plan each approved problem: 1 hours, 2 order the parts, 3 technician and time slot.',
  scheduled: 'Wait for what is missing (spares arrived, work back from the vendor), then start the first stage.',
  in_service: 'Work is in progress; log stages until the job card can be completed.',
};

/** The phases a service type uses, in process order (vs_service_types.phases; default all). */
export const phasesOf = (type: { phases: JobCardPhase[] } | null | undefined): JobCardPhase[] =>
  type && type.phases.length ? PHASES.filter((p) => type.phases.includes(p)) : PHASES;

export const nextPhase = (phase: JobCardPhase, phases: JobCardPhase[] = PHASES): JobCardPhase | null => {
  const i = phases.indexOf(phase);
  return i < 0 ? null : (phases[i + 1] ?? null);
};
export const previousPhase = (phase: JobCardPhase, phases: JobCardPhase[] = PHASES): JobCardPhase | null => {
  const i = phases.indexOf(phase);
  return i < 0 ? null : (phases[i - 1] ?? null);
};

/** KAN-113: problems without a problem type (the type gives estimate, checklist, comeback matching, skills). */
export const untypedProblems = (problems: Array<{ problem_type_id: string | null }>): number =>
  problems.filter((p) => !p.problem_type_id).length;

/** Why the job card cannot move to the next phase of its service type (null = it can). */
export function phaseBlocker(
  bundle: Pick<JobCardBundle, 'card' | 'problems' | 'checks'>,
  access: VehicleServiceAccess,
  phases: JobCardPhase[] = PHASES,
): string | null {
  const { card } = bundle;
  if (!access.canManageJobCards) return 'Only a service advisor can move a job card to the next phase.';
  if (card.status !== 'open') return 'The phase can only change while the job card is open.';
  const next = nextPhase(card.phase, phases);
  if (!next) return 'This is the last phase; mark the job card completed when the work is done.';
  if (card.phase === 'inspection') {
    if (bundle.problems.length === 0) return 'Add at least one problem first.';
    const untyped = untypedProblems(bundle.problems);
    if (untyped > 0) return `Give every problem a problem type first (${untyped} without a type).`;
    const open = unansweredChecks(bundle.checks).length;
    if (open > 0) return `Answer every check first (${open} not answered).`;
  }
  // KAN-91: the quotation phase ends only by confirming the customer's approval with a firm promise.
  if (card.phase === 'quotation') return 'Confirm the customer’s approval and the firm promise on the Quotation tab.';
  // KAN-241: Planning ends when every approved problem has a slot (the last slot moves the card itself).
  if (card.phase === 'planning' && next === 'scheduled') {
    const unplanned = bundle.problems.filter((p) => p.approval === 'approved' && p.status === 'open' && !p.planned_start_at).length;
    if (unplanned > 0) return `Plan every approved problem first (${unplanned} without a technician and slot).`;
  }
  // KAN-92: ready to start — every approved problem has its spares and outsourced work in hand.
  if (next === 'in_service') return startBlocker(bundle.problems);
  return null;
}

/** Admins can move an open job card back one phase (within its service type's phases). */
export const canMovePhaseBack = (bundle: Pick<JobCardBundle, 'card'>, access: VehicleServiceAccess, phases: JobCardPhase[] = PHASES): boolean =>
  access.isAdmin && bundle.card.status === 'open' && previousPhase(bundle.card.phase, phases) !== null;
