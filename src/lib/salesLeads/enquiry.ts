/**
 * KAN-258: what a sales lead asks for. Batteries, petrol to electric conversions (XL, scooter, bike), new
 * vehicles and vehicle service; one or more per lead (database sp_leads.enquiry_for, default battery).
 * No prices or targets for the non-battery kinds: the full CRM per product family is built in Genie.
 */
export type Enquiry = 'battery' | 'conversion_xl' | 'conversion_scooter' | 'conversion_bike' | 'new_vehicle' | 'vehicle_service';

export const ENQUIRIES: { id: Enquiry; label: string }[] = [
  { id: 'battery', label: 'Battery' },
  { id: 'conversion_xl', label: 'Conversion – XL' },
  { id: 'conversion_scooter', label: 'Conversion – Scooter' },
  { id: 'conversion_bike', label: 'Conversion – Bike' },
  { id: 'new_vehicle', label: 'New vehicle' },
  { id: 'vehicle_service', label: 'Vehicle service' },
];

export const ENQUIRY_NOTE_MAX = 500;

export const enquiryLabel = (id: string): string => ENQUIRIES.find((e) => e.id === id)?.label ?? id;

/** What a saved lead asks for; older rows without the field are battery leads. */
export const enquiriesOf = (lead: { enquiry_for?: string[] | null }): Enquiry[] =>
  lead.enquiry_for && lead.enquiry_for.length ? (lead.enquiry_for.filter((e) => ENQUIRIES.some((x) => x.id === e)) as Enquiry[]) : ['battery'];

/** Kinds in the fixed order, without repeats. */
export const sortEnquiries = (list: readonly string[]): Enquiry[] => ENQUIRIES.filter((e) => list.includes(e.id)).map((e) => e.id);

/** Tick or untick one kind. */
export const toggleEnquiry = (list: readonly Enquiry[], id: Enquiry): Enquiry[] => sortEnquiries(list.includes(id) ? list.filter((e) => e !== id) : [...list, id]);

/** "Battery, Conversion – XL". */
export const enquiryText = (list: readonly string[]): string => sortEnquiries(list).map(enquiryLabel).join(', ');

/** How many leads ask for each kind (a lead asking for two kinds counts in both), in the fixed order. */
export function countByEnquiry(leads: { enquiry_for?: string[] | null }[]): { id: Enquiry; label: string; count: number }[] {
  return ENQUIRIES.map((e) => ({ ...e, count: leads.filter((l) => enquiriesOf(l).includes(e.id)).length }));
}

/**
 * Reads an "Enquiry for" cell of an uploaded sheet: kinds by keyword, several separated by , / ; or "and"
 * ("Battery, Service", "XL conversion", "New vehicle"). Empty = battery. Undefined when a part is not understood.
 */
export function parseEnquiries(text: string): Enquiry[] | undefined {
  const parts = String(text ?? '')
    .toLowerCase()
    .split(/[,;/+&]|\band\b/)
    .map((p) => p.trim())
    .filter(Boolean);
  if (!parts.length) return ['battery'];
  const out: Enquiry[] = [];
  for (const p of parts) {
    const id: Enquiry | null = /\bxl\b/.test(p)
      ? 'conversion_xl'
      : /scooter/.test(p)
        ? 'conversion_scooter'
        : /bike/.test(p)
          ? 'conversion_bike'
          : /service/.test(p)
            ? 'vehicle_service'
            : /vehicle/.test(p)
              ? 'new_vehicle'
              : /batter/.test(p)
                ? 'battery'
                : null;
    if (!id) return undefined;
    out.push(id);
  }
  return sortEnquiries(out);
}
