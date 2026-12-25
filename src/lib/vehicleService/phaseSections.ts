/**
 * KAN-240: the job card has one workflow. Its phases are the tabs: each phase tab holds only that phase's work, past
 * phases stay open (changes follow the existing rules), future phases are shown but cannot be opened yet.
 * Beside the phases: Now (alerts), Quality & delivery and Charges (from In service), and Info (customer, vehicle,
 * history, time and deviations). Replaces the KAN-219 tabs (Details, Problems, Inspection, ...).
 */
import { PHASES } from './phase.ts';
import type { JobCardBundle, JobCardPhase } from './types.ts';

export type JobCardView = 'now' | JobCardPhase | 'quality' | 'charges' | 'info';

/** A part of the job card's work and the phase where it is done. */
export type WorkSection = 'inspect' | 'quote' | 'schedule' | 'readiness' | 'work';
export const SECTION_STARTS: Record<WorkSection, JobCardPhase> = {
  inspect: 'inspection',
  quote: 'quotation',
  schedule: 'planning',
  readiness: 'scheduled',
  work: 'in_service',
};

/**
 * Where a section starts for a service type. When the type skips that phase, the section starts at the type's
 * last phase before it (so its work can still be done), or at the type's first phase.
 */
export function startFor(phase: JobCardPhase, phases: JobCardPhase[] = PHASES): JobCardPhase {
  if (phases.includes(phase)) return phase;
  const before = phases.filter((p) => PHASES.indexOf(p) < PHASES.indexOf(phase));
  return before[before.length - 1] ?? phases[0] ?? phase;
}

/** Whether the card has reached a phase (completed and closed cards have reached all). */
export function reached(card: Pick<JobCardBundle['card'], 'status' | 'phase'>, phase: JobCardPhase, phases: JobCardPhase[] = PHASES): boolean {
  if (card.status !== 'open') return true;
  return PHASES.indexOf(card.phase) >= PHASES.indexOf(startFor(phase, phases));
}

/** The sections a phase tab holds, in the order shown (a skipped phase's sections move to the phase before it). */
export function sectionsOf(tab: JobCardPhase, phases: JobCardPhase[] = PHASES, b?: Pick<JobCardBundle, 'quotations'>): WorkSection[] {
  return (Object.keys(SECTION_STARTS) as WorkSection[]).filter((s) => {
    // A type without a quotation phase has no quotation, unless one was already made.
    if (s === 'quote' && !phases.includes('quotation') && !(b && b.quotations.length > 0)) return false;
    return startFor(SECTION_STARTS[s], phases) === tab;
  });
}

export type ViewState = 'done' | 'current' | 'future' | 'open';

type ViewBundle = Pick<JobCardBundle, 'card' | 'spares' | 'labour' | 'qualityChecks'>;

/** The tabs in order with their state: phases done / current / future; the others are open or future. */
export function jobCardViews(b: ViewBundle, phases: JobCardPhase[] = PHASES): { id: JobCardView; state: ViewState }[] {
  const open = b.card.status === 'open';
  const at = phases.indexOf(b.card.phase);
  const inService = reached(b.card, 'in_service', phases);
  return [
    { id: 'now', state: 'open' },
    ...phases.map((p, i): { id: JobCardView; state: ViewState } => ({ id: p, state: !open || i < at ? 'done' : i === at ? 'current' : 'future' })),
    { id: 'quality', state: inService || b.qualityChecks.length > 0 ? 'open' : 'future' },
    { id: 'charges', state: inService || b.spares.length > 0 || b.labour.length > 0 ? 'open' : 'future' },
    { id: 'info', state: 'open' },
  ];
}

/**
 * The tab a job card opens on: Now when an andon call is open; the current phase while open; once completed,
 * Quality & delivery for whoever hands it over (not yet delivered), else Charges.
 */
export function defaultView(b: ViewBundle, o: { openAndon: number; canDeliver: boolean }): JobCardView {
  if (o.openAndon > 0) return 'now';
  if (b.card.status === 'open') return b.card.phase;
  if (b.card.status === 'completed' && o.canDeliver && !b.card.delivered_at) return 'quality';
  return 'charges';
}

/**
 * KAN-238: how many things on a job card need someone now (shown on the Now tab): each open andon call, a customer
 * to tell, deviations without a reason (one item), and a flow that is blocked, late or will be late.
 */
export function nowAttention(a: { openAndon: number; contactDue: boolean; unexplained: number; flow: string | null }): number {
  const flowNeedsAction = a.flow === 'action' || a.flow === 'blocked' || a.flow === 'late' || a.flow === 'will_be_late';
  return a.openAndon + (a.contactDue ? 1 : 0) + (a.unexplained > 0 ? 1 : 0) + (flowNeedsAction ? 1 : 0);
}
