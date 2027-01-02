import { describe, expect, it } from 'vitest';
import {
  calcText,
  calculate,
  capacitiesFor,
  findPack,
  gstOn,
  inr,
  inrRate,
  packLabel,
  packPrice,
  packWh,
  parsePrice,
  parseRate,
  rateMap,
  sortPacks,
  voltagesFor,
  whText,
} from '../../src/lib/priceCalculator/index.ts';
import type { Pack, Rate } from '../../src/lib/priceCalculator/index.ts';

const pack = (id: string, chemistry: 'LFP' | 'NMC', voltage_v: number, capacity_ah: number, active = true): Pack => ({ id, chemistry, voltage_v, capacity_ah, active });

const packs: Pack[] = [
  pack('p1', 'LFP', 48, 30),
  pack('p2', 'LFP', 48, 24),
  pack('p3', 'LFP', 60, 30),
  pack('p4', 'NMC', 60, 24),
  pack('p5', 'LFP', 51.2, 100),
  pack('p6', 'LFP', 72, 40, false),
  pack('p7', 'NMC', 48, 30),
];
// The admin's prices on 15 Dec 2026 (KAN-140): LFP ₹11.9 per Wh, NMC ₹12.9 per Wh.
const rates: Rate[] = [
  { chemistry: 'LFP', rate_per_wh: 11.9, gst_pct: 18, updated_at: '' },
  { chemistry: 'NMC', rate_per_wh: 12.9, gst_pct: 18, updated_at: '' },
];

describe('pack lists', () => {
  it('keeps voltages and capacities of each chemistry apart (active packs only)', () => {
    expect(voltagesFor(packs, 'LFP')).toEqual([48, 51.2, 60]);
    expect(voltagesFor(packs, 'NMC')).toEqual([48, 60]);
    expect(capacitiesFor(packs, 'LFP', 48)).toEqual([24, 30]);
    expect(capacitiesFor(packs, 'NMC', 48)).toEqual([30]);
    expect(capacitiesFor(packs, 'LFP', 72)).toEqual([]);
  });
  it('finds a pack and names it', () => {
    expect(findPack(packs, 'LFP', 48, 30)?.id).toBe('p1');
    expect(findPack(packs, 'NMC', 48, 30)?.id).toBe('p7');
    expect(findPack(packs, 'LFP', 72, 40)).toBeNull();
    expect(packLabel(packs[4])).toBe('LFP 51.2 V 100 Ah');
  });
  it('works out Wh as V × Ah', () => {
    expect(packWh(packs[0])).toBe(1440);
    expect(packWh(packs[4])).toBe(5120);
    expect(packWh({ voltage_v: 51.2, capacity_ah: 10.5 })).toBe(537.6);
    expect(whText(5120)).toBe('5,120');
  });
  it('sorts LFP before NMC, then by voltage and capacity', () => {
    expect(sortPacks(packs).map((p) => p.id)).toEqual(['p2', 'p1', 'p5', 'p3', 'p6', 'p7', 'p4']);
  });
});

describe('pack price = V × Ah × price per Wh', () => {
  it('uses the price per Wh directly', () => {
    expect(packPrice({ voltage_v: 48, capacity_ah: 30 }, 11.9)).toBe(17136); // 1,440 Wh × 11.9
    expect(packPrice({ voltage_v: 48, capacity_ah: 30 }, 12.9)).toBe(18576);
    expect(packPrice({ voltage_v: 51.2, capacity_ah: 100 }, 11.9)).toBe(60928); // exact, no float drift
  });
  it('takes up to four decimals and rounds to the paisa', () => {
    expect(packPrice({ voltage_v: 48, capacity_ah: 30 }, 12.3456)).toBe(17777.66); // 17777.664
    expect(packPrice({ voltage_v: 51.2, capacity_ah: 10.5 }, 11.9)).toBe(6397.44); // 537.6 Wh
  });
});

describe('calculate', () => {
  it('prices with the chemistry price per Wh and adds 18% GST', () => {
    const r = calculate([{ packId: 'p1', quantity: 2 }], packs, rateMap(rates));
    expect(r.lines[0].wh).toBe(1440);
    expect(r.lines[0].unitPrice).toBe(17136);
    expect(r.amount).toBe(34272);
    expect(r.gst).toBe(6168.96);
    expect(r.total).toBe(40440.96);
  });
  it('uses the NMC price for NMC packs of the same size', () => {
    const r = calculate([{ packId: 'p1', quantity: 1 }, { packId: 'p7', quantity: 1 }], packs, rateMap(rates));
    expect(r.lines.map((l) => l.unitPrice)).toEqual([17136, 18576]);
    expect(r.amount).toBe(35712);
    expect(r.gst).toBe(6428.16);
    expect(r.total).toBe(42140.16);
  });
  it('groups GST by rate', () => {
    const r = calculate([{ packId: 'p1', quantity: 1 }, { packId: 'p7', quantity: 1 }], packs, rateMap([rates[0], { ...rates[1], gst_pct: 5 }]));
    expect(r.gstByRate).toEqual([
      { pct: 5, gst: 928.8 },
      { pct: 18, gst: 3084.48 },
    ]);
  });
  it('keeps packs of a chemistry without a price out of the totals', () => {
    const r = calculate([{ packId: 'p1', quantity: 1 }, { packId: 'p4', quantity: 1 }], packs, rateMap([rates[0]]));
    expect(r.lines).toHaveLength(1);
    expect(r.unpriced.map((p) => p.id)).toEqual(['p4']);
    expect(r.total).toBe(20220.48);
  });
  it('ignores quantities below 1 and unknown packs', () => {
    const r = calculate([{ packId: 'p1', quantity: 0 }, { packId: 'nope', quantity: 1 }], packs, rateMap(rates));
    expect(r.lines).toHaveLength(0);
    expect(r.total).toBe(0);
  });
  it('rounds GST to paise', () => {
    expect(gstOn(0.05, 18)).toBe(0.01);
  });
});

describe('text and input', () => {
  it('formats rupees and prices per Wh', () => {
    expect(inr(123456.5)).toBe('₹1,23,456.50');
    expect(inrRate(11.9)).toBe('₹11.90');
    expect(inrRate(12.3456)).toBe('₹12.3456');
  });
  it('reads a price per Wh with up to four decimals', () => {
    expect(parseRate('11.9')).toBe(11.9);
    expect(parseRate(' 12.3456 ')).toBe(12.3456);
    expect(parseRate('12.34567')).toBeNull();
    expect(parseRate('-1')).toBeNull();
    expect(parseRate('')).toBeNull();
  });
  it('reads an amount with up to two decimals', () => {
    expect(parsePrice(' 16,000.50 ')).toBe(16000.5);
    expect(parsePrice('12.345')).toBeNull();
  });
  it('writes a calculation as text', () => {
    const r = calculate([{ packId: 'p1', quantity: 2 }], packs, rateMap(rates));
    expect(calcText(r, 'Sri Balaji EV')).toBe(
      [
        'For: Sri Balaji EV',
        'LFP 48 V 30 Ah (1,440 Wh × ₹11.90/Wh) × 2: ₹34,272.00 + GST 18% ₹6,168.96 = ₹40,440.96',
        'Price before GST: ₹34,272.00',
        'GST 18%: ₹6,168.96',
        'Total: ₹40,440.96',
      ].join('\n')
    );
    expect(calcText(r).startsWith('LFP')).toBe(true);
  });
});

describe('KAN-232: warranty options', () => {
  it('names, lengths, the default and prices with GST', async () => {
    const m = await import('../../src/lib/priceCalculator/index.ts');
    expect([m.monthsText(36), m.monthsText(12), m.monthsText(18), m.monthsText(null)]).toEqual(['3 years', '1 year', '18 months', null]);
    expect(m.warrantyText({ name: '3 years', months: 36 })).toBe('3 years');
    expect(m.warrantyText({ name: 'Premium', months: 60 })).toBe('Premium (5 years)');
    const w = (id: string, seq: number, extra: object = {}) => ({ id, name: id, months: null, terms: null, is_default: false, active: true, seq, rates: [], ...extra });
    const all = [w('b', 20), w('a', 10, { active: false }), w('c', 20, { is_default: true })];
    expect(m.offeredWarranties(all).map((x) => x.id)).toEqual(['c', 'b']);
    expect(m.defaultWarranty(all)?.id).toBe('c');
    expect(m.warrantyRates([{ chemistry: 'LFP', rate_per_wh: 12.5, updated_at: 't' }, { chemistry: 'NMC', rate_per_wh: 13, updated_at: 't' }], [{ chemistry: 'LFP', gst_pct: 18 }])).toEqual([{ chemistry: 'LFP', rate_per_wh: 12.5, gst_pct: 18, updated_at: 't' }]);
  });
  it('checks a warranty option before saving', async () => {
    const m = await import('../../src/lib/priceCalculator/index.ts');
    const others = [{ id: 'w1', name: '3 years' }];
    expect(m.warrantyProblem({ name: ' ', months: '', terms: '' }, others)).toMatch(/name/);
    expect(m.warrantyProblem({ name: '3 YEARS', months: '', terms: '' }, others)).toMatch(/already/);
    expect(m.warrantyProblem({ name: '3 years', months: '36', terms: '' }, others, 'w1')).toBeNull();
    expect(m.warrantyProblem({ name: '5 years', months: '500', terms: '' }, others)).toMatch(/240/);
    expect(m.cleanWarranty({ name: ' 5 years ', months: '60', terms: ' ' })).toEqual({ name: '5 years', months: 60, terms: null });
  });
});

describe('KAN-272: packs hidden for chosen warranty options', () => {
  const w5 = { name: '5 years', hidden_pack_ids: ['p1', 'p2', 'p6'] };
  it('offers a pack with the other options only; a pack hidden for all is never offered', async () => {
    const { isOffered } = await import('../../src/lib/priceCalculator/index.ts');
    expect(packs.filter((p) => isOffered(p, w5)).map((p) => p.id)).toEqual(['p3', 'p4', 'p5', 'p7']);
    expect(packs.filter((p) => isOffered(p, { hidden_pack_ids: [] })).map((p) => p.id)).toEqual(['p1', 'p2', 'p3', 'p4', 'p5', 'p7']);
    expect(isOffered(packs[0], null)).toBe(true);
    expect(isOffered(packs[5], {})).toBe(false);
  });
  it('names the packs that are not sold with the option', async () => {
    const { notSoldWith } = await import('../../src/lib/priceCalculator/index.ts');
    expect(notSoldWith(['p1', 'p2', 'p3', ''], packs, w5)).toBe('LFP 48 V 24 Ah, LFP 48 V 30 Ah are not sold with 5 years: choose another battery or warranty.');
    expect(notSoldWith(['p3'], packs, w5)).toBeNull();
    expect(notSoldWith(['p1'], packs, null)).toBeNull();
  });
});
