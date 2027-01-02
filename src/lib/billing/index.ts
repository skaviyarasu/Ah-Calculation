import { gstOn } from '../priceCalculator/index.ts';
import { modelLabel } from '../production/index.ts';

/**
 * Billing (supermarket phase 3): the salesperson sets the customer, the price and the warranty of each battery on the order, every
 * dispatch is one entry to bill, and accounts makes the invoice in Busy and fills in its number here.
 * The database decides (functions bi_*, migration 20270101090000_billing).
 */
export interface Customer {
  id: string;
  name: string;
  person: string | null;
  phone: string | null;
  gstin: string | null;
  address: string | null;
  city: string | null;
  state: string | null;
  pin: string | null;
}

export type CustomerInput = Record<'name' | 'person' | 'phone' | 'gstin' | 'address' | 'city' | 'state' | 'pin', string>;

/** Months of replacement and then months of service, from the day the battery is sold to the user. */
export interface Warranty {
  replacement: number;
  service: number;
}
export type TypedWarranty = Record<keyof Warranty, string>;

/** What the salesperson agreed on an order, and how far it is billed. */
export interface OrderTerms {
  block_id: string;
  contact_id: string | null;
  contact_name: string | null;
  /** pack model id -> price of one battery before GST */
  prices: Record<string, number>;
  /** pack model id -> warranty; set together with the price */
  warranty: Record<string, Warranty>;
  dispatched: number;
  billed: number;
  invoices: string | null;
}

export interface DispatchLine {
  pack_model_id: string;
  chemistry: string;
  voltage_v: number;
  capacity_ah: number;
  quantity: number;
  /** of one battery, before GST; null = the salesperson has not set it */
  unit_price: number | null;
  gst_pct: number;
  /** null with the price */
  replacement_months: number | null;
  service_months: number | null;
  /** serial numbers, or the battery number where there is none */
  serials: string[];
}

export interface Dispatch {
  id: string;
  number: string;
  dispatched_at: string;
  /** null = from a customer work order of the planner */
  block_id: string | null;
  order_number: string;
  salesperson: string | null;
  /** as typed on the order */
  customer_name: string;
  contact: Customer | null;
  lines: DispatchLine[];
  invoice_no: string | null;
  invoice_date: string | null;
  billed_at: string | null;
  billed_by: string | null;
}

/** A price typed as 42,500.50; null when it is not a price above 0. */
export function priceValue(text: string): number | null {
  const t = text.replace(/[,\s₹]/g, '');
  return /^\d{1,8}(\.\d{1,2})?$/.test(t) && Number(t) > 0 ? Number(t) : null;
}

const monthsValue = (typed: string): number | null => (/^\d{1,3}$/.test(typed.trim()) ? Number(typed) : null);
/** The typed months, or null: both must be there (0 = none), 1 to 240 in all. */
export function warrantyValue(typed: TypedWarranty | undefined): Warranty | null {
  const replacement = monthsValue(typed?.replacement ?? '');
  const service = monthsValue(typed?.service ?? '');
  if (replacement === null || service === null) return null;
  return replacement + service >= 1 && replacement + service <= 240 ? { replacement, service } : null;
}

const months = (n: number) => `${n} ${n === 1 ? 'month' : 'months'}`;
/** "24 months replacement, then 12 months service" */
export const warrantyText = (w: Warranty): string => [...(w.replacement ? [`${months(w.replacement)} replacement`] : []), ...(w.service ? [`${months(w.service)} service`] : [])].join(', then ');

/** The warranty as the Busy invoice prints it under the battery. */
export function warrantyOnInvoice(w: Warranty): string[] {
  const long = (n: number) => (n % 12 ? `${n} MONTH${n === 1 ? '' : 'S'}` : `${n / 12} YEAR${n === 12 ? '' : 'S'}`);
  return [
    `BATTERY COVERS ${long(w.replacement + w.service)} WARRANTY`,
    ...(w.replacement ? [`${long(w.replacement)} REPLACEMENT WARRANTY`] : []),
    ...(w.service ? [`${long(w.service)} SERVICE WARRANTY`] : []),
    'EVERY 3 MONTHS BATTERY HEALTH',
    'NEED TO CHECK',
    'NEED YOUR SUPPORT WITHOUT FAIL',
    'IF NOT WARRANTY IS VOID',
    'WARRANTY WILL NOT COVER',
    'INCASE OF WATER LOGGED',
    'SHORT CIRCUIT PACK OPENED',
  ];
}
export const lineWarranty = (l: DispatchLine): Warranty | null => (l.replacement_months === null || l.service_months === null ? null : { replacement: l.replacement_months, service: l.service_months });

export function termsProblem(customerId: string, modelIds: string[], prices: Record<string, string>, warranty: Record<string, TypedWarranty>): string | null {
  if (!customerId) return 'Choose the dealer or customer.';
  if (modelIds.some((id) => priceValue(prices[id] ?? '') === null)) return 'Type the price of each battery before GST.';
  return modelIds.some((id) => !warrantyValue(warranty[id])) ? 'Type the warranty months of each battery. Type 0 where there is none.' : null;
}

export const hasAllPrices = (terms: OrderTerms | undefined, modelIds: string[]): boolean => Boolean(terms?.contact_id) && modelIds.every((id) => terms?.prices[id] !== undefined);

const GSTIN = /^\d{2}[A-Z]{5}\d{4}[A-Z][0-9A-Z]Z[0-9A-Z]$/;
export const EMPTY_CUSTOMER: CustomerInput = { name: '', person: '', phone: '', gstin: '', address: '', city: '', state: '', pin: '' };
export const customerInput = (c: Customer): CustomerInput => ({ name: c.name, person: c.person ?? '', phone: c.phone ?? '', gstin: c.gstin ?? '', address: c.address ?? '', city: c.city ?? '', state: c.state ?? '', pin: c.pin ?? '' });

/** What to correct before the customer can be saved, or null. Only the name is a must. */
export function customerProblem(c: CustomerInput): string | null {
  if (!c.name.trim()) return 'Type the dealer or customer name.';
  if (c.phone.trim() && !/^\+?\d{7,15}$/.test(c.phone.replace(/[\s-]/g, ''))) return 'Check the phone number.';
  if (c.gstin.trim() && !GSTIN.test(c.gstin.replace(/\s/g, '').toUpperCase())) return 'Check the GSTIN: 15 letters and numbers, as on the GST certificate.';
  if (c.pin.trim() && !/^[1-9]\d{5}$/.test(c.pin.trim())) return 'Check the PIN code: 6 numbers.';
  return null;
}

/** Saved customers whose name, phone or GSTIN holds what is typed. */
export function findCustomers(customers: Customer[], typed: string): Customer[] {
  const q = typed.trim().toLowerCase();
  return q ? customers.filter((c) => [c.name, c.person, c.phone, c.gstin].some((v) => v?.toLowerCase().includes(q))) : customers;
}

export const sameName = (customers: Customer[], typed: string): Customer | undefined => customers.find((c) => c.name.trim().toLowerCase() === typed.trim().toLowerCase());

export interface DispatchTotal {
  quantity: number;
  /** null while a price is missing */
  value: number | null;
  gst: number;
  total: number;
}

/** same = the customer is in our state (CGST + SGST), other = another state (IGST), null = not known yet. */
export type TaxPlace = 'same' | 'other' | null;
/** The seller's GST state: Tamil Nadu. */
const OUR_STATE = { code: '33', name: 'tamilnadu' };
/** From the first two numbers of the GSTIN, else the state of the address. */
export function taxPlace(c: Customer | null): TaxPlace {
  if (c?.gstin) return c.gstin.startsWith(OUR_STATE.code) ? 'same' : 'other';
  const state = c?.state?.toLowerCase().replace(/[^a-z]/g, '');
  return state ? (state === OUR_STATE.name || state === 'tn' ? 'same' : 'other') : null;
}

/** Before GST, GST (worked out on the value of each rate; CGST and SGST each rounded, as Busy does) and with GST. */
export function dispatchTotal(lines: DispatchLine[], place: TaxPlace = null): DispatchTotal {
  const quantity = lines.reduce((n, l) => n + l.quantity, 0);
  if (lines.some((l) => l.unit_price === null)) return { quantity, value: null, gst: 0, total: 0 };
  const paise = (n: number) => Math.round(n * 100);
  const byRate = new Map<number, number>();
  for (const l of lines) byRate.set(l.gst_pct, (byRate.get(l.gst_pct) ?? 0) + paise(l.unit_price ?? 0) * l.quantity);
  let value = 0;
  let gst = 0;
  for (const [pct, v] of byRate) {
    value += v;
    gst += place === 'same' ? 2 * paise(gstOn(v / 100, pct / 2)) : paise(gstOn(v / 100, pct));
  }
  return { quantity, value: value / 100, gst: gst / 100, total: (value + gst) / 100 };
}

/** The GST as it stands on the invoice. */
export function taxParts(gst: number, place: TaxPlace): { label: string; amount: number }[] {
  if (place === 'same') return [{ label: 'CGST', amount: gst / 2 }, { label: 'SGST', amount: gst / 2 }];
  return [{ label: place === 'other' ? 'IGST' : 'GST', amount: gst }];
}
/** The total of a dispatch, with the tax of its customer's state. */
export const totalOf = (d: Dispatch): DispatchTotal => dispatchTotal(d.lines, taxPlace(d.contact));

export const addressText = (c: Customer): string => [c.address, c.city, c.state, c.pin].filter(Boolean).join(', ');

/** Everything needed to make the invoice in Busy, as plain text. */
export function invoiceText(d: Dispatch): string {
  const t = totalOf(d);
  const c = d.contact;
  const money = (n: number) => n.toFixed(2);
  return [
    c?.name ?? d.customer_name,
    ...(c?.gstin ? [`GSTIN: ${c.gstin}`] : []),
    ...(c && addressText(c) ? [addressText(c)] : []),
    ...(c?.phone ? [`Phone: ${c.phone}`] : []),
    `Dispatch ${d.number}, order ${d.order_number}`,
    '',
    ...d.lines.map((l) => {
      const w = lineWarranty(l);
      return [`${modelLabel(l)} x ${l.quantity}${l.unit_price === null ? '' : ` @ ${money(l.unit_price)} = ${money((Math.round(l.unit_price * 100) * l.quantity) / 100)} + ${l.gst_pct}% GST`}`, `Serial numbers: ${l.serials.join(', ')}`, ...(w ? warrantyOnInvoice(w) : [])].join('\n');
    }),
    ...(t.value === null ? [] : ['', `Before GST: ${money(t.value)}`, ...taxParts(t.gst, taxPlace(c)).map((x) => `${x.label}: ${money(x.amount)}`), `Total: ${money(t.total)}`]),
  ].join('\n');
}

/** To bill: the oldest first. Billed: the newest first. */
export const toBill = (list: Dispatch[]): Dispatch[] => list.filter((d) => !d.billed_at).sort((a, b) => a.dispatched_at.localeCompare(b.dispatched_at));
export const billed = (list: Dispatch[]): Dispatch[] => list.filter((d) => d.billed_at).sort((a, b) => (b.billed_at ?? '').localeCompare(a.billed_at ?? ''));

/** Whole days in India since the batteries left. */
export function daysSince(iso: string, now: number): number {
  const day = (ms: number) => Math.floor((ms + 5.5 * 3600000) / 86400000);
  return Math.max(0, day(now) - day(Date.parse(iso)));
}
export const todayInIndia = (now: number): string => new Date(now + 5.5 * 3600000).toISOString().slice(0, 10);
