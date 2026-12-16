import { describe, expect, it } from 'vitest';
import type { Pack, Rate } from '../../src/lib/priceCalculator/index.ts';
import type { LeadNeed } from '../../src/lib/salesLeads/needs.ts';
import {
  DEFAULT_CHANCES,
  chanceMap,
  cleanNeed,
  cleanStatus,
  firstOfMonth,
  leadTotals,
  monthOf,
  needFigures,
  needProblem,
  parseOneDecimal,
  statusProblem,
  suggestPacks,
  weighted,
} from '../../src/lib/salesLeads/needs.ts';

const pack = (id: string, chemistry: 'LFP' | 'NMC', voltage_v: number, capacity_ah: number, active = true): Pack => ({ id, chemistry, voltage_v, capacity_ah, active });
const packs: Pack[] = [
  pack('l48-30', 'LFP', 48, 30),
  pack('l51-32', 'LFP', 51.2, 32),
  pack('l51-40', 'LFP', 51.2, 40),
  pack('l72-40', 'LFP', 72, 40),
  pack('l48-24', 'LFP', 48, 24),
  pack('n48-26', 'NMC', 48, 26),
  pack('n48-35', 'NMC', 48, 35, false),
];
const rates: Rate[] = [
  { chemistry: 'LFP', rate_per_wh: 11.9, gst_pct: 18, updated_at: '' },
  { chemistry: 'NMC', rate_per_wh: 12.9, gst_pct: 18, updated_at: '' },
];
const need = (over: Partial<LeadNeed>): LeadNeed => ({ id: 'n', lead_id: 'l', voltage_v: 48, capacity_ah: 31.5, quantity: 20, chemistry: null, use_for: null, pack_id: null, created_at: '', ...over });

describe('need lines as the customer says them', () => {
  it('reads V and Ah with one decimal', () => {
    expect(parseOneDecimal('48')).toBe(48);
    expect(parseOneDecimal(' 31.5 ')).toBe(31.5);
    expect(parseOneDecimal('31.55')).toBeNull();
    expect(parseOneDecimal('0')).toBeNull();
    expect(parseOneDecimal('48V')).toBeNull();
  });
  it('needs V, Ah and a whole quantity', () => {
    const ok = { voltage: '48', ah: '31.5', quantity: '20', chemistry: '' as const, use: '' };
    expect(needProblem(ok)).toBeNull();
    expect(needProblem({ ...ok, voltage: '' })).toMatch(/voltage/);
    expect(needProblem({ ...ok, ah: 'abc' })).toMatch(/Ah/);
    expect(needProblem({ ...ok, quantity: '2.5' })).toMatch(/how many/);
    expect(needProblem({ ...ok, quantity: '0' })).toMatch(/how many/);
    expect(needProblem({ ...ok, use: 'x'.repeat(81) })).toMatch(/80/);
    expect(cleanNeed({ ...ok, chemistry: 'LFP', use: ' e-rickshaw ' })).toEqual({ voltage_v: 48, capacity_ah: 31.5, quantity: 20, chemistry: 'LFP', use_for: 'e-rickshaw' });
    expect(cleanNeed(ok).chemistry).toBeNull();
  });
});

describe('kWh and expected revenue', () => {
  it('uses the customer spec until a pack is chosen', () => {
    const f = needFigures(need({ chemistry: 'LFP' }), packs, rates);
    expect(f.kwh).toBe(30.24);
    expect(f.kwhEach).toBe(1.512);
    expect(f.revenue).toBe(359856); // 1512 Wh x 11.9 = 17992.80 x 20
  });
  it('uses our pack once matched (51.2 V 32 Ah instead of 48 V 31.5 Ah)', () => {
    const f = needFigures(need({ pack_id: 'l51-32' }), packs, rates);
    expect(f.pack?.id).toBe('l51-32');
    expect(f.chemistry).toBe('LFP');
    expect(f.kwh).toBe(32.768);
    expect(f.revenue).toBe(389939.2); // 1638.4 Wh x 11.9 = 19496.96 x 20
  });
  it('has no revenue while the chemistry is unknown', () => {
    expect(needFigures(need({}), packs, rates).revenue).toBeNull();
    expect(needFigures(need({ chemistry: 'NMC' }), packs, []).revenue).toBeNull();
  });
  it('adds the lines of a lead', () => {
    const t = leadTotals([need({ chemistry: 'LFP' }), need({ pack_id: 'n48-26', quantity: 2 }), need({ voltage_v: 60, capacity_ah: 30, quantity: 1 })], packs, rates);
    expect(t.kwh).toBe(34.536); // 30.24 + 2.496 + 1.8, exact
    expect(t.revenue).toBe(359856 + 32198.4); // NMC 1248 Wh x 12.9 = 16099.20 x 2
    expect(t.unpriced).toBe(1);
    expect(t.lines).toBe(3);
    expect(leadTotals([], packs, rates)).toEqual({ kwh: 0, revenue: 0, unpriced: 0, lines: 0 });
  });
});

describe('our nearest packs', () => {
  it('same chemistry, voltage within 12 %, nearest energy first (below the need counts a little further)', () => {
    // need 1512 Wh: 51.2x32 = 1638.4 (+8 %), 48x30 = 1440 (-5 % +10), 48x24 = 1152 (-24 % +10), 51.2x40 = 2048 (+35 %)
    expect(suggestPacks(need({ chemistry: 'LFP' }), packs).map((p) => p.id)).toEqual(['l51-32', 'l48-30', 'l48-24']);
  });
  it('leaves out packs under half or over double the need', () => {
    expect(suggestPacks(need({ chemistry: 'LFP', capacity_ah: 10 }), packs).map((p) => p.id)).toEqual([]);
    expect(suggestPacks(need({ chemistry: 'LFP', capacity_ah: 60 }), packs).map((p) => p.id)).toEqual(['l51-40', 'l51-32', 'l48-30']); // 1440 Wh is exactly half of 2880: kept
  });
  it('any chemistry when not said; never inactive packs', () => {
    const ids = suggestPacks(need({ capacity_ah: 26 }), packs, 10).map((p) => p.id);
    expect(ids[0]).toBe('n48-26');
    expect(ids).not.toContain('n48-35');
    expect(ids).not.toContain('l72-40');
  });
  it('none when nothing is near', () => {
    expect(suggestPacks(need({ voltage_v: 24 }), packs)).toEqual([]);
  });
});

describe('stage, chance, close month', () => {
  it('chances default 10 / 40 / 70 / 100 / 0, the admin may change them', () => {
    expect(chanceMap([])).toEqual(DEFAULT_CHANCES);
    expect(chanceMap([{ stage: 'lead', chance_pct: 15, updated_at: '' }]).lead).toBe(15);
    expect(weighted(30.24, 'negotiation', DEFAULT_CHANCES)).toBe(21.168);
    expect(weighted(30.24, 'lost', DEFAULT_CHANCES)).toBe(0);
  });
  it('lost needs a reason; reason dropped when not lost', () => {
    const s = { lead_type: 'end_customer' as const, stage: 'lost' as const, lost_reason: ' ', month: '' };
    expect(statusProblem(s)).toMatch(/why/);
    expect(statusProblem({ ...s, lost_reason: 'Price' })).toBeNull();
    expect(cleanStatus({ ...s, stage: 'prospect', lost_reason: 'Price', month: '2027-01' })).toEqual({ lead_type: 'end_customer', stage: 'prospect', lost_reason: null, expected_close: '2027-01-01' });
  });
  it('close month is the first of the month', () => {
    expect(firstOfMonth('2027-02')).toBe('2027-02-01');
    expect(firstOfMonth('2027-13')).toBeNull();
    expect(monthOf('2027-02-01')).toBe('2027-02');
    expect(monthOf(null)).toBe('');
  });
});
