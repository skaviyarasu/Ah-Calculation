/**
 * KAN-141: sales leads. A salesperson keeps their own leads (name, phone, location; database tables
 * sp_leads and sp_lead_packs, private to the owner, the admin sees all), picks the battery models each
 * lead wants and makes a price list with the lead's name: price of one pack before GST, GST and with GST,
 * from the price per Wh (KAN-140).
 */
import { englishProblem } from '../speech/script.ts';
import type { Chemistry, Pack, Rate } from '../priceCalculator/index.ts';
import { gstOn, packLabel, packPrice, packWh, sortPacks } from '../priceCalculator/index.ts';
import type { LeadNeed, LeadType, Stage } from './needs.ts';

export interface Lead {
  id: string;
  owner_id: string;
  name: string;
  phone: string;
  location: string;
  /** KAN-142: optional company, optional map location. */
  company?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  map_link?: string | null;
  created_at: string;
  updated_at: string;
  /** Set when the admin gave the lead to its owner (KAN-141). */
  assigned_by?: string | null;
  assigned_at?: string | null;
  /** Ids of the packs the lead wants. */
  pack_ids: string[];
  /** KAN-144: end customer or dealer (dealer quantities are per month). Default end customer. */
  lead_type?: LeadType;
  /** KAN-144: stage, default lead; lost needs a reason. */
  stage?: Stage;
  lost_reason?: string | null;
  /** KAN-144: first day of the month the order is expected. */
  expected_close?: string | null;
  stage_changed_at?: string;
  /** KAN-144: what the customer asks for, as V / Ah / quantity. */
  needs?: LeadNeed[];
  /** KAN-228: 'expo' when Marketing handed the lead over, with Marketing's note. */
  source?: string | null;
  source_note?: string | null;
}

export interface LeadInput {
  name: string;
  phone: string;
  location: string;
  /** Optional (KAN-142). */
  company?: string;
  /** Optional map location as typed: "9.9252, 78.1198" or a map link (KAN-142). */
  map?: string;
}

export interface MapPoint {
  latitude: number | null;
  longitude: number | null;
  map_link: string | null;
}

const NO_MAP: MapPoint = { latitude: null, longitude: null, map_link: null };
const round6 = (n: number) => Math.round(n * 1e6) / 1e6;
const point = (lat: number, lng: number) => (Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? { latitude: round6(lat), longitude: round6(lng) } : null);

/**
 * Reads an optional map location: empty = none; "9.9252, 78.1198" = coordinates; a web link (Google Maps
 * or any other) is kept, with its coordinates when the link carries them (@lat,lng, q=lat,lng, ll=…).
 * Undefined when the text is neither.
 */
export function parseMap(text: string | undefined): MapPoint | undefined {
  const t = String(text ?? '').trim();
  if (!t) return NO_MAP;
  const pair = /^(-?\d{1,3}(?:\.\d+)?)\s*,\s*(-?\d{1,3}(?:\.\d+)?)$/.exec(t);
  if (pair) {
    const p = point(Number(pair[1]), Number(pair[2]));
    return p ? { ...p, map_link: null } : undefined;
  }
  if (!/^https?:\/\/\S+$/i.test(t) || t.length > 500) return undefined;
  let readable = t;
  try {
    readable = decodeURIComponent(t.replace(/\+/g, ' '));
  } catch {
    /* a link with a stray % sign: read it as it is */
  }
  const inLink = /[@=](-?\d{1,3}\.\d+),\s*(-?\d{1,3}\.\d+)/.exec(readable);
  const p = inLink ? point(Number(inLink[1]), Number(inLink[2])) : null;
  return { latitude: p?.latitude ?? null, longitude: p?.longitude ?? null, map_link: t };
}

/** Text for the map box of a saved lead. */
export const mapText = (lead: Pick<Lead, 'latitude' | 'longitude' | 'map_link'>): string =>
  lead.map_link ?? (lead.latitude != null && lead.longitude != null ? `${Number(lead.latitude)}, ${Number(lead.longitude)}` : '');

/** Where "Open map" goes: the saved link, else Google Maps at the coordinates; null when no map location. */
export function mapUrl(lead: Pick<Lead, 'latitude' | 'longitude' | 'map_link'>): string | null {
  if (lead.map_link) return lead.map_link;
  if (lead.latitude != null && lead.longitude != null) return `https://www.google.com/maps/search/?api=1&query=${Number(lead.latitude)},${Number(lead.longitude)}`;
  return null;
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
  const english = englishProblem(name, 'the name') ?? englishProblem(input.company, 'the company') ?? englishProblem(input.location, 'the location');
  if (english) return english;
  if (!normalizePhone(input.phone)) return 'Type a phone number of 7 to 15 digits, for example 9876543210 or +91 98765 43210.';
  if (!input.location.trim()) return 'Type the location (town or area).';
  if (input.location.trim().length > 200) return 'The location is longer than 200 letters.';
  if ((input.company ?? '').trim().length > 120) return 'The company name is longer than 120 letters.';
  if (parseMap(input.map) === undefined) return 'Map location: paste a map link (https://…) or type latitude, longitude such as 9.9252, 78.1198, or leave it empty.';
  return null;
}

/** A lead ready to save: trimmed, phone normalized, empty company as null, map read. Call after leadProblem. */
export const cleanLead = (input: LeadInput) => ({
  name: input.name.trim(),
  phone: normalizePhone(input.phone) as string,
  location: input.location.trim(),
  company: (input.company ?? '').trim() || null,
  ...(parseMap(input.map) ?? NO_MAP),
});

export type LeadRow = ReturnType<typeof cleanLead>;

// ---- Upload (Excel or CSV) ----

export interface UploadRow {
  /** Row number in the file (1 = header row). */
  row: number;
  name: string;
  phone: string;
  location: string;
  company: string | null;
  latitude: number | null;
  longitude: number | null;
  map_link: string | null;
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
const COMPANY_HEADERS = ['company', 'company name', 'firm', 'firm name', 'business', 'business name', 'shop', 'shop name', 'organisation', 'organization'];
const MAP_HEADERS = ['map', 'map link', 'map location', 'google map', 'google maps', 'gps', 'coordinates', 'location link'];

const headerKey = (h: unknown) => String(h ?? '').trim().toLowerCase().replace(/[._:]/g, ' ').replace(/\s+/g, ' ');

/**
 * Reads the rows of an uploaded sheet (first row = headers such as Name, Phone, Location; also Mobile, City…)
 * against the phones already in the salesperson's own leads.
 */
export function planUpload(rows: unknown[][], existingPhones: Iterable<string>): UploadPlan {
  const plan: UploadPlan = { add: [], already: [], problems: [], missingColumns: [] };
  const headerAt = rows.findIndex((r) => Array.isArray(r) && r.some((c) => String(c ?? '').trim() !== ''));
  if (headerAt < 0) {
    plan.missingColumns = ['Name', 'Phone', 'Location'];
    return plan;
  }
  const header = rows[headerAt].map(headerKey);
  const col = (names: string[]) => header.findIndex((h) => names.includes(h));
  const nameCol = col(NAME_HEADERS);
  const phoneCol = col(PHONE_HEADERS);
  const locationCol = col(LOCATION_HEADERS);
  const companyCol = col(COMPANY_HEADERS);
  const mapCol = col(MAP_HEADERS);
  if (nameCol < 0) plan.missingColumns.push('Name');
  if (phoneCol < 0) plan.missingColumns.push('Phone');
  if (locationCol < 0) plan.missingColumns.push('Location');
  if (plan.missingColumns.length) return plan;

  const seen = new Set(existingPhones);
  for (let i = headerAt + 1; i < rows.length; i++) {
    const r = rows[i] ?? [];
    const cell = (c: number) => (c < 0 ? '' : String(r[c] ?? '').trim());
    const name = cell(nameCol);
    const rawPhone = cell(phoneCol);
    const location = cell(locationCol);
    const company = cell(companyCol);
    const map = cell(mapCol);
    if (!name && !rawPhone && !location && !company) continue; // empty row
    const row = i + 1;
    const input = { name, phone: rawPhone, location, company, map };
    const problem = leadProblem(input);
    if (problem) {
      plan.problems.push({ row, text: `${name || 'No name'}${rawPhone ? ` (${rawPhone})` : ''}: ${problem}` });
      continue;
    }
    const lead = { row, ...cleanLead(input) };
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

/** Search leads by name, company, phone or location. */
export function matchesLead(lead: Pick<Lead, 'name' | 'phone' | 'location' | 'company'>, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const digits = q.replace(/\D/g, '');
  return (
    lead.name.toLowerCase().includes(q) ||
    (lead.company ?? '').toLowerCase().includes(q) ||
    (lead.location ?? '').toLowerCase().includes(q) ||
    (digits.length >= 3 && lead.phone.replace(/\D/g, '').includes(digits))
  );
}

export { packLabel };

// ---- Price lists sent (KAN-143) ----

/** A price list is valid for this many days from its date. */
export const PRICE_LIST_VALID_DAYS = 7;

/** One battery line as it was sent (kept in sp_price_lists.lines). */
export interface SentLine {
  label: string;
  chemistry: Chemistry;
  voltage_v: number;
  capacity_ah: number;
  wh: number;
  rate_per_wh: number;
  price: number;
  gst_pct: number;
  gst: number;
  with_gst: number;
}

export type SentHow = 'shared' | 'downloaded';

/** A price list as recorded against its lead (table sp_price_lists). */
export interface SentPriceList {
  id: string;
  lead_id: string;
  made_by: string | null;
  made_by_name: string;
  made_at: string;
  /** "2026-12-15" */
  list_date: string;
  valid_until: string;
  sent_how: SentHow;
  resent_from: string | null;
  lead_name: string;
  lead_company: string | null;
  lead_phone: string;
  lead_location: string | null;
  lines: SentLine[];
}

export type NewPriceList = Omit<SentPriceList, 'id' | 'made_by' | 'made_at'>;

/** "2026-12-15" for a local date. */
export const isoDate = (d: Date): string => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
/** Local date of "2026-12-15". */
export const fromIsoDate = (s: string): Date => {
  const [y, m, d] = s.slice(0, 10).split('-').map(Number);
  return new Date(y, m - 1, d);
};
export const addDays = (d: Date, n: number): Date => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);

/** The priced lines as they will be sent. */
export const sentLines = (lines: PriceListLine[]): SentLine[] =>
  lines.map((l) => ({
    label: packLabel(l.pack),
    chemistry: l.pack.chemistry,
    voltage_v: Number(l.pack.voltage_v),
    capacity_ah: Number(l.pack.capacity_ah),
    wh: l.wh,
    rate_per_wh: l.ratePerWh,
    price: l.price,
    gst_pct: l.gstPct,
    gst: l.gst,
    with_gst: l.withGst,
  }));

/** A new price list for a lead, dated today, valid for 7 days. */
export function newPriceList(
  lead: Pick<Lead, 'id' | 'name' | 'company' | 'phone' | 'location'>,
  lines: PriceListLine[],
  preparedBy: string,
  date: Date,
  how: SentHow
): NewPriceList {
  return {
    lead_id: lead.id,
    made_by_name: preparedBy || 'Salesperson',
    list_date: isoDate(date),
    valid_until: isoDate(addDays(date, PRICE_LIST_VALID_DAYS)),
    sent_how: how,
    resent_from: null,
    lead_name: lead.name,
    lead_company: lead.company ?? null,
    lead_phone: lead.phone,
    lead_location: lead.location ?? null,
    lines: sentLines(lines),
  };
}

/** An old price list sent again as it was: same date, prices and valid-until; recorded as a re-send. */
export const resend = (old: SentPriceList, preparedBy: string, how: SentHow): NewPriceList => ({
  lead_id: old.lead_id,
  made_by_name: preparedBy || old.made_by_name,
  list_date: old.list_date,
  valid_until: old.valid_until,
  sent_how: how,
  resent_from: old.id,
  lead_name: old.lead_name,
  lead_company: old.lead_company,
  lead_phone: old.lead_phone,
  lead_location: old.lead_location,
  lines: old.lines,
});

/** True when the price list's valid-until date has passed. */
export const isExpired = (p: Pick<SentPriceList, 'valid_until'>, today: Date): boolean => p.valid_until < isoDate(today);

/** What goes into the PDF for a price list (new or re-sent). */
export const pdfInput = (p: NewPriceList) => ({
  lead: { name: p.lead_name, company: p.lead_company, phone: p.lead_phone, location: p.lead_location },
  preparedBy: p.made_by_name,
  date: fromIsoDate(p.list_date),
  validUntil: fromIsoDate(p.valid_until),
  lines: p.lines,
});
