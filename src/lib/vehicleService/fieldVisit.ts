/**
 * KAN-127: field service visits (part 1): the site, the carry list, the travel fee and the pick-up.
 * Mirrors vs_job_cards (site_address, picked_up_at), vs_job_card_carry_items and vs_pick_up_vehicle.
 */
import type { CarryItem, JobCard, ServiceType, SignatureInput, VisitKind } from './types.ts';
import { englishProblem } from '../speech/script.ts';

/** A field service card (null kind = not a field visit). */
export const isFieldVisit = (card: Pick<JobCard, 'visit_kind'>): boolean => card.visit_kind === 'field';

/** A new or edited field service card needs the site address (null = OK). Mirrors vs_job_cards_before_insert. */
export const siteAddressMissing = (
  serviceType: Pick<ServiceType, 'uses_visit_kinds'> | null,
  kind: VisitKind | null | undefined,
  siteAddress: string | null | undefined,
): string | null => (serviceType?.uses_visit_kinds && kind === 'field' && !siteAddress?.trim() ? 'Enter the site address for the field service.' : null);

/** The field visit is still on: open and the vehicle not picked up. The carry list and pick-up work only then. */
export const fieldVisitOpen = (card: Pick<JobCard, 'visit_kind' | 'status' | 'picked_up_at'>): boolean =>
  isFieldVisit(card) && card.status === 'open' && !card.picked_up_at;

/** Packed and total items of a carry list. */
export const carryProgress = (items: Pick<CarryItem, 'packed_at'>[]): { packed: number; total: number } => ({
  packed: items.filter((i) => i.packed_at).length,
  total: items.length,
});

/** Why a pick-up cannot be recorded yet (null = OK). A signature is optional, but needs the signer's name. */
export const pickUpError = (reason: string, signerName: string, image: string | null): string | null => {
  if (!reason.trim()) return 'Say why the vehicle is picked up (what could not be done on site).';
  if (image && !signerName.trim()) return 'Enter the name of the person who signed.';
  if (!image && signerName.trim()) return 'Ask the customer to sign, or clear the name.';
  // KAN-218: names in English letters (same rule as sales, KAN-153).
  const script = englishProblem(signerName, "the customer's name");
  if (script) return script;
  return null;
};

/** The signature to send with a pick-up, or null when the customer did not sign. */
export const pickUpSignature = (signerName: string, image: string | null): SignatureInput | null =>
  image && signerName.trim() ? { name: signerName.trim(), image } : null;

/** A phone number in the site contact, for a tap-to-call link (null when there is none). */
export const sitePhone = (contact: string | null | undefined): string | null => {
  const m = contact?.match(/\+?\d[\d\s-]{7,}\d/);
  return m ? m[0].replace(/[\s-]/g, '') : null;
};

/** A maps search link for the site address. */
export const mapsLink = (address: string): string => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`;
