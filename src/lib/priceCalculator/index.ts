/**
 * KAN-139 / KAN-140: sales price calculator. One price per Wh (before GST) for LFP and one for NMC, the
 * same for every dealer, set by the admin; a fixed list of packs (voltage, Ah) per chemistry (database
 * tables sp_rates and sp_packs). Pack price = V × Ah × price per Wh. Money is worked in paise so totals
 * do not drift: pack price and GST are each rounded to the paisa.
 */

export type Chemistry = 'LFP' | 'NMC';
export const CHEMISTRIES: Chemistry[] = ['LFP', 'NMC'];

export interface Pack {
  id: string;
  chemistry: Chemistry;
  voltage_v: number;
  capacity_ah: number;
  active: boolean;
}

export interface Rate {
  chemistry: Chemistry;
  /** Rupees per Wh, before GST (up to 4 decimals). */
  rate_per_wh: number;
  gst_pct: number;
  updated_at: string;
}

export interface RateChange {
  id: string;
  chemistry: Chemistry;
  /** KAN-232: the warranty option a price change was for; null = a GST change. */
  warranty_id?: string | null;
  old_rate: number | null;
  new_rate: number | null;
  old_gst_pct: number | null;
  new_gst_pct: number | null;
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
  wh: number;
  ratePerWh: number;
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
  /** Lines whose chemistry has no rate yet (not counted in the totals). */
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

/** Energy in Wh (V × Ah), to two decimals (voltage and Ah have one decimal each). */
export const packWh = (p: Pick<Pack, 'voltage_v' | 'capacity_ah'>): number =>
  (Math.round(Number(p.voltage_v) * 10) * Math.round(Number(p.capacity_ah) * 10)) / 100;

/**
 * Price of one pack before GST: V × Ah × price per Wh, rounded to the paisa. Worked in whole numbers
 * (voltage and Ah have one decimal, the price four) so 51.2 V × 100 Ah × ₹11.9 is exact.
 */
export function packPrice(p: Pick<Pack, 'voltage_v' | 'capacity_ah'>, ratePerWh: number): number {
  const v10 = Math.round(Number(p.voltage_v) * 10);
  const ah10 = Math.round(Number(p.capacity_ah) * 10);
  const rate4 = Math.round(Number(ratePerWh) * 10000);
  // V × Ah × rate × 100 paise = (v10 × ah10 ÷ 100) × (rate4 ÷ 10000) × 100
  return toRupees(Math.round((v10 * ah10 * rate4) / 10000));
}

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

/** chemistry → rate. */
export const rateMap = (rates: Rate[]): Map<Chemistry, Rate> => new Map(rates.map((r) => [r.chemistry, { ...r, rate_per_wh: Number(r.rate_per_wh), gst_pct: Number(r.gst_pct) }]));

/** GST on an amount (rupees), rounded to paise. */
export const gstOn = (amount: number, pct: number): number => toRupees(Math.round((toPaise(amount) * Number(pct)) / 100));

/** Price the lines with the chemistry rates. Lines with a quantity below 1 are left out. */
export function calculate(lines: CalcLine[], packs: Pack[], rates: Map<Chemistry, Rate>): CalcResult {
  const packById = new Map(packs.map((p) => [p.id, p]));
  const priced: PricedLine[] = [];
  const unpriced: Pack[] = [];
  let amountP = 0;
  let gstP = 0;
  const gstRates = new Map<number, number>();
  for (const line of lines) {
    const pack = packById.get(line.packId);
    const quantity = Math.floor(Number(line.quantity));
    if (!pack || !(quantity >= 1)) continue;
    const rate = rates.get(pack.chemistry);
    if (!rate) {
      unpriced.push(pack);
      continue;
    }
    const unitP = toPaise(packPrice(pack, rate.rate_per_wh));
    const lineAmountP = unitP * quantity;
    const pct = Number(rate.gst_pct);
    const lineGstP = Math.round((lineAmountP * pct) / 100);
    amountP += lineAmountP;
    gstP += lineGstP;
    gstRates.set(pct, (gstRates.get(pct) ?? 0) + lineGstP);
    priced.push({
      pack,
      quantity,
      wh: packWh(pack),
      ratePerWh: Number(rate.rate_per_wh),
      unitPrice: toRupees(unitP),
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
    gstByRate: [...gstRates.entries()].sort((a, b) => a[0] - b[0]).map(([pct, g]) => ({ pct, gst: toRupees(g) })),
  };
}

/** "₹1,23,456.50" (Indian grouping, always two decimals). */
export const inr = (n: number): string =>
  `₹${Number(n).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** A price per Wh: "₹11.90", "₹12.3456" (two to four decimals). */
export const inrRate = (n: number): string =>
  `₹${Number(n).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 4 })}`;

/** "1,440" Wh (Indian grouping, up to two decimals). */
export const whText = (n: number): string => Number(n).toLocaleString('en-IN', { maximumFractionDigits: 2 });

/** A price per Wh typed by the admin: a number ≥ 0 with at most four decimals, or null when not valid. */
export function parseRate(text: string): number | null {
  const t = text.trim().replace(/,/g, '');
  if (!/^\d+(\.\d{1,4})?$/.test(t)) return null;
  return Number(t);
}

/** An amount typed by the admin: a number ≥ 0 with at most two decimals, or null when not valid. */
export function parsePrice(text: string): number | null {
  const t = text.trim().replace(/,/g, '');
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return null;
  return Number(t);
}

/** Plain text of a calculation, to paste into WhatsApp or an email. */
export function calcText(result: CalcResult, forWhom?: string): string {
  const rows = result.lines.map(
    (l) => `${packLabel(l.pack)} (${whText(l.wh)} Wh × ${inrRate(l.ratePerWh)}/Wh) × ${l.quantity}: ${inr(l.amount)} + GST ${num(l.gstPct)}% ${inr(l.gst)} = ${inr(l.total)}`
  );
  return [
    ...(forWhom?.trim() ? [`For: ${forWhom.trim()}`] : []),
    ...rows,
    `Price before GST: ${inr(result.amount)}`,
    ...result.gstByRate.map((r) => `GST ${num(r.pct)}%: ${inr(r.gst)}`),
    `Total: ${inr(result.total)}`,
  ].join('\n');
}

// ---- KAN-232: warranty options. The admin sets a price per Wh for each chemistry and warranty option
// (sp_warranties, sp_warranty_rates); GST % stays per chemistry (sp_rates). One option is the default: the Price
// calculator, pipeline estimates and orders placed without a warranty use it.

export interface Warranty {
  id: string;
  name: string;
  /** Length in months (optional). */
  months: number | null;
  /** Printed on the price list (optional). */
  terms: string | null;
  is_default: boolean;
  /** False = retired: kept on old price lists and orders, not offered any more. */
  active: boolean;
  seq: number;
  /** Price per Wh per chemistry with the chemistry's GST % (only chemistries with a price and a GST %). */
  rates: Rate[];
  /** KAN-272: packs the admin does not sell with this option (hidden only here). */
  hidden_pack_ids?: string[];
}

/** KAN-272: sold with this warranty option: in use, and not hidden for it. Without an option, every pack in use. */
export const isOffered = (p: Pick<Pack, 'id' | 'active'>, w: Pick<Warranty, 'hidden_pack_ids'> | null | undefined): boolean =>
  p.active && !(w?.hidden_pack_ids ?? []).includes(p.id);

/** KAN-272: why these packs cannot go with the warranty option, or null. Packs hidden for every option are not judged here. */
export function notSoldWith(packIds: string[], packs: Pack[], w: Pick<Warranty, 'name' | 'hidden_pack_ids'> | null | undefined): string | null {
  const hidden = new Set(w?.hidden_pack_ids ?? []);
  const out = sortPacks(packs.filter((p) => hidden.has(p.id) && packIds.includes(p.id)));
  if (!w || out.length === 0) return null;
  return `${out.map(packLabel).join(', ')} ${out.length === 1 ? 'is' : 'are'} not sold with ${w.name}: choose another battery or warranty.`;
}

/** Active options in the admin's order, the default first when the order is equal. */
export const offeredWarranties = (all: Warranty[]): Warranty[] =>
  all.filter((w) => w.active).sort((a, b) => a.seq - b.seq || Number(b.is_default) - Number(a.is_default) || a.name.localeCompare(b.name));

export const defaultWarranty = (all: Warranty[]): Warranty | null => all.find((w) => w.is_default) ?? offeredWarranties(all)[0] ?? null;

/** "36 months" / "3 years" / "1 year"; null without months. */
export function monthsText(months: number | null | undefined): string | null {
  const m = Number(months);
  if (!months || !(m > 0)) return null;
  if (m % 12 === 0) return m === 12 ? '1 year' : `${m / 12} years`;
  return m === 1 ? '1 month' : `${m} months`;
}

/** "3 years warranty (36 months)" style caption: the name, and the length when the name does not say it. */
export function warrantyText(w: Pick<Warranty, 'name' | 'months'>): string {
  const len = monthsText(w.months);
  return len && !w.name.toLowerCase().includes(len.toLowerCase()) ? `${w.name} (${len})` : w.name;
}

/** Combine warranty price rows with the GST % per chemistry; a chemistry without a GST % has no price. */
export function warrantyRates(rows: { chemistry: Chemistry; rate_per_wh: number; updated_at: string }[], gst: { chemistry: Chemistry; gst_pct: number }[]): Rate[] {
  const pct = new Map(gst.map((g) => [g.chemistry, Number(g.gst_pct)]));
  return rows.filter((r) => pct.has(r.chemistry)).map((r) => ({ chemistry: r.chemistry, rate_per_wh: Number(r.rate_per_wh), gst_pct: pct.get(r.chemistry) as number, updated_at: r.updated_at }));
}

export interface WarrantyDraft {
  name: string;
  months: string;
  terms: string;
}

/** Why a warranty option cannot be saved yet, or null. */
export function warrantyProblem(d: WarrantyDraft, others: Pick<Warranty, 'id' | 'name'>[], id?: string): string | null {
  const name = d.name.trim();
  if (!name) return 'Type a name such as "3 years".';
  if (name.length > 60) return 'Keep the name to 60 characters.';
  if (others.some((o) => o.id !== id && o.name.trim().toLowerCase() === name.toLowerCase())) return `"${name}" is already in the list.`;
  if (d.months.trim() !== '') {
    const m = Number(d.months.trim());
    if (!Number.isInteger(m) || m < 1 || m > 240) return 'Months: a whole number from 1 to 240, or leave it empty.';
  }
  if (d.terms.length > 600) return 'Keep the terms to 600 characters.';
  return null;
}

export const cleanWarranty = (d: WarrantyDraft) => ({
  name: d.name.trim(),
  months: d.months.trim() === '' ? null : Number(d.months.trim()),
  terms: d.terms.trim() === '' ? null : d.terms.trim(),
});
