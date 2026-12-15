/**
 * KAN-141: sales leads. A salesperson keeps their own leads (name, phone, location; database tables
 * sp_leads and sp_lead_packs, private to the owner, the admin sees all), picks the battery models each
 * lead wants and makes a price list with the lead's name: price of one pack before GST, GST and with GST,
 * from the price per Wh (KAN-140).
 */
import type { Chemistry, Pack, Rate } from '../priceCalculator/index.ts';
import { gstOn, packLabel, packPrice, packWh, sortPacks } from '../priceCalculator/index.ts';

export interface Lead {
  id: string;
  owner_id: string;
  name: string;
  phone: string;
  location: string | null;
  created_at: string;
  updated_at: string;
  /** Set when the admin gave the lead to its owner (KAN-141). */
  assigned_by?: string | null;
  assigned_at?: string | null;
  /** Ids of the packs the lead wants. */
  pack_ids: string[];
}

export interface LeadInput {
  name: string;
  phone: string;
  location: string;
}

/**
 * Phone as stored: digits with an optional leading +, 7 to 15 digits (database check sp_leads_phone_check).
 * Spaces, dashes, dots and brackets are dropped; "0091" becomes "+91". Null when it is not a phone number.
 */
export function normalizePhone(text: string): string | null {
  let t = String(text ?? '').trim().replace(/[\s\-.()/]/g, '');
  if (t.startsWith('00')) t = '+' + t.slice(2);
  return /^\+?\d{7,15}$/.test(t) ? t : null;
}

/** What is wrong with a lead the salesperson typed, or null when it can be saved. */
export function leadProblem(input: LeadInput): string | null {
  const name = input.name.trim();
  if (!name) return 'Type the name.';
  if (name.length > 120) return 'The name is longer than 120 letters.';
  if (!normalizePhone(input.phone)) return 'Type a phone number of 7 to 15 digits, for example 9876543210 or +91 98765 43210.';
  if (input.location.trim().length > 200) return 'The location is longer than 200 letters.';
  return null;
}

/** A lead ready to save: trimmed, phone normalized, empty location as null. Call after leadProblem. */
export const cleanLead = (input: LeadInput) => ({
  name: input.name.trim(),
  phone: normalizePhone(input.phone) as string,
  location: input.location.trim() || null,
});

// ---- Upload (Excel or CSV) ----

export interface UploadRow {
  /** Row number in the file (1 = header row). */
  row: number;
  name: string;
  phone: string;
  location: string | null;
}

export interface UploadProblem {
  row: number;
  text: string;
}

export interface UploadPlan {
  /** Leads to add. */
  add: UploadRow[];
  /** Phones already in the salesperson's own leads (or twice in the file): not added. */
  already: UploadRow[];
  problems: UploadProblem[];
  /** The header was not found: no name or phone column. */
  missingColumns: string[];
}

const NAME_HEADERS = ['name', 'lead name', 'customer name', 'customer', 'dealer', 'dealer name', 'full name', 'contact name'];
const PHONE_HEADERS = ['phone', 'phone number', 'mobile', 'mobile number', 'mobile no', 'phone no', 'contact', 'contact number', 'number', 'whatsapp'];
const LOCATION_HEADERS = ['location', 'place', 'city', 'town', 'area', 'district', 'address'];

const headerKey = (h: unknown) => String(h ?? '').trim().toLowerCase().replace(/[._:]/g, ' ').replace(/\s+/g, ' ');

/**
 * Reads the rows of an uploaded sheet (first row = headers such as Name, Phone, Location; also Mobile, City…)
 * against the phones already in the salesperson's own leads.
 */
export function planUpload(rows: unknown[][], existingPhones: Iterable<string>): UploadPlan {
  const plan: UploadPlan = { add: [], already: [], problems: [], missingColumns: [] };
  const headerAt = rows.findIndex((r) => Array.isArray(r) && r.some((c) => String(c ?? '').trim() !== ''));
  if (headerAt < 0) {
    plan.missingColumns = ['Name', 'Phone'];
    return plan;
  }
  const header = rows[headerAt].map(headerKey);
  const col = (names: string[]) => header.findIndex((h) => names.includes(h));
  const nameCol = col(NAME_HEADERS);
  const phoneCol = col(PHONE_HEADERS);
  const locationCol = col(LOCATION_HEADERS);
  if (nameCol < 0) plan.missingColumns.push('Name');
  if (phoneCol < 0) plan.missingColumns.push('Phone');
  if (plan.missingColumns.length) return plan;

  const seen = new Set(existingPhones);
  for (let i = headerAt + 1; i < rows.length; i++) {
    const r = rows[i] ?? [];
    const cell = (c: number) => (c < 0 ? '' : String(r[c] ?? '').trim());
    const name = cell(nameCol);
    const rawPhone = cell(phoneCol);
    const location = cell(locationCol);
    if (!name && !rawPhone && !location) continue; // empty row
    const row = i + 1;
    const problem = leadProblem({ name, phone: rawPhone, location });
    if (problem) {
      plan.problems.push({ row, text: `${name || 'No name'}${rawPhone ? ` (${rawPhone})` : ''}: ${problem}` });
      continue;
    }
    const lead = { row, ...cleanLead({ name, phone: rawPhone, location }) };
    if (seen.has(lead.phone)) plan.already.push(lead);
    else {
      seen.add(lead.phone);
      plan.add.push(lead);
    }
  }
  return plan;
}

// ---- Price list ----

export interface PriceListLine {
  pack: Pack;
  wh: number;
  ratePerWh: number;
  price: number;
  gstPct: number;
  gst: number;
  withGst: number;
}

export interface PriceList {
  lines: PriceListLine[];
  /** Chosen packs not priced: the chemistry has no price yet, or the pack is hidden by the admin. */
  left: { pack: Pack; why: string }[];
}

/** Price of one of each chosen pack, LFP before NMC, by voltage and capacity. */
export function priceList(packIds: string[], packs: Pack[], rates: Map<Chemistry, Rate>): PriceList {
  const chosen = new Set(packIds);
  const out: PriceList = { lines: [], left: [] };
  for (const pack of sortPacks(packs.filter((p) => chosen.has(p.id)))) {
    const rate = rates.get(pack.chemistry);
    if (!pack.active) out.left.push({ pack, why: 'no longer offered' });
    else if (!rate) out.left.push({ pack, why: `no ${pack.chemistry} price yet` });
    else {
      const price = packPrice(pack, rate.rate_per_wh);
      const gstPct = Number(rate.gst_pct);
      const gst = gstOn(price, gstPct);
      out.lines.push({ pack, wh: packWh(pack), ratePerWh: Number(rate.rate_per_wh), price, gstPct, gst, withGst: Math.round((price + gst) * 100) / 100 });
    }
  }
  return out;
}

/** "Price list - Sri Balaji EV - 15 Dec 2026.pdf" (characters a file name cannot hold are dropped). */
export function priceListFileName(leadName: string, date: Date): string {
  const safe = leadName.replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60) || 'Lead';
  return `Price list - ${safe} - ${dateText(date)}.pdf`;
}

/** "15 Dec 2026". */
export const dateText = (d: Date): string => d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }).replace(/\./g, '');

/** Rupees for the PDF: "Rs. 17,136.00" (the PDF's built-in font has no ₹ sign). */
export const rs = (n: number): string => `Rs. ${Number(n).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/**
 * Admin assigning leads to a salesperson: leads already theirs, and leads whose phone the salesperson
 * already has (one lead per phone per salesperson), are left out.
 */
export function assignPlan(ids: string[], ownerId: string, leads: Pick<Lead, 'id' | 'owner_id' | 'phone' | 'name'>[]) {
  const theirPhones = new Set(leads.filter((l) => l.owner_id === ownerId).map((l) => l.phone));
  const move: string[] = [];
  const clash: string[] = [];
  let already = 0;
  for (const id of ids) {
    const l = leads.find((x) => x.id === id);
    if (!l) continue;
    if (l.owner_id === ownerId) already++;
    else if (theirPhones.has(l.phone)) clash.push(l.name);
    else {
      move.push(id);
      theirPhones.add(l.phone);
    }
  }
  return { move, clash, already };
}

/** Search leads by name, phone or location. */
export function matchesLead(lead: Pick<Lead, 'name' | 'phone' | 'location'>, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const digits = q.replace(/\D/g, '');
  return (
    lead.name.toLowerCase().includes(q) ||
    (lead.location ?? '').toLowerCase().includes(q) ||
    (digits.length >= 3 && lead.phone.replace(/\D/g, '').includes(digits))
  );
}

export { packLabel };
