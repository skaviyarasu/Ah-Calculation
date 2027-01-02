import { describe, expect, it } from 'vitest';
import type { Pack, Rate, Warranty } from '../../src/lib/priceCalculator/index.ts';
import type { Lead } from '../../src/lib/salesLeads/index.ts';
import { DEFAULT_CHANCES } from '../../src/lib/salesLeads/needs.ts';
import type { Order } from '../../src/lib/salesTargets/index.ts';
import { canAddGoals, canChangeGoal, canEditGoals, checkGoal, cleanGoal, goalCounts, goalLinesText, goalPreview, goalProblem, lastDay, plannableLeads, suggestGoal, summarize, toGoalInput } from '../../src/lib/salesGoals/index.ts';

const packs: Pack[] = [{ id: 'a', chemistry: 'LFP', voltage_v: 48, capacity_ah: 30, active: true }];
const rates: Rate[] = [{ chemistry: 'LFP', rate_per_wh: 10, gst_pct: 18, updated_at: '' }];
const warranties: Warranty[] = [
  { id: 'w1', name: '2 years', months: 24, terms: null, is_default: true, active: true, seq: 1, rates: [{ chemistry: 'LFP', rate_per_wh: 12, gst_pct: 18, updated_at: '' }] },
  { id: 'w2', name: '1 year', months: 12, terms: null, is_default: false, active: true, seq: 2, rates },
];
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
  it('KAN-263: kWh and price come from the batteries and the warranty', () => {
    const ok = { lead_id: 'l1', lines: [{ pack_id: 'a', quantity: '10' }], warranty_id: '', revenue: '', close_by: '2026-12-20', note: '' };
    const p = goalPreview(ok, packs, warranties, rates);
    expect(p).toMatchObject({ kwh: 14.4, listValue: 172800, count: 10, warranty: { id: 'w1' } });
    expect(goalPreview({ ...ok, warranty_id: 'w2' }, packs, warranties, rates).listValue).toBe(144000);
    expect(goalPreview(ok, packs, [], rates).listValue).toBe(144000);
    expect(goalProblem(ok, '2026-12-01', p)).toBeNull();
    // KAN-272: the battery is hidden for 1 year only
    const hidden = warranties.map((w) => (w.id === 'w2' ? { ...w, hidden_pack_ids: ['a'] } : w));
    expect(goalProblem(ok, '2026-12-01', goalPreview(ok, packs, hidden, rates))).toBeNull();
    expect(goalProblem(ok, '2026-12-01', goalPreview({ ...ok, warranty_id: 'w2' }, packs, hidden, rates))).toBe('LFP 48 V 30 Ah is not sold with 1 year: choose another battery or warranty.');
    expect(goalProblem({ ...ok, lead_id: '' }, '2026-12-01', p)).toMatch(/lead/);
    expect(goalProblem({ ...ok, lines: [{ pack_id: '', quantity: '' }] }, '2026-12-01', p)).toMatch(/battery/);
    expect(goalProblem({ ...ok, lines: [{ pack_id: 'a', quantity: '0' }] }, '2026-12-01', p)).toMatch(/how many/);
    expect(goalProblem({ ...ok, lines: [{ pack_id: 'a', quantity: '1' }, { pack_id: 'a', quantity: '2' }] }, '2026-12-01', p)).toMatch(/twice/);
    expect(goalProblem({ ...ok, revenue: 'abc' }, '2026-12-01', p)).toMatch(/revenue/);
    expect(goalProblem(ok, '2026-12-01', { ...p, listValue: null })).toMatch(/price per Wh/);
    expect(goalProblem({ ...ok, close_by: '2027-01-02' }, '2026-12-01', p)).toMatch(/close-by/);
    // KAN-270: next month's goal, over the year end
    expect(goalProblem({ ...ok, close_by: '2027-01-02' }, '2027-01-01', p)).toBeNull();
    expect(goalProblem(ok, '2027-01-01', p)).toBe('Choose a close-by date in January 2027.');
    expect(suggestGoal(lead({}), '2027-01-01').close_by).toBe('2027-01-31');
    expect(cleanGoal('2026-12-01', { ...ok, note: '  ' }, p, packs)).toEqual({
      month: '2026-12-01', lead_id: 'l1', goal_kwh: 14.4, goal_revenue: 172800, close_by: '2026-12-20', note: null,
      lines: [{ pack_id: 'a', chemistry: 'LFP', voltage_v: 48, capacity_ah: 30, quantity: 10 }], warranty_id: 'w1', warranty_name: '2 years',
    });
    expect(cleanGoal('2026-12-01', { ...ok, revenue: '150000' }, p, packs).goal_revenue).toBe(150000);
    expect(goalLinesText({ lines: [{ pack_id: 'a', chemistry: 'LFP', voltage_v: 48, capacity_ah: 30, quantity: 10 }] })).toBe('10 × LFP 48 V 30 Ah');
    expect(goalLinesText({ lines: null })).toBeNull();
  });
  it('suggests the need lines with our batteries, closing at month end', () => {
    expect(suggestGoal(lead({}), '2026-12-01')).toEqual({ lead_id: 'l1', lines: [{ pack_id: 'a', quantity: '10' }], warranty_id: '', revenue: '', close_by: '2026-12-31', note: '' });
    expect(suggestGoal(lead({ needs: [] }), '2026-12-01').lines).toEqual([{ pack_id: '', quantity: '' }]);
  });
  it('a goal with typed kWh starts from the need when changed', () => {
    const g = { id: 'g', ...goal, note: null };
    expect(toGoalInput(g, lead({}))).toMatchObject({ lines: [{ pack_id: 'a', quantity: '10' }], revenue: '' });
    expect(toGoalInput({ ...g, lines: [{ pack_id: 'a', chemistry: 'LFP', voltage_v: 48, capacity_ah: 30, quantity: 5 }], warranty_id: 'w2' })).toMatchObject({ lines: [{ pack_id: 'a', quantity: '5' }], warranty_id: 'w2', revenue: '144000' });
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

describe('KAN-273: goals added after the plan is approved', () => {
  it('can be added to an approved plan, not to one waiting for approval', () => {
    expect([null, 'draft', 'sent_back', 'approved', 'submitted'].map((s) => canAddGoals(s ? { status: s as 'draft' } : null))).toEqual([true, true, true, true, false]);
  });
  it('approved goals stay locked; a waiting or declined one can change and does not count', () => {
    const all = [{ added_status: null }, {}, { added_status: 'approved' as const }, { added_status: 'waiting' as const }, { added_status: 'declined' as const }];
    expect(all.map((g) => canChangeGoal({ status: 'approved' }, g))).toEqual([false, false, false, true, true]);
    expect(all.map((g) => canChangeGoal({ status: 'submitted' }, g))).toEqual([false, false, false, false, false]);
    expect(all.map((g) => canChangeGoal({ status: 'draft' }, g))).toEqual([true, true, true, true, true]);
    expect(all.map(goalCounts)).toEqual([true, true, true, false, false]);
  });
});
