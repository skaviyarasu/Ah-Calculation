import { modelLabel } from '../production/index.ts';

/**
 * Dealers (supermarket phase 4): a dealer sees the batteries sent to them, registers the sale of each with the signed
 * warranty card, and follows up with the customer every 3 months until the warranty ends.
 * The database decides (functions dl_*, migration 20270102090000_dealers).
 */
export type ContactHow = 'call' | 'whatsapp' | 'visit';
export type ContactResult = 'ok' | 'problem' | 'no_answer' | 'stop';
export const HOW: { id: ContactHow; label: string }[] = [
  { id: 'call', label: 'Call' },
  { id: 'whatsapp', label: 'WhatsApp' },
  { id: 'visit', label: 'Visit' },
];
export const RESULTS: { id: ContactResult; label: string }[] = [
  { id: 'ok', label: 'Battery works well' },
  { id: 'problem', label: 'Has a problem' },
  { id: 'no_answer', label: 'No answer, try again' },
  { id: 'stop', label: 'Does not want follow-ups' },
];

export interface FollowUp {
  on: string;
  how: ContactHow;
  result: ContactResult;
  note: string | null;
}

export interface Sale {
  id: string;
  name: string;
  phone: string;
  address: string;
  vehicle: string | null;
  sold_on: string;
  warranty_until: string;
  /** the battery is replaced until this day, serviced after it; null = service only */
  replacement_until: string | null;
  /** null = an older sale without the card */
  card_path: string | null;
  /** null = no more follow-ups */
  next_follow_up: string | null;
  /** the newest first */
  contacts: FollowUp[];
}

export interface DealerBattery {
  id: string;
  serial: string;
  chemistry: string;
  voltage_v: number;
  capacity_ah: number;
  dealer_id: string;
  dealer_name: string;
  /** of this battery model; null = not set, no sale can be registered */
  warranty_months: number | null;
  /** the first part of warranty_months */
  replacement_months: number | null;
  /** the day it left Genie; null = sold to the dealer before the app */
  received_on: string | null;
  /** the day the sales admin loaded it, for a battery from before the app */
  loaded_on: string | null;
  sale: Sale | null;
}
export type SoldBattery = DealerBattery & { sale: Sale };

export interface BatteryModel {
  id: string;
  chemistry: string;
  voltage_v: number;
  capacity_ah: number;
  active: boolean;
  warranty_months: number | null;
  /** the first part of warranty_months */
  replacement_months: number | null;
}

export interface DealerData {
  /** null = this login is not linked to a dealer */
  dealer: string | null;
  /** the warranty terms, when Genie has typed them */
  terms: string | null;
  models: BatteryModel[];
  batteries: DealerBattery[];
}

export interface DealerLogin {
  user_id: string;
  name: string;
  email: string;
  contact_id: string | null;
  last_sign_in: string | null;
}

export type BuyerInput = Record<'name' | 'phone' | 'address' | 'vehicle', string>;
export const EMPTY_BUYER: BuyerInput = { name: '', phone: '', address: '', vehicle: '' };
export const buyerInput = (s: Sale): BuyerInput => ({ name: s.name, phone: s.phone, address: s.address, vehicle: s.vehicle ?? '' });

/** What to correct before the customer can be saved, or null. */
export function buyerProblem(b: BuyerInput): string | null {
  if (!b.name.trim()) return 'Type the customer name.';
  if (!/^\+?\d{10,15}$/.test(b.phone.replace(/[\s-]/g, ''))) return 'Check the mobile number: 10 numbers.';
  return b.address.trim() ? null : 'Type the customer address.';
}

/** Only a sale from before the day an older battery was loaded may be without the signed card. */
export const cardNeeded = (battery: DealerBattery, soldOn: string): boolean => battery.loaded_on === null || soldOn >= battery.loaded_on;

export function saleProblem(b: BuyerInput, soldOn: string, hasCard: boolean, battery: DealerBattery, today: string): string | null {
  const problem = buyerProblem(b);
  if (problem) return problem;
  if (battery.loaded_on ? !soldOn || soldOn > today : !soldOn || soldOn > today || soldOn < (battery.received_on ?? '')) return battery.loaded_on ? 'Check the date of sale: today or earlier.' : 'Check the date of sale: from the day the battery left Genie until today.';
  return hasCard || !cardNeeded(battery, soldOn) ? null : 'Add a photo of the signed warranty card.';
}

/** One serial number per line, or with commas; spaces around them and repeats are left out. */
export function serialList(typed: string): string[] {
  const seen = new Map<string, string>();
  for (const s of typed.split(/[\n,;]+/).map((x) => x.trim()).filter(Boolean)) if (!seen.has(s.toUpperCase())) seen.set(s.toUpperCase(), s);
  return [...seen.values()];
}

/** Months typed by the sales admin (0 to 240), or null. */
export const monthsValue = (typed: string): number | null => (/^\d{1,3}$/.test(typed.trim()) && Number(typed) <= 240 ? Number(typed) : null);

const months = (n: number) => `${n} ${n === 1 ? 'month' : 'months'}`;
/** "36 months: 24 months replacement, then 12 months service" */
export function warrantyText(total: number, replacement: number): string {
  if (replacement === 0) return `${months(total)} service`;
  return replacement >= total ? `${months(total)} replacement` : `${months(total)}: ${months(replacement)} replacement, then ${months(total - replacement)} service`;
}
/** What the customer gets today, and until when. */
export function warrantyNow(s: Sale, today: string): string {
  if (s.warranty_until < today) return `warranty ended ${showDay(s.warranty_until)}`;
  if (!s.replacement_until || s.replacement_until < today) return `service warranty until ${showDay(s.warranty_until)}`;
  return s.replacement_until === s.warranty_until ? `replacement warranty until ${showDay(s.warranty_until)}` : `replacement until ${showDay(s.replacement_until)}, then service until ${showDay(s.warranty_until)}`;
}

/** Loaded for a dealer and not sold yet, the newest first. */
export const loadedUnsold = (list: DealerBattery[]): DealerBattery[] => list.filter((b) => b.loaded_on && !b.sale).sort((a, b) => (b.loaded_on ?? '').localeCompare(a.loaded_on ?? ''));

/** Whole days from one date to another (YYYY-MM-DD). */
export const daysBetween = (from: string, to: string): number => Math.round((Date.parse(to) - Date.parse(from)) / 86400000);

export const isSold = (b: DealerBattery): b is SoldBattery => b.sale !== null;
/** A dealer is behind when a follow-up is more than a week late. */
export const isBehind = (b: SoldBattery, today: string): boolean => b.sale.next_follow_up !== null && daysBetween(b.sale.next_follow_up, today) > 7;
/** The last time the customer was reached there was a problem. */
export const openProblem = (b: SoldBattery): FollowUp | null => {
  const last = b.sale.contacts.find((c) => c.result !== 'no_answer');
  return last?.result === 'problem' ? last : null;
};

/** Follow-ups due now or within a week, the longest waiting first. */
export const dueNow = (list: DealerBattery[], today: string): SoldBattery[] =>
  list.filter(isSold).filter((b) => b.sale.next_follow_up !== null && daysBetween(today, b.sale.next_follow_up) <= 7).sort((a, b) => (a.sale.next_follow_up ?? '').localeCompare(b.sale.next_follow_up ?? ''));

export function dueText(due: string, today: string): string {
  const days = daysBetween(due, today);
  if (days === 0) return 'Due today';
  const n = Math.abs(days);
  return days > 0 ? `${n} ${n === 1 ? 'day' : 'days'} late` : `Due in ${n} ${n === 1 ? 'day' : 'days'}`;
}

export function findBatteries<T extends DealerBattery>(list: T[], typed: string): T[] {
  const q = typed.trim().toLowerCase();
  const digits = q.replace(/[\s-]/g, '');
  return q ? list.filter((b) => [b.serial, b.dealer_name, b.sale?.name, b.sale?.vehicle].some((v) => v?.toLowerCase().includes(q)) || b.sale?.phone.includes(digits)) : list;
}

/** The number with the country code, without +; 10 numbers are an Indian mobile. */
export function fullPhone(phone: string): string {
  const d = phone.replace(/\D/g, '').replace(/^0+/, '');
  return d.length === 10 ? `91${d}` : d;
}

const longDate = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
export const showDay = longDate;

/** WhatsApp on the dealer's phone with the message filled in; the dealer sends it. */
export function whatsAppLink(b: SoldBattery): string {
  const text = [
    `Hello ${b.sale.name}, this is ${b.dealer_name}.`,
    `It is time for the 3-month health check of your battery (${modelLabel(b)}, serial number ${b.serial}). Is it working well? Is there any problem with range or charging? This check every 3 months is part of your warranty.`,
    `Your warranty is valid until ${longDate(b.sale.warranty_until)}.`,
  ].join('\n');
  return `https://wa.me/${fullPhone(b.sale.phone)}?text=${encodeURIComponent(text)}`;
}

export interface DealerSummary {
  id: string;
  name: string;
  inShop: number;
  sold: number;
  due: number;
  behind: number;
  problems: number;
}

/** One line per dealer, those behind first. */
export function dealerSummaries(list: DealerBattery[], today: string): DealerSummary[] {
  const rows = new Map<string, DealerSummary>();
  for (const b of list) {
    const r = rows.get(b.dealer_id) ?? { id: b.dealer_id, name: b.dealer_name, inShop: 0, sold: 0, due: 0, behind: 0, problems: 0 };
    rows.set(b.dealer_id, r);
    if (!isSold(b)) r.inShop++;
    else {
      r.sold++;
      if (b.sale.next_follow_up !== null && b.sale.next_follow_up <= today) r.due++;
      if (isBehind(b, today)) r.behind++;
      if (openProblem(b)) r.problems++;
    }
  }
  return [...rows.values()].sort((a, b) => b.behind - a.behind || a.name.localeCompare(b.name));
}
