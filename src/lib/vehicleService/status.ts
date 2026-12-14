/**
 * Who may change what on a job card, by status. Mirrors the RLS policies and RPCs of
 * the vehicle service policies and RPCs (database/schema) so the screens only offer what the database allows.
 */
import { completeQualityBlocker } from './quality.ts';
import type { JobCardBundle, JobCardPhase, JobCardStatus, VehicleServiceAccess } from './types.ts';

export const STATUS_LABEL: Record<JobCardStatus, string> = {
  open: 'Open',
  completed: 'Completed',
  closed: 'Closed',
};

/** Service entries: details, problems, stage logs. */
export const canEditService = (status: JobCardStatus, access: VehicleServiceAccess): boolean =>
  status === 'open' && access.canManageJobCards;

/**
 * Spares and labour: Accounts after Completed; during the work (open, past quotation) the service
 * advisor or Accounts (KAN-103). Without a phase, only the Completed rule applies.
 */
export const canEditCharges = (status: JobCardStatus, access: VehicleServiceAccess, phase?: JobCardPhase): boolean =>
  (status === 'completed' && access.canRecordCharges) ||
  (status === 'open' && phase !== undefined && phase !== 'inspection' && phase !== 'quotation' && (access.canManageJobCards || access.canRecordCharges));

export const canReopen = (status: JobCardStatus, access: VehicleServiceAccess): boolean =>
  status !== 'open' && access.isAdmin;

/** Why the job card cannot be marked completed yet (null = it can). */
export function completeBlocker(bundle: Pick<JobCardBundle, 'card' | 'problems' | 'stageLogs' | 'qualityChecks'> & Partial<Pick<JobCardBundle, 'checks'>>, access: VehicleServiceAccess): string | null {
  if (!access.canManageJobCards) return 'Only a service advisor can complete a job card.';
  if (bundle.card.status !== 'open') return `The job card is already ${STATUS_LABEL[bundle.card.status].toLowerCase()}.`;
  if (bundle.problems.length === 0) return 'Add at least one problem first.';
  if (bundle.stageLogs.some((l) => !l.ended_at)) return 'Stop the running stage first.';
  // KAN-101: a passed final quality check, covering every approved problem, no work after it.
  return completeQualityBlocker(bundle);
}

/** Why the job card cannot be closed yet (null = it can). */
export function closeBlocker(bundle: Pick<JobCardBundle, 'card'> & Partial<Pick<JobCardBundle, 'deviations'>>, access: VehicleServiceAccess): string | null {
  if (!access.canRecordCharges) return 'Only Accounts can close a job card.';
  if (bundle.card.status !== 'completed') return 'The job card must be completed by the service advisor first.';
  const unexplained = (bundle.deviations ?? []).filter((d) => d.reason_id === null).length;
  if (unexplained > 0) return `Give a reason for every deviation first (${unexplained} without a reason).`;
  // KAN-113: closed only after delivery (an administrator may close without one, with a reason).
  if (!bundle.card.delivered_at) return 'Record the delivery before closing the job card.';
  return null;
}

/** KAN-113: an administrator may close a completed, undelivered job card with a reason (never collected, scrapped). */
export function canCloseWithoutDelivery(bundle: Pick<JobCardBundle, 'card'> & Partial<Pick<JobCardBundle, 'deviations'>>, access: VehicleServiceAccess): boolean {
  if (!access.isAdmin || bundle.card.status !== 'completed' || bundle.card.delivered_at) return false;
  return !(bundle.deviations ?? []).some((d) => d.reason_id === null);
}

/** The delivery is recorded or corrected while the job card is completed; it is fixed once closed. */
export const canRecordDelivery = (status: JobCardStatus, access: Pick<VehicleServiceAccess, 'canManageJobCards'>): boolean =>
  access.canManageJobCards && status === 'completed';

/** Deviations can be explained by the service advisor or Accounts until the job card is closed. */
export const canExplainDeviations = (status: JobCardStatus, access: VehicleServiceAccess): boolean =>
  status !== 'closed' && (access.canManageJobCards || access.canRecordCharges);
