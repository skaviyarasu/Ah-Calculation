/**
 * KAN-139: sales price calculator. Packs (LFP / NMC, voltage, Ah) with a price per dealer, before GST,
 * set by the admin (database tables sp_packs, sp_dealers, sp_dealer_prices). Money is worked in paise so
 * the totals do not drift: GST per line = round(amount × GST % / 100) paise.
 */

export type Chemistry = 'LFP' | 'NMC';
export const CHEMISTRIES: Chemistry[] = ['LFP', 'NMC'];

export interface Pack {
  id: string;
  chemistry: Chemistry;
  voltage_v: number;
  capacity_ah: number;
  gst_pct: number;
  active: boolean;
}

export interface Dealer {
  id: string;
  name: string;
  city: string | null;
  phone: string | null;
  active: boolean;
}

export interface DealerPrice {
  dealer_id: string;
  pack_id: string;
  /** Before GST, rupees. */
  price: number;
  updated_at: string;
}

export interface PriceChange {
  id: string;
  dealer_id: string;
  pack_id: string;
  old_price: number | null;
  new_price: number | null;
  changed_by: string | null;
  changed_at: string;
}

/** One line of a calculation: a pack and how many. */
export interface CalcLine {
  packId: string;
  quantity: number;
}

export interface PricedLine {
  pack: Pack;
  quantity: number;
  /** Price of one pack before GST (rupees). */
  unitPrice: number;
  /** unitPrice × quantity. */
  amount: number;
  gstPct: number;
  gst: number;
  total: number;
}

export interface CalcResult {
  lines: PricedLine[];
  /** Lines whose pack has no price for this dealer (not counted in the totals). */
  unpriced: Pack[];
  amount: number;
  gst: number;
  total: number;
  /** GST amount per rate (one entry for 18% in the usual case). */
  gstByRate: { pct: number; gst: number }[];
}

const toPaise = (rupees: number): number => Math.round(Number(rupees) * 100);
const toRupees = (paise: number): number => paise / 100;

/** "48 V" / "51.2 V" (no trailing .0). */
const num = (n: number): string => String(Number(n));
export const packLabel = (p: Pick<Pack, 'chemistry' | 'voltage_v' | 'capacity_ah'>): string => `${p.chemistry} ${num(p.voltage_v)} V ${num(p.capacity_ah)} Ah`;

/** Energy in kWh (V × Ah / 1000), for showing next to the pack. */
export const packKwh = (p: Pick<Pack, 'voltage_v' | 'capacity_ah'>): number => Math.round(Number(p.voltage_v) * Number(p.capacity_ah)) / 1000;

const byNumber = (a: number, b: number) => a - b;

/** Voltages listed for a chemistry, low to high (active packs only). */
export const voltagesFor = (packs: Pack[], chemistry: Chemistry): number[] =>
  [...new Set(packs.filter((p) => p.active && p.chemistry === chemistry).map((p) => Number(p.voltage_v)))].sort(byNumber);

/** Capacities listed for a chemistry and voltage, low to high (active packs only). */
export const capacitiesFor = (packs: Pack[], chemistry: Chemistry, voltage: number): number[] =>
  [...new Set(packs.filter((p) => p.active && p.chemistry === chemistry && Number(p.voltage_v) === voltage).map((p) => Number(p.capacity_ah)))].sort(byNumber);

export const findPack = (packs: Pack[], chemistry: Chemistry, voltage: number, capacity: number): Pack | null =>
  packs.find((p) => p.active && p.chemistry === chemistry && Number(p.voltage_v) === voltage && Number(p.capacity_ah) === capacity) ?? null;

/** Packs in list order: chemistry, then voltage, then capacity. */
export const sortPacks = (packs: Pack[]): Pack[] =>
  [...packs].sort((a, b) => CHEMISTRIES.indexOf(a.chemistry) - CHEMISTRIES.indexOf(b.chemistry) || Number(a.voltage_v) - Number(b.voltage_v) || Number(a.capacity_ah) - Number(b.capacity_ah));

/** pack id → price before GST, for one dealer. */
export const priceMap = (prices: DealerPrice[], dealerId: string): Map<string, number> =>
  new Map(prices.filter((p) => p.dealer_id === dealerId).map((p) => [p.pack_id, Number(p.price)]));

/** GST on an amount (rupees), rounded to paise. */
export const gstOn = (amount: number, pct: number): number => toRupees(Math.round((toPaise(amount) * Number(pct)) / 100));

/** Price the lines for one dealer. Lines with a quantity below 1 are left out. */
export function calculate(lines: CalcLine[], packs: Pack[], prices: Map<string, number>): CalcResult {
  const packById = new Map(packs.map((p) => [p.id, p]));
  const priced: PricedLine[] = [];
  const unpriced: Pack[] = [];
  let amountP = 0;
  let gstP = 0;
  const rates = new Map<number, number>();
  for (const line of lines) {
    const pack = packById.get(line.packId);
    const quantity = Math.floor(Number(line.quantity));
    if (!pack || !(quantity >= 1)) continue;
    const unit = prices.get(pack.id);
    if (unit === undefined) {
      unpriced.push(pack);
      continue;
    }
    const lineAmountP = toPaise(unit) * quantity;
    const pct = Number(pack.gst_pct);
    const lineGstP = Math.round((lineAmountP * pct) / 100);
    amountP += lineAmountP;
    gstP += lineGstP;
    rates.set(pct, (rates.get(pct) ?? 0) + lineGstP);
    priced.push({
      pack,
      quantity,
      unitPrice: toRupees(toPaise(unit)),
      amount: toRupees(lineAmountP),
      gstPct: pct,
      gst: toRupees(lineGstP),
      total: toRupees(lineAmountP + lineGstP),
    });
  }
  return {
    lines: priced,
    unpriced,
    amount: toRupees(amountP),
    gst: toRupees(gstP),
    total: toRupees(amountP + gstP),
    gstByRate: [...rates.entries()].sort((a, b) => a[0] - b[0]).map(([pct, g]) => ({ pct, gst: toRupees(g) })),
  };
}

/** "₹1,23,456.50" (Indian grouping, always two decimals). */
export const inr = (n: number): string =>
  `₹${Number(n).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** A price typed by the admin: a number ≥ 0 with at most two decimals, or null when not valid. */
export function parsePrice(text: string): number | null {
  const t = text.trim().replace(/,/g, '');
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return null;
  return Number(t);
}

/** Plain text of a calculation, to paste into WhatsApp or an email. */
export function calcText(dealerName: string, result: CalcResult): string {
  const rows = result.lines.map((l) => `${packLabel(l.pack)} × ${l.quantity}: ${inr(l.amount)} + GST ${num(l.gstPct)}% ${inr(l.gst)} = ${inr(l.total)}`);
  return [
    `Dealer: ${dealerName}`,
    ...rows,
    `Price before GST: ${inr(result.amount)}`,
    ...result.gstByRate.map((r) => `GST ${num(r.pct)}%: ${inr(r.gst)}`),
    `Total: ${inr(result.total)}`,
  ].join('\n');
}
