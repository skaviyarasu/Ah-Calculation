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
  parsePrice,
  priceMap,
  sortPacks,
  voltagesFor,
} from '../../src/lib/priceCalculator/index.ts';
import type { DealerPrice, Pack } from '../../src/lib/priceCalculator/index.ts';

const pack = (id: string, chemistry: 'LFP' | 'NMC', voltage_v: number, capacity_ah: number, extra: Partial<Pack> = {}): Pack => ({
  id,
  chemistry,
  voltage_v,
  capacity_ah,
  gst_pct: 18,
  active: true,
  ...extra,
});

const packs: Pack[] = [
  pack('p1', 'LFP', 48, 30),
  pack('p2', 'LFP', 48, 24),
  pack('p3', 'LFP', 60, 30),
  pack('p4', 'NMC', 60, 24),
  pack('p5', 'LFP', 51.2, 100),
  pack('p6', 'LFP', 72, 40, { active: false }),
];
const prices: DealerPrice[] = [
  { dealer_id: 'd1', pack_id: 'p1', price: 25000, updated_at: '' },
  { dealer_id: 'd1', pack_id: 'p4', price: 19999.99, updated_at: '' },
  { dealer_id: 'd2', pack_id: 'p1', price: 26500, updated_at: '' },
];

describe('pack lists', () => {
  it('lists voltages and capacities of active packs, low to high', () => {
    expect(voltagesFor(packs, 'LFP')).toEqual([48, 51.2, 60]);
    expect(voltagesFor(packs, 'NMC')).toEqual([60]);
    expect(capacitiesFor(packs, 'LFP', 48)).toEqual([24, 30]);
    expect(capacitiesFor(packs, 'LFP', 72)).toEqual([]);
  });
  it('finds a pack and names it', () => {
    expect(findPack(packs, 'LFP', 48, 30)?.id).toBe('p1');
    expect(findPack(packs, 'LFP', 72, 40)).toBeNull();
    expect(packLabel(packs[4])).toBe('LFP 51.2 V 100 Ah');
    expect(packKwh(packs[4])).toBe(5.12);
  });
  it('sorts LFP before NMC, then by voltage and capacity', () => {
    expect(sortPacks(packs).map((p) => p.id)).toEqual(['p2', 'p1', 'p5', 'p3', 'p6', 'p4']);
  });
});

describe('calculate', () => {
  it('uses the chosen dealer price and adds 18% GST', () => {
    const r = calculate([{ packId: 'p1', quantity: 2 }], packs, priceMap(prices, 'd1'));
    expect(r.amount).toBe(50000);
    expect(r.gst).toBe(9000);
    expect(r.total).toBe(59000);
    expect(calculate([{ packId: 'p1', quantity: 2 }], packs, priceMap(prices, 'd2')).total).toBe(62540);
  });
  it('rounds GST to paise per line', () => {
    const r = calculate([{ packId: 'p4', quantity: 3 }], packs, priceMap(prices, 'd1'));
    expect(r.amount).toBe(59999.97);
    expect(r.gst).toBe(10799.99); // 10799.9946 -> 10799.99
    expect(r.total).toBe(70799.96);
    expect(gstOn(0.05, 18)).toBe(0.01);
  });
  it('adds several lines and groups GST by rate', () => {
    const many = [pack('p1', 'LFP', 48, 30), pack('x', 'NMC', 48, 20, { gst_pct: 5 })];
    const r = calculate(
      [
        { packId: 'p1', quantity: 1 },
        { packId: 'x', quantity: 2 },
      ],
      many,
      new Map([
        ['p1', 1000],
        ['x', 100],
      ])
    );
    expect(r.amount).toBe(1200);
    expect(r.gstByRate).toEqual([
      { pct: 5, gst: 10 },
      { pct: 18, gst: 180 },
    ]);
    expect(r.total).toBe(1390);
  });
  it('keeps packs without a price for the dealer out of the totals', () => {
    const r = calculate(
      [
        { packId: 'p1', quantity: 1 },
        { packId: 'p2', quantity: 1 },
      ],
      packs,
      priceMap(prices, 'd2')
    );
    expect(r.lines).toHaveLength(1);
    expect(r.unpriced.map((p) => p.id)).toEqual(['p2']);
    expect(r.total).toBe(31270);
  });
  it('ignores quantities below 1 and unknown packs', () => {
    const r = calculate(
      [
        { packId: 'p1', quantity: 0 },
        { packId: 'nope', quantity: 1 },
      ],
      packs,
      priceMap(prices, 'd1')
    );
    expect(r.lines).toHaveLength(0);
    expect(r.total).toBe(0);
  });
  it('treats a zero price as a price', () => {
    const r = calculate([{ packId: 'p1', quantity: 1 }], packs, new Map([['p1', 0]]));
    expect(r.lines).toHaveLength(1);
    expect(r.total).toBe(0);
  });
});

describe('text and input', () => {
  it('formats rupees in Indian grouping', () => {
    expect(inr(123456.5)).toBe('₹1,23,456.50');
  });
  it('reads an admin price', () => {
    expect(parsePrice('25000')).toBe(25000);
    expect(parsePrice(' 25,000.50 ')).toBe(25000.5);
    expect(parsePrice('-1')).toBeNull();
    expect(parsePrice('12.345')).toBeNull();
    expect(parsePrice('')).toBeNull();
  });
  it('writes a calculation as text', () => {
    const r = calculate([{ packId: 'p1', quantity: 2 }], packs, priceMap(prices, 'd1'));
    expect(calcText('Dealer One', r)).toBe(
      ['Dealer: Dealer One', 'LFP 48 V 30 Ah × 2: ₹50,000.00 + GST 18% ₹9,000.00 = ₹59,000.00', 'Price before GST: ₹50,000.00', 'GST 18%: ₹9,000.00', 'Total: ₹59,000.00'].join('\n')
    );
  });
});
