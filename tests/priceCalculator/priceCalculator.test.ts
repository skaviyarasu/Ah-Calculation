import { describe, expect, it } from 'vitest';
import {
  calcText,
  calculate,
  capacitiesFor,
  findPack,
  gstOn,
  inr,
  packKwh,
  packLabel,
  packPrice,
  parsePrice,
  rateMap,
  sortPacks,
  voltagesFor,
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
const rates: Rate[] = [
  { chemistry: 'LFP', rate_per_kwh: 16000, gst_pct: 18, updated_at: '' },
  { chemistry: 'NMC', rate_per_kwh: 18333.33, gst_pct: 18, updated_at: '' },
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
    expect(packKwh(packs[4])).toBe(5.12);
  });
  it('sorts LFP before NMC, then by voltage and capacity', () => {
    expect(sortPacks(packs).map((p) => p.id)).toEqual(['p2', 'p1', 'p5', 'p3', 'p6', 'p7', 'p4']);
  });
});

describe('pack price from the rate per kWh', () => {
  it('is V × Ah ÷ 1000 × rate', () => {
    expect(packPrice({ voltage_v: 48, capacity_ah: 30 }, 16000)).toBe(23040); // 1.44 kWh
    expect(packPrice({ voltage_v: 51.2, capacity_ah: 100 }, 15500)).toBe(79360); // 5.12 kWh, exact
    expect(packPrice({ voltage_v: 60, capacity_ah: 24 }, 18333.33)).toBe(26400); // 1.44 × 18333.33 = 26399.9952 → 26400.00
  });
  it('rounds to the paisa', () => {
    expect(packPrice({ voltage_v: 48, capacity_ah: 30 }, 15555.55)).toBe(22399.99); // 1.44 × 15555.55 = 22399.992
  });
});

describe('calculate', () => {
  it('prices with the chemistry rate and adds 18% GST', () => {
    const r = calculate([{ packId: 'p1', quantity: 2 }], packs, rateMap(rates));
    expect(r.lines[0].unitPrice).toBe(23040);
    expect(r.amount).toBe(46080);
    expect(r.gst).toBe(8294.4);
    expect(r.total).toBe(54374.4);
  });
  it('uses the NMC rate for NMC packs of the same size', () => {
    const r = calculate([{ packId: 'p1', quantity: 1 }, { packId: 'p7', quantity: 1 }], packs, rateMap(rates));
    expect(r.lines.map((l) => l.unitPrice)).toEqual([23040, 26400]);
    expect(r.amount).toBe(49440);
    expect(r.gst).toBe(8899.2);
    expect(r.total).toBe(58339.2);
  });
  it('groups GST by rate', () => {
    const r = calculate(
      [{ packId: 'p1', quantity: 1 }, { packId: 'p7', quantity: 1 }],
      packs,
      rateMap([rates[0], { ...rates[1], gst_pct: 5 }])
    );
    expect(r.gstByRate).toEqual([
      { pct: 5, gst: 1320 },
      { pct: 18, gst: 4147.2 },
    ]);
  });
  it('keeps packs of a chemistry without a rate out of the totals', () => {
    const r = calculate([{ packId: 'p1', quantity: 1 }, { packId: 'p4', quantity: 1 }], packs, rateMap([rates[0]]));
    expect(r.lines).toHaveLength(1);
    expect(r.unpriced.map((p) => p.id)).toEqual(['p4']);
    expect(r.total).toBe(27187.2);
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
  it('formats rupees in Indian grouping', () => {
    expect(inr(123456.5)).toBe('₹1,23,456.50');
  });
  it('reads an admin amount', () => {
    expect(parsePrice('16000')).toBe(16000);
    expect(parsePrice(' 16,000.50 ')).toBe(16000.5);
    expect(parsePrice('-1')).toBeNull();
    expect(parsePrice('12.345')).toBeNull();
    expect(parsePrice('')).toBeNull();
  });
  it('writes a calculation as text', () => {
    const r = calculate([{ packId: 'p1', quantity: 2 }], packs, rateMap(rates));
    expect(calcText(r, 'Sri Balaji EV')).toBe(
      [
        'For: Sri Balaji EV',
        'LFP 48 V 30 Ah (1.44 kWh × ₹16,000.00/kWh) × 2: ₹46,080.00 + GST 18% ₹8,294.40 = ₹54,374.40',
        'Price before GST: ₹46,080.00',
        'GST 18%: ₹8,294.40',
        'Total: ₹54,374.40',
      ].join('\n')
    );
    expect(calcText(r).startsWith('LFP')).toBe(true);
  });
});
