import { describe, expect, it } from 'vitest';
import type { Pack, Rate } from '../../src/lib/priceCalculator/index.ts';
import type { Lead } from '../../src/lib/salesLeads/index.ts';
import { DEFAULT_CHANCES } from '../../src/lib/salesLeads/needs.ts';
import type { Order, Target } from '../../src/lib/salesTargets/index.ts';
import type { Goal, GoalPlan } from '../../src/lib/salesGoals/index.ts';
import type { Activity } from '../../src/lib/salesActivities/index.ts';
import type { MonthData } from '../../src/lib/salesDashboard/index.ts';
import { daysLeft, goalStatus, personMonth, pipeline, teamMonth, topOpen, topWon } from '../../src/lib/salesDashboard/index.ts';

const packs: Pack[] = [{ id: 'p', chemistry: 'LFP', voltage_v: 48, capacity_ah: 30, active: true }];
const rates: Rate[] = [{ chemistry: 'LFP', rate_per_wh: 10, gst_pct: 18, updated_at: '' }];
const need = (lead: string, qty: number) => ({ id: `n${lead}`, lead_id: lead, voltage_v: 48, capacity_ah: 30, quantity: qty, chemistry: 'LFP' as const, use_for: null, pack_id: 'p', created_at: '' });
const lead = (o: Partial<Lead>): Lead => ({ id: 'l1', owner_id: 'anu', name: 'Ravi', phone: '9', location: 'X', created_at: '', updated_at: '', pack_ids: [], stage: 'prospect', needs: [need(o.id ?? 'l1', 10)], ...o });
const order = (o: Partial<Order>): Order => ({
  id: 'o', lead_id: 'l1', owner_id: 'anu', order_date: '2026-12-10', value_excl_gst: 100000, list_value: null, kwh: 10, is_repeat: false, note: null,
  delivered_on: null, paid_on: null, validation: 'pending', validation_note: null, validated_at: null, created_at: '', lead_name: 'Ravi', lines: [], ...o,
});
const goal = (o: Partial<Goal>): Goal => ({ id: 'g1', owner_id: 'anu', month: '2026-12-01', lead_id: 'l1', goal_kwh: 14.4, goal_revenue: 144000, close_by: '2026-12-31', note: null, ...o });
const act = (o: Partial<Activity>): Activity => ({ id: 'a', owner_id: 'anu', lead_id: 'l1', goal_id: null, kind: 'call', title: null, due_on: '2026-12-20', status: 'planned', outcome: null, closed_at: null, reschedules: 0, created_at: '', ...o });
const target: Target = { owner_id: 'anu', month: '2026-12-01', kwh_target: 40, revenue_target: 400000, lfp_kwh: null, nmc_kwh: null, updated_at: '', updated_by: null };
const plan = (status: GoalPlan['status']): GoalPlan => ({ owner_id: 'anu', month: '2026-12-01', status, admin_comment: null, submitted_at: null, decided_by: null, decided_at: null, updated_at: '' });

describe('goal status', () => {
  it('reached, on track, at risk with reasons', () => {
    expect(goalStatus(goal({ goal_kwh: 10 }), lead({}), [order({})], [], '2026-12-16').state).toBe('reached');
    expect(goalStatus(goal({}), lead({}), [order({})], [act({})], '2026-12-16')).toMatchObject({ state: 'on_track', wonKwh: 10, reasons: [] });
    expect(goalStatus(goal({}), lead({}), [], [], '2026-12-16').reasons).toEqual(['No next activity']);
    expect(goalStatus(goal({ close_by: '2026-12-10' }), lead({ stage: 'lost' }), [], [act({ due_on: '2026-12-12' })], '2026-12-16').reasons).toEqual(['Lead lost', 'Close-by date passed', 'Next activity overdue']);
  });
  it('orders of another month or salesperson do not count', () => {
    expect(goalStatus(goal({ goal_kwh: 10 }), lead({}), [order({ order_date: '2026-11-30' }), order({ owner_id: 'bala' })], [act({})], '2026-12-16').state).toBe('on_track');
  });
});

describe('month figures', () => {
  it('days left counts today; whole month before it starts; 0 after', () => {
    expect(daysLeft('2026-12-01', '2026-12-16')).toBe(16);
    expect(daysLeft('2026-12-01', '2026-12-31')).toBe(1);
    expect(daysLeft('2027-02-01', '2026-12-16')).toBe(28);
    expect(daysLeft('2026-11-01', '2026-12-16')).toBe(0);
  });
  it('pipeline: weighted by stage, lost out, one-off customers out, dealer customers in', () => {
    const leads = [lead({ id: 'a', stage: 'prospect' }), lead({ id: 'b', stage: 'lost' }), lead({ id: 'c', stage: 'customer' }), lead({ id: 'd', stage: 'customer', lead_type: 'dealer' }), lead({ id: 'e', owner_id: 'bala' })];
    const p = pipeline(leads, 'anu', packs, rates, DEFAULT_CHANCES);
    expect(p).toEqual({ leads: 2, kwh: 28.8, weightedKwh: 20.16, weightedRevenue: 201600 });
    expect(pipeline(leads, null, packs, rates, DEFAULT_CHANCES).leads).toBe(3);
  });
  const d: MonthData = {
    month: '2026-12-01', today: '2026-12-16', targets: [target], packs, rates, chances: DEFAULT_CHANCES,
    orders: [order({ delivered_on: '2026-12-12' }), order({ id: 'o2', lead_id: 'l2', kwh: 4, value_excl_gst: 40000, is_repeat: true, paid_on: '2026-12-14' }), order({ id: 'o3', owner_id: 'bala', lead_id: 'l3', kwh: 6 })],
    plans: [plan('approved')], goals: [goal({}), goal({ id: 'g2', lead_id: 'l2', goal_kwh: 4 })],
    leads: [lead({}), lead({ id: 'l2', name: 'Kumar', stage: 'customer' }), lead({ id: 'l3', owner_id: 'bala', name: 'Lakshmi', stage: 'negotiation' })],
    acts: [act({ due_on: '2026-12-10' }), act({ id: 'b', due_on: '2026-12-16', lead_id: 'l2' })],
    challenges: [{ id: 'c', owner_id: 'anu', lead_id: 'l1', kind: 'price', detail: 'x', raised: true, raised_at: '', admin_reply: null, replied_at: null, status: 'open', resolved_at: null, created_at: '' }],
  };
  it('one salesperson: target, per day, goals, to do', () => {
    const p = personMonth('anu', d);
    expect([p.achieved.kwh, p.achieved.revenue, p.kwhPct, p.revenuePct, p.kwhLeft, p.revenueLeft]).toEqual([14, 140000, 35, 35, 26, 260000]);
    expect(p.kwhPerDay).toBe(1.63);
    expect([p.deliveredKwh, p.paidKwh]).toEqual([10, 4]);
    expect(p.goalsCounted).toBe(true);
    expect([p.reached, p.onTrack, p.atRisk]).toEqual([1, 0, 1]);
    expect(p.goals.find((g) => g.goal.id === 'g1')?.reasons).toEqual(['Next activity overdue']);
    expect([p.overdue, p.dueToday, p.openChallenges, p.waitingReply]).toEqual([1, 1, 1, 1]);
  });
  it('team: sum of targets, at risk only from approved plans', () => {
    const t = teamMonth([{ user_id: 'anu', name: 'Anu' }, { user_id: 'bala', name: 'Bala' }], d);
    expect([t.kwhTarget, t.revenueTarget, t.achieved.kwh, t.kwhPct, t.goalsAtRisk, t.overdue, t.waitingReply]).toEqual([40, 400000, 20, 50, 1, 1, 1]);
    expect(teamMonth([{ user_id: 'anu', name: 'Anu' }], { ...d, plans: [plan('submitted')] })).toMatchObject({ goalsAtRisk: 0, plansWaiting: 1 });
  });
  it('top leads', () => {
    expect(topWon(d.orders, d.leads, '2026-12-01').map((x) => [x.lead.name, x.kwh])).toEqual([['Ravi', 10], ['Lakshmi', 6], ['Kumar', 4]]);
    expect(topOpen(d.leads, packs, rates, DEFAULT_CHANCES).map((x) => [x.lead.name, x.kwh])).toEqual([['Lakshmi', 10.08], ['Ravi', 5.76]]);
  });
});
