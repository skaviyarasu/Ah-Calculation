/**
 * KAN-144: what a lead asks for, in kWh. The customer says it their way ("48 V 31.5 Ah, 20 pieces"); the
 * salesperson records it as a need line and the app converts it to kWh (48 × 31.5 / 1000 × 20 = 30.24 kWh).
 * Once a line is matched to one of our packs, kWh and price come from our pack (51.2 V instead of 48 V).
 * Expected revenue (before GST) = pack price from the price per Wh × quantity. A lead also has a type (end
 * customer, or dealer whose quantity is per month), a stage with a chance of closing, and an expected close month.
 */
import { englishProblem } from '../speech/script.ts';
import { kwh, sumKwh, wh } from '../energy/index.ts';
import type { Chemistry, Pack, Rate } from '../priceCalculator/index.ts';
import { packPrice } from '../priceCalculator/index.ts';

export type LeadType = 'end_customer' | 'dealer';
export type Stage = 'lead' | 'prospect' | 'negotiation' | 'customer' | 'lost';

export const LEAD_TYPES: { id: LeadType; label: string }[] = [
  { id: 'end_customer', label: 'End customer' },
  { id: 'dealer', label: 'Dealer' },
];

export const STAGES: { id: Stage; label: string; hint: string }[] = [
  { id: 'lead', label: 'Lead', hint: 'Contact only' },
  { id: 'prospect', label: 'Prospect', hint: 'Need confirmed, price list sent' },
  { id: 'negotiation', label: 'Negotiation', hint: 'Discussing price or terms' },
  { id: 'customer', label: 'Customer', hint: 'Order won' },
  { id: 'lost', label: 'Lost', hint: 'Not buying, with a reason' },
];

export const stageLabel = (s: Stage): string => STAGES.find((x) => x.id === s)?.label ?? s;
export const leadTypeLabel = (t: LeadType): string => LEAD_TYPES.find((x) => x.id === t)?.label ?? t;

/** Chance of closing (%) per stage until the admin changes it (table sp_stage_chances). */
export const DEFAULT_CHANCES: Record<Stage, number> = { lead: 10, prospect: 40, negotiation: 70, customer: 100, lost: 0 };

export interface StageChance {
  stage: Stage;
  chance_pct: number;
  updated_at: string;
}

export type Chances = Record<Stage, number>;

/** stage → chance %, the defaults for any stage not in the table. */
export const chanceMap = (rows: StageChance[]): Chances => {
  const m = { ...DEFAULT_CHANCES };
  for (const r of rows) if (r.stage in m) m[r.stage] = Number(r.chance_pct);
  return m;
};

/** A need line as stored (table sp_lead_needs). */
export interface LeadNeed {
  id: string;
  lead_id: string;
  voltage_v: number;
  capacity_ah: number;
  /** Pieces; per month for a dealer. */
  quantity: number;
  chemistry: Chemistry | null;
  use_for: string | null;
  /** Our pack matched to this need. */
  pack_id: string | null;
  created_at: string;
}

/** A need line as typed. */
export interface NeedInput {
  voltage: string;
  ah: string;
  quantity: string;
  chemistry: '' | Chemistry;
  use: string;
}

export const EMPTY_NEED: NeedInput = { voltage: '', ah: '', quantity: '', chemistry: '', use: '' };

/** A positive number with at most one decimal ("48", "31.5"), or null. */
export function parseOneDecimal(text: string): number | null {
  const t = String(text ?? '').trim().replace(/,/g, '');
  if (!/^\d+(\.\d)?$/.test(t)) return null;
  const n = Number(t);
  return n > 0 ? n : null;
}

/** What is wrong with a need line as typed, or null when it can be saved. */
export function needProblem(input: NeedInput): string | null {
  const v = parseOneDecimal(input.voltage);
  if (v === null || v > 2000) return 'Type the voltage the customer asks for, for example 48 or 51.2.';
  const ah = parseOneDecimal(input.ah);
  if (ah === null || ah > 100000) return 'Type the Ah the customer asks for, for example 31.5.';
  const q = String(input.quantity ?? '').trim();
  if (!/^\d+$/.test(q) || Number(q) < 1 || Number(q) > 1000000) return 'Type how many batteries (a whole number, 1 or more).';
  if (input.use.trim().length > 80) return 'The use is longer than 80 letters.';
  if (englishProblem(input.use, 'what it is used for')) return englishProblem(input.use, 'what it is used for');
  return null;
}

/** A need line ready to save. Call after needProblem. */
export const cleanNeed = (input: NeedInput) => ({
  voltage_v: parseOneDecimal(input.voltage) as number,
  capacity_ah: parseOneDecimal(input.ah) as number,
  quantity: Number(input.quantity.trim()),
  chemistry: input.chemistry || null,
  use_for: input.use.trim() || null,
});

export type NeedRow = ReturnType<typeof cleanNeed>;

export interface NeedFigures {
  /** Our pack matched to the need (null = the customer's own spec counts). */
  pack: Pack | null;
  chemistry: Chemistry | null;
  /** Voltage and Ah that count: our pack's once matched, else the customer's. */
  voltage: number;
  ah: number;
  quantity: number;
  /** kWh of one battery and of the whole line. */
  kwhEach: number;
  kwh: number;
  /** Price before GST of the whole line, or null when the chemistry or its price per Wh is not known. */
  revenue: number | null;
}

/** kWh and expected revenue of one need line. */
export function needFigures(need: LeadNeed, packs: Pack[], rates: Rate[]): NeedFigures {
  const pack = need.pack_id ? packs.find((p) => p.id === need.pack_id) ?? null : null;
  const chemistry = pack?.chemistry ?? need.chemistry ?? null;
  const voltage = Number(pack?.voltage_v ?? need.voltage_v);
  const ah = Number(pack?.capacity_ah ?? need.capacity_ah);
  const quantity = Number(need.quantity);
  const rate = chemistry ? rates.find((r) => r.chemistry === chemistry) : undefined;
  const revenue = rate ? Math.round(packPrice({ voltage_v: voltage, capacity_ah: ah }, Number(rate.rate_per_wh)) * 100 * quantity) / 100 : null;
  return { pack, chemistry, voltage, ah, quantity, kwhEach: kwh(voltage, ah), kwh: kwh(voltage, ah, quantity), revenue };
}

export interface LeadTotals {
  kwh: number;
  /** Expected revenue before GST of the lines with a known price. */
  revenue: number;
  /** Lines without a price (chemistry not known yet, or no price per Wh). */
  unpriced: number;
  lines: number;
}

/** kWh and expected revenue of all of a lead's need lines. */
export function leadTotals(needs: LeadNeed[], packs: Pack[], rates: Rate[]): LeadTotals {
  const figs = needs.map((n) => needFigures(n, packs, rates));
  return {
    kwh: sumKwh(figs.map((f) => f.kwh)),
    revenue: Math.round(figs.reduce((a, f) => a + Math.round((f.revenue ?? 0) * 100), 0)) / 100,
    unpriced: figs.filter((f) => f.revenue === null).length,
    lines: figs.length,
  };
}

/** kWh weighted by the stage's chance of closing. */
export const weighted = (value: number, stage: Stage, chances: Chances): number => Math.round(value * (chances[stage] ?? 0) * 1000) / 100000;

/**
 * Our packs closest to a need, best first: the same chemistry when the customer named one, a voltage within
 * 12% of what they asked (48 V → 51.2 V), and energy (Wh) nearest the need, a pack below the need counting
 * as a little further than one above it. Packs under half or over double the need are left out. At most `limit`.
 */
export function suggestPacks(need: Pick<LeadNeed, 'voltage_v' | 'capacity_ah' | 'chemistry'>, packs: Pack[], limit = 3): Pack[] {
  const v = Number(need.voltage_v);
  const want = wh(v, Number(need.capacity_ah));
  const distance = (p: Pack) => {
    const have = wh(Number(p.voltage_v), Number(p.capacity_ah));
    return Math.abs(have - want) / want + (have < want ? 0.1 : 0);
  };
  return packs
    .filter((p) => p.active && (!need.chemistry || p.chemistry === need.chemistry) && Math.abs(Number(p.voltage_v) - v) / v <= 0.12)
    .filter((p) => {
      const have = wh(Number(p.voltage_v), Number(p.capacity_ah));
      return have >= want / 2 && have <= want * 2;
    })
    .map((p) => ({ p, d: distance(p) }))
    .sort((a, b) => a.d - b.d)
    .slice(0, limit)
    .map((x) => x.p);
}

/** "2027-01" for an expected close date "2027-01-01"; "" when none. */
export const monthOf = (date: string | null | undefined): string => (date ? date.slice(0, 7) : '');
/** "2027-01-01" for a month "2027-01"; null when empty or not a month. */
export const firstOfMonth = (month: string): string | null => (/^\d{4}-(0[1-9]|1[0-2])$/.test(month.trim()) ? `${month.trim()}-01` : null);
/** "Jan 2027". */
export const monthText = (date: string): string =>
  new Date(Number(date.slice(0, 4)), Number(date.slice(5, 7)) - 1, 1).toLocaleDateString('en-IN', { month: 'short', year: 'numeric' });

/** A lead's type, stage, lost reason and expected close month as the form holds them. */
export interface StatusInput {
  lead_type: LeadType;
  stage: Stage;
  lost_reason: string;
  /** "2027-01" or "". */
  month: string;
}

/** What is wrong with the status as typed, or null. */
export function statusProblem(s: StatusInput): string | null {
  if (s.stage === 'lost' && !s.lost_reason.trim()) return 'Type why the lead was lost (price, competitor, no budget…).';
  if (s.lost_reason.trim().length > 300) return 'The reason is longer than 300 letters.';
  if (s.stage === 'lost' && englishProblem(s.lost_reason, 'the lost reason')) return englishProblem(s.lost_reason, 'the lost reason');
  if (s.month && !firstOfMonth(s.month)) return 'Choose the month the order is expected.';
  return null;
}

/** The status ready to save. Call after statusProblem. */
export const cleanStatus = (s: StatusInput) => ({
  lead_type: s.lead_type,
  stage: s.stage,
  lost_reason: s.stage === 'lost' ? s.lost_reason.trim() : null,
  expected_close: s.month ? firstOfMonth(s.month) : null,
});

export type StatusRow = ReturnType<typeof cleanStatus>;
