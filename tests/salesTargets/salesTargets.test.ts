import { describe, expect, it } from 'vitest';
import type { Pack, Rate } from '../../src/lib/priceCalculator/index.ts';
import type { Order } from '../../src/lib/salesTargets/index.ts';
import {
  achieved,
  addMonths,
  cleanOrder,
  cleanTarget,
  inMonth,
  isOffList,
  monthEnd,
  monthStart,
  offList,
  orderPreview,
  orderProblem,
  parseKwh,
  percentOf,
  remaining,
  startLines,
  targetProblem,
  thisMonth,
} from '../../src/lib/salesTargets/index.ts';

const packs: Pack[] = [
  { id: 'a', chemistry: 'LFP', voltage_v: 51.2, capacity_ah: 100, active: true },
  { id: 'b', chemistry: 'LFP', voltage_v: 48, capacity_ah: 30, active: true },
  { id: 'c', chemistry: 'NMC', voltage_v: 48, capacity_ah: 26, active: true },
];
const rates: Rate[] = [{ chemistry: 'LFP', rate_per_wh: 11.9, gst_pct: 18, updated_at: '' }];
const order = (over: Partial<Order>): Order => ({
  id: 'o', lead_id: 'l', owner_id: 'anu', order_date: '2026-12-10', value_excl_gst: 100000, list_value: 100000, kwh: 10, is_repeat: false, note: null,
  delivered_on: null, paid_on: null, validation: 'pending', validation_note: null, validated_at: null, created_at: '', lead_name: 'X',
  lines: [{ id: 'x', pack_id: 'a', chemistry: 'LFP', voltage_v: 50, capacity_ah: 100, quantity: 2, list_unit_price: null }], ...over,
});

describe('months', () => {
  it('steps through months and years', () => {
    expect(monthStart('2026-12-16')).toBe('2026-12-01');
    expect(addMonths('2026-12-01', 1)).toBe('2027-01-01');
    expect(addMonths('2027-01-01', -1)).toBe('2026-12-01');
    expect(addMonths('2026-03-01', -15)).toBe('2024-12-01');
    expect(monthEnd('2026-12-01')).toBe('2027-01-01');
    expect(inMonth('2026-12-31', '2026-12-01')).toBe(true);
    expect(inMonth('2027-01-01', '2026-12-01')).toBe(false);
  });
  it('this month in India (UTC 20:00 on 31 Dec is already January there)', () => {
    expect(thisMonth(new Date('2026-12-31T20:00:00Z'))).toBe('2027-01-01');
    expect(thisMonth(new Date('2026-12-16T06:00:00Z'))).toBe('2026-12-01');
  });
});

describe('achieved', () => {
  const orders = [
    order({ id: '1', kwh: 10.24, value_excl_gst: 120000 }),
    order({ id: '2', kwh: 2.496, value_excl_gst: 30000.5, is_repeat: true, validation: 'validated', lines: [{ id: 'y', pack_id: 'c', chemistry: 'NMC', voltage_v: 48, capacity_ah: 26, quantity: 2, list_unit_price: null }] }),
    order({ id: '3', kwh: 5, owner_id: 'bala' }),
    order({ id: '4', kwh: 7, order_date: '2026-11-30' }),
  ];
  it('adds a salesperson\'s orders of the month, new vs repeat, LFP vs NMC', () => {
    const a = achieved(orders, 'anu', '2026-12-01');
    expect(a.kwh).toBe(12.736);
    expect(a.revenue).toBe(150000.5);
    expect(a.orders).toBe(2);
    expect(a.newKwh).toBe(10.24);
    expect(a.repeatKwh).toBe(2.496);
    expect(a.repeatRevenue).toBe(30000.5);
    expect(a.lfpKwh).toBe(10);
    expect(a.nmcKwh).toBe(2.496);
    expect(a.notValidated).toBe(1);
  });
  it('the whole team with null', () => {
    expect(achieved(orders, null, '2026-12-01').kwh).toBe(17.736);
  });
  it('share and remainder of a target', () => {
    expect(percentOf(30, 120)).toBe(25);
    expect(percentOf(30, 0)).toBeNull();
    expect(remaining(30.24, 100)).toBe(69.76);
    expect(remaining(130, 100)).toBe(0);
  });
});

describe('off the price list', () => {
  it('in % of the list value; null without one', () => {
    expect(offList({ value_excl_gst: 120000, list_value: 138992 })).toBe(-13.7);
    expect(offList({ value_excl_gst: 100, list_value: null })).toBeNull();
    expect(isOffList({ value_excl_gst: 100.4, list_value: 100 })).toBe(false);
    expect(isOffList({ value_excl_gst: 101, list_value: 100 })).toBe(true);
  });
});

describe('target input', () => {
  const ok = { kwh: '120', revenue: '14,00,000', lfp: '', nmc: '' };
  it('needs kWh and revenue; split both or none and adding up', () => {
    expect(targetProblem(ok)).toBeNull();
    expect(targetProblem({ ...ok, kwh: '' })).toMatch(/kWh target/);
    expect(targetProblem({ ...ok, revenue: 'abc' })).toMatch(/revenue/);
    expect(targetProblem({ ...ok, lfp: '100' })).toMatch(/both/);
    expect(targetProblem({ ...ok, lfp: '100', nmc: '10' })).toMatch(/add up to 110/);
    expect(targetProblem({ ...ok, lfp: '90.5', nmc: '29.5' })).toBeNull();
    expect(cleanTarget('anu', '2026-12-01', { ...ok, lfp: '90.5', nmc: '29.5' })).toEqual({ owner_id: 'anu', month: '2026-12-01', kwh_target: 120, revenue_target: 1400000, lfp_kwh: 90.5, nmc_kwh: 29.5 });
    expect(cleanTarget('anu', '2026-12-01', ok).lfp_kwh).toBeNull();
    expect(parseKwh('1.2345')).toBeNull();
  });
});

describe('placing an order', () => {
  it('preview: kWh and price-list value', () => {
    expect(orderPreview([{ pack_id: 'a', quantity: '2' }, { pack_id: 'b', quantity: '1' }], packs, rates)).toEqual({ kwh: 11.68, listValue: 138992, count: 3 });
    expect(orderPreview([{ pack_id: 'c', quantity: '2' }], packs, rates).listValue).toBeNull();
    expect(orderPreview([{ pack_id: '', quantity: '2' }], packs, rates).count).toBe(0);
  });
  it('checks before saving', () => {
    const o = { date: '2026-12-10', lines: [{ pack_id: 'a', quantity: '2' }], value: '', note: '' };
    expect(orderProblem(o, '2026-12-16')).toBeNull();
    expect(orderProblem({ ...o, date: '2026-12-20' }, '2026-12-16')).toMatch(/future/);
    expect(orderProblem({ ...o, lines: [{ pack_id: '', quantity: '' }] }, '2026-12-16')).toMatch(/at least one/);
    expect(orderProblem({ ...o, lines: [{ pack_id: 'a', quantity: '1' }, { pack_id: 'a', quantity: '1' }] }, '2026-12-16')).toMatch(/twice/);
    expect(orderProblem({ ...o, lines: [{ pack_id: 'a', quantity: '0' }] }, '2026-12-16')).toMatch(/how many/);
    expect(orderProblem({ ...o, value: '0' }, '2026-12-16')).toMatch(/value/);
  });
  it('empty value = price list; typed value kept', () => {
    const o = { date: '2026-12-10', lines: [{ pack_id: 'a', quantity: '2' }, { pack_id: '', quantity: '' }], value: '', note: ' x ' };
    expect(cleanOrder(o, 121856)).toEqual({ order_date: '2026-12-10', value: 121856, note: 'x', lines: [{ pack_id: 'a', quantity: 2 }], warranty_id: null, price_list_id: null });
    // KAN-232 / KAN-233: the warranty sold and the price list it came from
    expect(cleanOrder({ ...o, warranty_id: 'w3' }, 121856, 'pl1')).toMatchObject({ warranty_id: 'w3', price_list_id: 'pl1' });
    expect(cleanOrder({ ...o, value: '1,10,000' }, 121856).value).toBe(110000);
  });
  it('starts from the packs matched to the needs', () => {
    expect(startLines([{ pack_id: 'a', quantity: 20 }, { pack_id: null, quantity: 5 }, { pack_id: 'a', quantity: 2 }], ['b'])).toEqual([{ pack_id: 'a', quantity: '22' }]);
    expect(startLines([], ['b', 'c'])).toEqual([{ pack_id: 'b', quantity: '' }]);
    expect(startLines([], [])).toEqual([{ pack_id: '', quantity: '' }]);
  });
});
