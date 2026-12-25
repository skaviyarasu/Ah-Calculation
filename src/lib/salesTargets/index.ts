/**
 * KAN-145: monthly sales targets in kWh and revenue (before GST) and the orders that count toward them.
 * The admin sets each salesperson's target per month (optional LFP / NMC kWh split). An order is recorded on a
 * lead with our packs and quantities and the value agreed with the customer; it counts for the month of its
 * order date at once, for the salesperson who placed it. The admin validates the value afterwards.
 */
import { kwh, sumKwh } from '../energy/index.ts';
import type { Chemistry, Pack, Rate } from '../priceCalculator/index.ts';
import { packPrice, parsePrice } from '../priceCalculator/index.ts';

export type Validation = 'pending' | 'validated' | 'discuss';

export interface Target {
  owner_id: string;
  /** First day of the month. */
  month: string;
  kwh_target: number;
  revenue_target: number;
  lfp_kwh: number | null;
  nmc_kwh: number | null;
  updated_at: string;
  updated_by: string | null;
}

export interface OrderLine {
  id: string;
  pack_id: string;
  chemistry: Chemistry;
  voltage_v: number;
  capacity_ah: number;
  quantity: number;
  /** Price-list price of one pack before GST when the order was placed; null = no price per Wh then. */
  list_unit_price: number | null;
}

export interface Order {
  id: string;
  lead_id: string;
  /** Salesperson credited (the lead's owner when placed). */
  owner_id: string;
  order_date: string;
  value_excl_gst: number;
  list_value: number | null;
  kwh: number;
  is_repeat: boolean;
  note: string | null;
  delivered_on: string | null;
  paid_on: string | null;
  validation: Validation;
  validation_note: string | null;
  validated_at: string | null;
  created_at: string;
  lines: OrderLine[];
  /** Lead name, or null when the lead is no longer visible to this user. */
  lead_name: string | null;
  /** KAN-233: the price list it was placed from; KAN-232: the warranty sold (null on older orders). */
  price_list_id?: string | null;
  warranty_id?: string | null;
  warranty_name?: string | null;
}

// ---- Months ----

const pad = (n: number) => String(n).padStart(2, '0');
/** "2026-12-01" for any day in December 2026. */
export const monthStart = (date: string): string => `${date.slice(0, 7)}-01`;
/** Today's month in India. */
export const thisMonth = (now = new Date()): string => monthStart(new Date(now.getTime() + 330 * 60000).toISOString().slice(0, 10));
/** The month `n` months after (negative = before). */
export const addMonths = (month: string, n: number): string => {
  const y = Number(month.slice(0, 4));
  const m = Number(month.slice(5, 7)) - 1 + n;
  const yy = y + Math.floor(m / 12);
  const mm = ((m % 12) + 12) % 12;
  return `${yy}-${pad(mm + 1)}-01`;
};
/** First day of the next month (end, exclusive). */
export const monthEnd = (month: string): string => addMonths(month, 1);
export const inMonth = (date: string, month: string): boolean => date >= month && date < monthEnd(month);
/** "December 2026". */
export const monthName = (month: string): string =>
  new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1, 1).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });

// ---- Achieved ----

export interface Achieved {
  kwh: number;
  revenue: number;
  orders: number;
  newKwh: number;
  repeatKwh: number;
  newRevenue: number;
  repeatRevenue: number;
  lfpKwh: number;
  nmcKwh: number;
  /** Orders whose value the admin has not validated yet (pending or needs discussion). */
  notValidated: number;
}

const paise = (n: number) => Math.round(Number(n) * 100);
const rupees = (p: number) => p / 100;

export const lineKwh = (l: Pick<OrderLine, 'voltage_v' | 'capacity_ah' | 'quantity'>): number => kwh(l.voltage_v, l.capacity_ah, l.quantity);

/** kWh of an order per chemistry. */
export function kwhByChemistry(order: Pick<Order, 'lines'>): Record<Chemistry, number> {
  return {
    LFP: sumKwh(order.lines.filter((l) => l.chemistry === 'LFP').map(lineKwh)),
    NMC: sumKwh(order.lines.filter((l) => l.chemistry === 'NMC').map(lineKwh)),
  };
}

/** What a salesperson's orders in a month add up to (orders dated in that month, credited to them). */
export function achieved(orders: Order[], ownerId: string | null, month: string): Achieved {
  const mine = orders.filter((o) => (ownerId === null || o.owner_id === ownerId) && inMonth(o.order_date, month));
  const k = (list: Order[]) => sumKwh(list.map((o) => Number(o.kwh)));
  const r = (list: Order[]) => rupees(list.reduce((a, o) => a + paise(o.value_excl_gst), 0));
  const fresh = mine.filter((o) => !o.is_repeat);
  const repeat = mine.filter((o) => o.is_repeat);
  const byChem = mine.map(kwhByChemistry);
  return {
    kwh: k(mine),
    revenue: r(mine),
    orders: mine.length,
    newKwh: k(fresh),
    repeatKwh: k(repeat),
    newRevenue: r(fresh),
    repeatRevenue: r(repeat),
    lfpKwh: sumKwh(byChem.map((c) => c.LFP)),
    nmcKwh: sumKwh(byChem.map((c) => c.NMC)),
    notValidated: mine.filter((o) => o.validation !== 'validated').length,
  };
}

/** Share of a target reached, in whole %, or null without a target. */
export const percentOf = (done: number, target: number | null | undefined): number | null =>
  target && Number(target) > 0 ? Math.round((Number(done) / Number(target)) * 100) : null;

/** Left to reach the target (0 once reached). */
export const remaining = (done: number, target: number): number => Math.max(0, Math.round((Number(target) - Number(done)) * 1000) / 1000);

/**
 * How far the order value is from the price list, in % (negative = below the list); null when the list value
 * is not known. Orders off the list by more than 0.5 % are highlighted for the admin.
 */
export function offList(order: Pick<Order, 'value_excl_gst' | 'list_value'>): number | null {
  if (order.list_value === null || order.list_value === undefined || Number(order.list_value) <= 0) return null;
  return Math.round(((Number(order.value_excl_gst) - Number(order.list_value)) / Number(order.list_value)) * 1000) / 10;
}
export const OFF_LIST_PCT = 0.5;
export const isOffList = (order: Pick<Order, 'value_excl_gst' | 'list_value'>): boolean => {
  const d = offList(order);
  return d !== null && Math.abs(d) > OFF_LIST_PCT;
};

export const VALIDATION_LABELS: Record<Validation, string> = { pending: 'To validate', validated: 'Validated', discuss: 'Needs discussion' };

// ---- Target input ----

export interface TargetInput {
  kwh: string;
  revenue: string;
  /** Optional split; both or none. */
  lfp: string;
  nmc: string;
}

/** A non-negative kWh with up to three decimals, or null. */
export function parseKwh(text: string): number | null {
  const t = String(text ?? '').trim().replace(/,/g, '');
  if (!/^\d+(\.\d{1,3})?$/.test(t)) return null;
  return Number(t);
}

export const toTargetInput = (t: Target | null | undefined): TargetInput => ({
  kwh: t ? String(Number(t.kwh_target)) : '',
  revenue: t ? String(Number(t.revenue_target)) : '',
  lfp: t?.lfp_kwh !== null && t?.lfp_kwh !== undefined ? String(Number(t.lfp_kwh)) : '',
  nmc: t?.nmc_kwh !== null && t?.nmc_kwh !== undefined ? String(Number(t.nmc_kwh)) : '',
});

export function targetProblem(t: TargetInput): string | null {
  const k = parseKwh(t.kwh);
  if (k === null) return 'Type the kWh target, for example 120 or 85.5.';
  if (parsePrice(t.revenue) === null) return 'Type the revenue target before GST in rupees, for example 1200000.';
  const hasL = t.lfp.trim() !== '';
  const hasN = t.nmc.trim() !== '';
  if (hasL || hasN) {
    const l = parseKwh(t.lfp);
    const n = parseKwh(t.nmc);
    if (l === null || n === null) return 'Type both LFP and NMC kWh, or leave both empty.';
    if (Math.round((l + n) * 1000) !== Math.round(k * 1000)) return `LFP and NMC add up to ${Math.round((l + n) * 1000) / 1000} kWh; they must add up to the kWh target ${k}.`;
  }
  return null;
}

/** Ready to save. Call after targetProblem. */
export const cleanTarget = (ownerId: string, month: string, t: TargetInput) => {
  const split = t.lfp.trim() !== '';
  return {
    owner_id: ownerId,
    month,
    kwh_target: parseKwh(t.kwh) as number,
    revenue_target: parsePrice(t.revenue) as number,
    lfp_kwh: split ? parseKwh(t.lfp) : null,
    nmc_kwh: split ? parseKwh(t.nmc) : null,
  };
};
export type TargetRow = ReturnType<typeof cleanTarget>;

// ---- Placing an order ----

export interface OrderLineInput {
  pack_id: string;
  quantity: string;
}

export interface OrderInput {
  date: string;
  lines: OrderLineInput[];
  /** Order value before GST as agreed; empty = the price-list value. */
  value: string;
  note: string;
  /** KAN-232: the warranty sold; empty = the default warranty. */
  warranty_id?: string;
}

/** What the order adds up to as typed: kWh and price-list value (null when a chemistry has no price per Wh). */
export function orderPreview(lines: OrderLineInput[], packs: Pack[], rates: Rate[]): { kwh: number; listValue: number | null; count: number } {
  let list = 0;
  let unpriced = false;
  const k: number[] = [];
  let count = 0;
  for (const l of lines) {
    const p = packs.find((x) => x.id === l.pack_id);
    const q = /^\d+$/.test(l.quantity.trim()) ? Number(l.quantity.trim()) : 0;
    if (!p || q < 1) continue;
    count += q;
    k.push(kwh(Number(p.voltage_v), Number(p.capacity_ah), q));
    const r = rates.find((x) => x.chemistry === p.chemistry);
    if (!r) unpriced = true;
    else list += paise(packPrice(p, Number(r.rate_per_wh))) * q;
  }
  return { kwh: sumKwh(k), listValue: unpriced ? null : rupees(list), count };
}

export function orderProblem(o: OrderInput, today: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(o.date)) return 'Choose the order date.';
  if (o.date > today) return 'The order date cannot be in the future.';
  const used = o.lines.filter((l) => l.pack_id);
  if (used.length === 0) return 'Add at least one battery to the order.';
  if (new Set(used.map((l) => l.pack_id)).size !== used.length) return 'A battery is on the order twice; add the quantities together.';
  for (const l of used) if (!/^\d+$/.test(l.quantity.trim()) || Number(l.quantity) < 1) return 'Type how many of each battery (1 or more).';
  if (o.value.trim() !== '' && !(parsePrice(o.value) && (parsePrice(o.value) as number) > 0)) return 'Type the order value before GST in rupees, or leave it empty to use the price list.';
  if (o.note.trim().length > 500) return 'The note is longer than 500 letters.';
  return null;
}

/** Ready for sp_place_order. Call after orderProblem; `listValue` from orderPreview fills an empty value. */
export function cleanOrder(o: OrderInput, listValue: number | null, priceListId: string | null = null) {
  const typed = o.value.trim() === '' ? listValue : parsePrice(o.value);
  return {
    order_date: o.date,
    value: typed as number,
    note: o.note.trim() || null,
    lines: o.lines.filter((l) => l.pack_id).map((l) => ({ pack_id: l.pack_id, quantity: Number(l.quantity.trim()) })),
    warranty_id: o.warranty_id || null,
    price_list_id: priceListId,
  };
}
export type OrderRow = ReturnType<typeof cleanOrder>;

/**
 * Lines to start an order with: the packs matched to the lead's needs with their quantities, then other
 * the first pack the lead was offered, or one empty line.
 */
export function startLines(needs: { pack_id: string | null; quantity: number }[], offered: string[]): OrderLineInput[] {
  const lines: OrderLineInput[] = [];
  for (const n of needs) {
    if (!n.pack_id) continue;
    const at = lines.find((l) => l.pack_id === n.pack_id);
    if (at) at.quantity = String(Number(at.quantity) + Number(n.quantity));
    else lines.push({ pack_id: n.pack_id, quantity: String(n.quantity) });
  }
  if (lines.length) return lines;
  return [{ pack_id: offered[0] ?? '', quantity: '' }];
}
