import { describe, expect, it } from 'vitest';
import type { Pack, Rate } from '../../src/lib/priceCalculator/index.ts';
import type { Lead } from '../../src/lib/salesLeads/index.ts';
import { DEFAULT_CHANCES } from '../../src/lib/salesLeads/needs.ts';
import type { Order } from '../../src/lib/salesTargets/index.ts';
import { canEditGoals, checkGoal, cleanGoal, goalProblem, lastDay, plannableLeads, suggestGoal, summarize } from '../../src/lib/salesGoals/index.ts';

const packs: Pack[] = [{ id: 'a', chemistry: 'LFP', voltage_v: 48, capacity_ah: 30, active: true }];
const rates: Rate[] = [{ chemistry: 'LFP', rate_per_wh: 10, gst_pct: 18, updated_at: '' }];
const lead = (over: Partial<Lead>): Lead => ({
  id: 'l1', owner_id: 'anu', name: 'Ravi', phone: '9', location: 'Madurai', created_at: '', updated_at: '', pack_ids: [], stage: 'prospect',
  needs: [{ id: 'n', lead_id: 'l1', voltage_v: 48, capacity_ah: 30, quantity: 10, chemistry: 'LFP', use_for: null, pack_id: 'a', created_at: '' }], ...over,
});
const goal = { owner_id: 'anu', month: '2026-12-01', lead_id: 'l1', goal_kwh: 14.4, goal_revenue: 144000, close_by: '2026-12-31' };
const order = (over: Partial<Order>): Order => ({
  id: 'o', lead_id: 'l1', owner_id: 'anu', order_date: '2026-12-10', value_excl_gst: 50000, list_value: null, kwh: 4.8, is_repeat: false, note: null,
  delivered_on: null, paid_on: null, validation: 'pending', validation_note: null, validated_at: null, created_at: '', lead_name: 'Ravi', lines: [], ...over,
});

describe('goal input', () => {
  it('last day of the month', () => {
    expect(lastDay('2026-12-01')).toBe('2026-12-31');
    expect(lastDay('2027-02-01')).toBe('2027-02-28');
  });
  it('checks each field and the close-by date in the month', () => {
    const ok = { lead_id: 'l1', kwh: '14.4', revenue: '144000', close_by: '2026-12-20', note: '' };
    expect(goalProblem(ok, '2026-12-01')).toBeNull();
    expect(goalProblem({ ...ok, lead_id: '' }, '2026-12-01')).toMatch(/lead/);
    expect(goalProblem({ ...ok, kwh: '0' }, '2026-12-01')).toMatch(/kWh/);
    expect(goalProblem({ ...ok, revenue: 'abc' }, '2026-12-01')).toMatch(/revenue/);
    expect(goalProblem({ ...ok, close_by: '2027-01-02' }, '2026-12-01')).toMatch(/close-by/);
    expect(cleanGoal('2026-12-01', { ...ok, note: '  ' })).toEqual({ month: '2026-12-01', lead_id: 'l1', goal_kwh: 14.4, goal_revenue: 144000, close_by: '2026-12-20', note: null });
  });
  it('suggests the lead need and its expected revenue, closing at month end', () => {
    expect(suggestGoal(lead({}), packs, rates, '2026-12-01')).toEqual({ lead_id: 'l1', kwh: '14.4', revenue: '144000', close_by: '2026-12-31', note: '' });
  });
  it('goals change only in draft or sent back', () => {
    expect(canEditGoals(null)).toBe(true);
    expect(canEditGoals({ status: 'sent_back' })).toBe(true);
    expect(canEditGoals({ status: 'submitted' })).toBe(false);
    expect(canEditGoals({ status: 'approved' })).toBe(false);
  });
});

describe('checks', () => {
  it('weights by the stage chance and counts orders of the month on the lead', () => {
    const c = checkGoal(goal, lead({}), packs, rates, DEFAULT_CHANCES, [order({}), order({ order_date: '2026-11-30' }), order({ owner_id: 'bala' })], '2026-12-16');
    expect(c.needKwh).toBe(14.4);
    expect(c.chance).toBe(40);
    expect(c.weightedKwh).toBe(5.76);
    expect(c.weightedRevenue).toBe(57600);
    expect(c.wonKwh).toBe(4.8);
    expect(c.wonRevenue).toBe(50000);
    expect(c.warnings).toEqual([]);
  });
  it('warns above the need, on a lost lead, and past the close-by date', () => {
    expect(checkGoal({ ...goal, goal_kwh: 20 }, lead({}), packs, rates, DEFAULT_CHANCES, [], '2026-12-16').warnings[0]).toMatch(/above what the lead needs/);
    const lost = checkGoal(goal, lead({ stage: 'lost', lost_reason: 'price' }), packs, rates, DEFAULT_CHANCES, [], '2026-12-16');
    expect(lost.weightedKwh).toBe(0);
    expect(lost.warnings[0]).toMatch(/lost \(price\)/);
    expect(checkGoal({ ...goal, close_by: '2026-12-10' }, lead({}), packs, rates, DEFAULT_CHANCES, [], '2026-12-16').warnings).toContain('The close-by date has passed and the goal is not reached.');
    expect(checkGoal(goal, lead({ needs: [] }), packs, rates, DEFAULT_CHANCES, [], '2026-12-16').warnings[0]).toMatch(/No need recorded/);
  });
  it('sums goals, the gap to target and about how many more leads', () => {
    const c = checkGoal(goal, lead({}), packs, rates, DEFAULT_CHANCES, [], '2026-12-16');
    const s = summarize([{ goal, check: c }, { goal, check: c }], { kwh_target: 20, revenue_target: 100000 });
    expect(s.goalKwh).toBe(28.8);
    expect(s.weightedKwh).toBe(11.52);
    expect(s.gapKwh).toBe(8.48);
    expect(s.gapRevenue).toBe(0);
    expect(s.moreLeads).toBe(2);
    expect(summarize([], null).gapKwh).toBeNull();
    expect(summarize([{ goal, check: c }], { kwh_target: 5, revenue_target: 0 }).moreLeads).toBe(0);
  });
  it('plannable leads: own, not lost, without a goal', () => {
    const ls = [lead({ id: 'x', name: 'B' }), lead({ id: 'y', name: 'A' }), lead({ id: 'z', stage: 'lost' }), lead({ id: 'w', owner_id: 'bala' })];
    expect(plannableLeads(ls, 'anu', [{ lead_id: 'x' }]).map((l) => l.id)).toEqual(['y']);
  });
});
