/**
 * KAN-126: kinds of visit on a service type that uses them (vehicle service).
 * - general: the fixed-price general service package (water wash, general check-up, covered maintenance);
 *   problems found and parts are quoted and charged separately.
 * - problem: problem attending only, with a short safety checklist.
 * - field: service at the customer's place (flow in KAN-127).
 * Mirrors vs_job_cards.visit_kind, vs_checklist_items.visit_kinds and vs_set_visit_kind.
 */
import { fitsUnitKind } from './register.ts';
import type { UnitKind, ChecklistItem, JobCard, JobCardPhase, ServiceType, VehicleServiceAccess, VisitKind } from './types.ts';

export const VISIT_KINDS: VisitKind[] = ['general', 'problem', 'field'];

export const VISIT_KIND_LABEL: Record<VisitKind, string> = {
  general: 'General service',
  problem: 'Problem attending only',
  field: 'Field service',
};

export const VISIT_KIND_HINT: Record<VisitKind, string> = {
  general: 'Fixed-price package: water wash, general check-up, covered maintenance. Problems and parts are quoted separately.',
  problem: 'Only the customer’s problems, with a short safety checklist.',
  field: 'At the customer’s place: the travel fee is added; the vehicle is picked up if it cannot be done there.',
};

/** A general check is for this visit: no visit kinds = every visit. */
export const appliesToVisit = (item: Pick<ChecklistItem, 'visit_kinds'>, kind: VisitKind | null | undefined): boolean =>
  !item.visit_kinds?.length || (kind != null && item.visit_kinds.includes(kind));

/** The label of a card's visit kind, or null when its type has none. */
export const visitKindLabel = (card: Pick<JobCard, 'visit_kind'>): string | null => (card.visit_kind ? VISIT_KIND_LABEL[card.visit_kind] : null);

/** The new job card needs a visit kind (null = OK). Mirrors vs_job_cards_before_insert. */
export const visitKindMissing = (serviceType: Pick<ServiceType, 'uses_visit_kinds'> | null, kind: VisitKind | null | undefined): string | null =>
  serviceType?.uses_visit_kinds && !kind ? 'Choose the visit kind.' : null;

/** The service advisor may change the visit kind while the card is open and in Inspection. */
export const canChangeVisitKind = (
  card: { status: JobCard['status']; phase: JobCardPhase },
  serviceType: Pick<ServiceType, 'uses_visit_kinds'> | null,
  access: Pick<VehicleServiceAccess, 'canManageJobCards'>,
): boolean => Boolean(serviceType?.uses_visit_kinds) && access.canManageJobCards && card.status === 'open' && card.phase === 'inspection';

/** Choices for which visits a general check is for (set-up); value null = every visit. */
export const VISIT_KIND_SETS: Array<{ key: string; value: VisitKind[] | null; label: string }> = [
  { key: 'all', value: null, label: 'Every visit' },
  { key: 'general', value: ['general'], label: 'General service only' },
  { key: 'problem', value: ['problem'], label: 'Problem attending only' },
  { key: 'field', value: ['field'], label: 'Field service only' },
  { key: 'general+problem', value: ['general', 'problem'], label: 'General + Problem attending' },
  { key: 'general+field', value: ['general', 'field'], label: 'General + Field' },
  { key: 'problem+field', value: ['problem', 'field'], label: 'Problem attending + Field' },
];

/** The set-up choice key of an item's visit kinds (order-insensitive). */
export const visitKindSetKey = (kinds: VisitKind[] | null | undefined): string =>
  !kinds?.length || kinds.length === VISIT_KINDS.length ? 'all' : VISIT_KINDS.filter((k) => kinds.includes(k)).join('+');

/** The general checks a job card gets, for its visit kind and its unit's kind (as the database does for a new card). */
export const generalChecksFor = <T extends Pick<ChecklistItem, 'visit_kinds' | 'unit_kind'>>(items: T[], visitKind: VisitKind | null | undefined, unitKind: UnitKind | null | undefined): T[] =>
  items.filter((i) => appliesToVisit(i, visitKind) && fitsUnitKind(i, unitKind));
