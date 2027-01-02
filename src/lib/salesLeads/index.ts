/**
 * KAN-141: sales leads. A salesperson keeps their own leads (name, phone, location; database tables
 * sp_leads and sp_lead_packs, private to the owner, the admin sees all), picks the battery models each
 * lead wants and makes a price list with the lead's name: price of one pack before GST, GST and with GST,
 * from the price per Wh (KAN-140).
 */
import { englishProblem } from '../speech/script.ts';
import type { Chemistry, Pack, Rate, Warranty } from '../priceCalculator/index.ts';
import { gstOn, packLabel, packPrice, packWh, sortPacks } from '../priceCalculator/index.ts';
import type { LeadNeed, LeadType, Stage } from './needs.ts';
import type { Enquiry } from './enquiry.ts';
import { ENQUIRY_NOTE_MAX, parseEnquiries, sortEnquiries } from './enquiry.ts';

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
  /** KAN-258: what the lead asks for (one or more; older rows: battery) and an optional note. */
  enquiry_for?: Enquiry[];
  enquiry_note?: string | null;
}

export interface LeadInput {
  name: string;
  phone: string;
  location: string;
  /** Optional (KAN-142). */
  company?: string;
  /** Optional map location as typed: "9.9252, 78.1198" or a map link (KAN-142). */
  map?: string;
  /** KAN-258: what the lead asks for (at least one) and an optional note. */
  enquiry_for: Enquiry[];
  enquiry_note?: string;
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
  if (!input.enquiry_for.length) return 'Tick what the lead asks for: Battery, a conversion, New vehicle or Vehicle service.';
  if ((input.enquiry_note ?? '').trim().length > ENQUIRY_NOTE_MAX) return `The enquiry note is longer than ${ENQUIRY_NOTE_MAX} letters.`;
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
  enquiry_for: sortEnquiries(input.enquiry_for),
  enquiry_note: (input.enquiry_note ?? '').trim() || null,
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
  /** KAN-258: from an optional "Enquiry for" column; battery when there is none. */
  enquiry_for: Enquiry[];
  enquiry_note: string | null;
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
const ENQUIRY_HEADERS = ['enquiry', 'enquiry for', 'enquiry type', 'enquired for', 'interest', 'interested in', 'product', 'requirement', 'need'];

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
  const enquiryCol = col(ENQUIRY_HEADERS);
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
    const enquiryCell = cell(enquiryCol);
    const enquiry_for = parseEnquiries(enquiryCell);
    if (!enquiry_for) {
      plan.problems.push({ row, text: `${name || 'No name'}${rawPhone ? ` (${rawPhone})` : ''}: Enquiry for "${enquiryCell}" is not understood. Use Battery, XL, Scooter, Bike, New vehicle or Service.` });
      continue;
    }
    const input = { name, phone: rawPhone, location, company, map, enquiry_for };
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
  /** One pack before GST. */
  price: number;
  gstPct: number;
  /** GST on one pack. */
  gst: number;
  withGst: number;
  /** KAN-233: how many, and the line amount (price × quantity) with its GST. */
  quantity: number;
  amount: number;
  amountGst: number;
  amountWithGst: number;
}

export interface PriceList {
  lines: PriceListLine[];
  /** Chosen packs not priced: no price for the chemistry and warranty yet, or the pack is hidden by the admin (KAN-272: for this warranty). */
  left: { pack: Pack; why: string }[];
  /** KAN-233: the value of the quantities quoted. */
  amount: number;
  gst: number;
  withGst: number;
  kwh: number;
}

const paise = (r: number) => Math.round(Number(r) * 100);

/**
 * The chosen packs, LFP before NMC, by voltage and capacity, priced with the rates given (KAN-232: the chosen
 * warranty's), with the quantity of each (KAN-233; 1 when not given) and the totals.
 */
export function priceList(packIds: string[], packs: Pack[], rates: Map<Chemistry, Rate>, quantities: Record<string, number> = {}, warrantyName?: string, hiddenPackIds: string[] = []): PriceList {
  const chosen = new Set(packIds);
  const out: PriceList = { lines: [], left: [], amount: 0, gst: 0, withGst: 0, kwh: 0 };
  let amountP = 0;
  let gstP = 0;
  let wh100 = 0;
  for (const pack of sortPacks(packs.filter((p) => chosen.has(p.id)))) {
    const rate = rates.get(pack.chemistry);
    if (!pack.active) out.left.push({ pack, why: 'no longer offered' });
    else if (hiddenPackIds.includes(pack.id)) out.left.push({ pack, why: `not sold with ${warrantyName ?? 'this warranty'}` });
    else if (!rate) out.left.push({ pack, why: warrantyName ? `no ${pack.chemistry} price for ${warrantyName} yet` : `no ${pack.chemistry} price yet` });
    else {
      const price = packPrice(pack, rate.rate_per_wh);
      const gstPct = Number(rate.gst_pct);
      const gst = gstOn(price, gstPct);
      const q = Math.floor(Number(quantities[pack.id] ?? 1));
      const quantity = q >= 1 ? q : 1;
      const lineP = paise(price) * quantity;
      const lineGstP = Math.round((lineP * gstPct) / 100);
      amountP += lineP;
      gstP += lineGstP;
      wh100 += Math.round(packWh(pack) * 100) * quantity;
      out.lines.push({
        pack,
        wh: packWh(pack),
        ratePerWh: Number(rate.rate_per_wh),
        price,
        gstPct,
        gst,
        withGst: Math.round((price + gst) * 100) / 100,
        quantity,
        amount: lineP / 100,
        amountGst: lineGstP / 100,
        amountWithGst: (lineP + lineGstP) / 100,
      });
    }
  }
  out.amount = amountP / 100;
  out.gst = gstP / 100;
  out.withGst = (amountP + gstP) / 100;
  out.kwh = Math.round(wh100 / 100) / 1000;
  return out;
}

/** Quantities to start a price list with: the lead's needs for the pack (added up), else 1. */
export function startQuantities(lead: Pick<Lead, 'pack_ids'> & { needs?: { pack_id: string | null; quantity: number }[] }): Record<string, number> {
  const out: Record<string, number> = {};
  for (const id of lead.pack_ids) out[id] = 0;
  for (const n of lead.needs ?? []) if (n.pack_id && n.pack_id in out) out[n.pack_id] += Number(n.quantity) || 0;
  for (const id of Object.keys(out)) if (!(out[id] >= 1)) out[id] = 1;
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
  /** KAN-233 (lists sent before it have none): the pack, how many and the line amount. */
  pack_id?: string;
  quantity?: number;
  amount?: number;
  amount_gst?: number;
  amount_with_gst?: number;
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
  /** KAN-232: the warranty quoted (null on lists sent before it). */
  warranty_id?: string | null;
  warranty_name?: string | null;
  warranty_months?: number | null;
  warranty_terms?: string | null;
  /** KAN-233: the value quoted (null on lists sent before quantities). */
  value_excl_gst?: number | null;
  value_with_gst?: number | null;
  kwh?: number | null;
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
    pack_id: l.pack.id,
    quantity: l.quantity,
    amount: l.amount,
    amount_gst: l.amountGst,
    amount_with_gst: l.amountWithGst,
  }));

/** Totals of the lines as sent: null when any line has no quantity (lists sent before KAN-233). */
export function sentTotals(lines: SentLine[]): { amount: number; gst: number; withGst: number; kwh: number } | null {
  if (!lines.length || lines.some((l) => !(Number(l.quantity) >= 1) || l.amount === undefined)) return null;
  let a = 0;
  let g = 0;
  let wh100 = 0;
  for (const l of lines) {
    a += paise(l.amount as number);
    g += paise(l.amount_gst ?? 0);
    wh100 += Math.round(Number(l.wh) * 100) * Number(l.quantity);
  }
  return { amount: a / 100, gst: g / 100, withGst: (a + g) / 100, kwh: Math.round(wh100 / 100) / 1000 };
}

export type WarrantyInfo = Pick<Warranty, 'id' | 'name' | 'months' | 'terms'>;

/** A new price list for a lead, dated today, valid for 7 days, with the warranty quoted and its value. */
export function newPriceList(
  lead: Pick<Lead, 'id' | 'name' | 'company' | 'phone' | 'location'>,
  lines: PriceListLine[],
  preparedBy: string,
  date: Date,
  how: SentHow,
  warranty?: WarrantyInfo | null
): NewPriceList {
  const sent = sentLines(lines);
  const t = sentTotals(sent);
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
    lines: sent,
    warranty_id: warranty?.id ?? null,
    warranty_name: warranty?.name ?? null,
    warranty_months: warranty?.months ?? null,
    warranty_terms: warranty?.terms ?? null,
    value_excl_gst: t ? t.amount : null,
    value_with_gst: t ? t.withGst : null,
    kwh: t ? t.kwh : null,
  };
}

/** An old price list sent again as it was: same date, prices, warranty and valid-until; recorded as a re-send. */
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
  warranty_id: old.warranty_id ?? null,
  warranty_name: old.warranty_name ?? null,
  warranty_months: old.warranty_months ?? null,
  warranty_terms: old.warranty_terms ?? null,
  value_excl_gst: old.value_excl_gst ?? null,
  value_with_gst: old.value_with_gst ?? null,
  kwh: old.kwh ?? null,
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
  warranty: p.warranty_name ? { name: p.warranty_name, months: p.warranty_months ?? null, terms: p.warranty_terms ?? null } : null,
  totals: sentTotals(p.lines),
});

/**
 * KAN-233: why a price list cannot become an order, or null. It must have quantities (sent since KAN-233), still
 * be valid, and the quote (a re-send counts as its first sending) has no order yet.
 */
export function orderBlock(p: SentPriceList, today: Date, orderedListIds: Set<string>): string | null {
  if (orderedListIds.has(quoteIdOf(p))) return 'Order placed';
  if (!sentTotals(p.lines) || p.lines.some((l) => !l.pack_id)) return 'No quantities: sent before quantities were added';
  if (isExpired(p, today)) return 'Expired: send a new price list first';
  return null;
}

/** The price list an order is placed from: a re-send counts as its first sending (one order per quote). */
export const quoteIdOf = (p: Pick<SentPriceList, 'id' | 'resent_from'>): string => p.resent_from ?? p.id;

/** The order lines of a price list: pack and quantity. */
export const orderLinesOf = (p: SentPriceList): { pack_id: string; quantity: number }[] => p.lines.map((l) => ({ pack_id: l.pack_id as string, quantity: Number(l.quantity) }));
