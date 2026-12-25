/**
 * KAN-219: a job card shows the work of its past and current phases only.
 *
 * Each tab and problem panel starts at the phase where its work begins and stays visible after it (past work can
 * still be read and corrected under the existing rules). Future work is hidden, so each phase shows only what has
 * to be done now. Anything that already holds records stays visible, for example after an admin moved the card
 * back a phase. Completed and closed cards show everything.
 *
 * Phases follow PHASE_HINT: Planning sets technician and time slot (Schedule panel); Scheduled gets every problem
 * ready (Readiness panel: spares, outsourced work) before In service.
 */
import { PHASES } from './phase.ts';
import type { JobCardBundle, JobCardPhase, Problem } from './types.ts';

export type JobCardTab = 'details' | 'problems' | 'inspection' | 'quotation' | 'stages' | 'quality' | 'time' | 'charges';

/** The phase where each tab's work starts. */
export const TAB_STARTS: Record<JobCardTab, JobCardPhase> = {
  details: 'inspection',
  problems: 'inspection',
  inspection: 'inspection',
  quotation: 'quotation',
  stages: 'planning',
  charges: 'in_service',
  time: 'in_service',
  quality: 'in_service',
};

/** The phase where each problem panel's work starts. */
export const PANEL_STARTS = { schedule: 'planning', readiness: 'scheduled' } as const satisfies Record<string, JobCardPhase>;

/**
 * Where a section starts for a service type. When the type skips that phase, the section starts at the type's
 * last phase before it (so its work can still be done), or at the type's first phase.
 */
export function startFor(phase: JobCardPhase, phases: JobCardPhase[] = PHASES): JobCardPhase {
  if (phases.includes(phase)) return phase;
  const before = phases.filter((p) => PHASES.indexOf(p) < PHASES.indexOf(phase));
  return before[before.length - 1] ?? phases[0] ?? phase;
}

/** Whether the card has reached a section's start phase (completed and closed cards have reached all). */
export function reached(card: Pick<JobCardBundle['card'], 'status' | 'phase'>, phase: JobCardPhase, phases: JobCardPhase[] = PHASES): boolean {
  if (card.status !== 'open') return true;
  return PHASES.indexOf(card.phase) >= PHASES.indexOf(startFor(phase, phases));
}

// Stage logs start in inspection (the inspection stage), so they do not open Stages & time early.
type TabBundle = Pick<JobCardBundle, 'card' | 'quotations' | 'spares' | 'labour' | 'deviations' | 'qualityChecks'>;

/** Records that keep a tab visible even before its phase. */
function hasRecords(tab: JobCardTab, b: TabBundle): boolean {
  switch (tab) {
    case 'quotation':
      return b.quotations.length > 0;
    case 'charges':
      return b.spares.length > 0 || b.labour.length > 0;
    case 'time':
      return b.deviations.length > 0;
    case 'quality':
      return b.qualityChecks.length > 0;
    default:
      return false;
  }
}

/**
 * The tabs to show, in order. phases: the service type's phases (phasesOf).
 * Quality check opens only in In service (when the work is being finished), as before.
 */
export function visibleTabs(b: TabBundle, phases: JobCardPhase[] = PHASES): JobCardTab[] {
  const usesQuotation = phases.includes('quotation');
  const order: JobCardTab[] = ['details', 'problems', 'inspection', 'quotation', 'stages', 'quality', 'time', 'charges'];
  return order.filter((tab) => {
    if (hasRecords(tab, b)) return true;
    if (tab === 'quotation' && !usesQuotation) return false;
    if (tab === 'quality') return b.card.status === 'open' && b.card.phase === 'in_service';
    return reached(b.card, TAB_STARTS[tab], phases);
  });
}

/** Whether a problem's Schedule panel shows: from Planning, or when the problem already has a planned slot. */
export function showSchedule(
  card: Pick<JobCardBundle['card'], 'status' | 'phase'>,
  problem: Pick<Problem, 'planned_start_at'>,
  phases: JobCardPhase[] = PHASES,
): boolean {
  return reached(card, PANEL_STARTS.schedule, phases) || Boolean(problem.planned_start_at);
}

/** Whether a problem's Readiness panel shows: from Scheduled, or when readiness was already recorded. */
export function showReadiness(
  card: Pick<JobCardBundle['card'], 'status' | 'phase'>,
  problem: Pick<Problem, 'spares_state' | 'outsourced'>,
  phases: JobCardPhase[] = PHASES,
): boolean {
  return reached(card, PANEL_STARTS.readiness, phases) || problem.spares_state !== 'not_checked' || problem.outsourced;
}

/**
 * KAN-238: how many things on a job card need someone now (shown on the Now tab): each open andon call, a customer
 * to tell, deviations without a reason (one item), and a flow that is blocked, late or will be late.
 */
export function nowAttention(a: { openAndon: number; contactDue: boolean; unexplained: number; flow: string | null }): number {
  const flowNeedsAction = a.flow === 'action' || a.flow === 'blocked' || a.flow === 'late' || a.flow === 'will_be_late';
  return a.openAndon + (a.contactDue ? 1 : 0) + (a.unexplained > 0 ? 1 : 0) + (flowNeedsAction ? 1 : 0);
}
