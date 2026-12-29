import { describe, expect, it } from 'vitest';
import type { Lead } from '../../src/lib/salesLeads/index.ts';
import type { Activity } from '../../src/lib/salesActivities/index.ts';
import type { Goal } from '../../src/lib/salesGoals/index.ts';
import type { Order, Target } from '../../src/lib/salesTargets/index.ts';
import { hasAttention, leadGaps, meetingRow, meetingTotal } from '../../src/lib/salesActivities/meeting.ts';

const lead = (id: string, owner: string, stage: Lead['stage']): Lead => ({ id, owner_id: owner, name: id, phone: '9', location: 'X', created_at: '', updated_at: '', pack_ids: [], stage } as Lead);
const act = (lead_id: string, owner: string, kind: Activity['kind'] = 'call'): Activity => ({ id: `a-${lead_id}-${kind}`, owner_id: owner, lead_id, goal_id: null, kind, title: null, due_on: '2026-12-29', status: 'planned', outcome: null, closed_at: null, reschedules: 0, created_at: '' });
const order = (owner: string, kwh: number, value: number, date = '2026-12-10'): Order => ({ id: `o${kwh}`, lead_id: 'l1', owner_id: owner, order_date: date, value_excl_gst: value, kwh } as Order);
const target = (owner: string, kwh: number, revenue: number): Target => ({ owner_id: owner, month: '2026-12-01', kwh_target: kwh, revenue_target: revenue, lfp_kwh: null, nmc_kwh: null, updated_at: '', updated_by: null });
const goal = (owner: string, kwh: number): Goal => ({ id: `g${kwh}`, owner_id: owner, month: '2026-12-01', lead_id: 'l1', goal_kwh: kwh, goal_revenue: kwh * 10000, close_by: '2026-12-31', note: null });

const data = {
  leads: [lead('l1', 'anu', 'prospect'), lead('l2', 'anu', 'lead'), lead('l3', 'anu', 'customer'), lead('l4', 'anu', 'lost'), lead('l5', 'anu', 'negotiation'), lead('b1', 'bala', 'lead')],
  acts: [act('l1', 'anu'), act('l2', 'anu', 'admin_comment')],
  goals: [goal('anu', 10), goal('anu', 5), goal('bala', 3)],
  orders: [order('anu', 4, 50000), order('anu', 2, 20000, '2026-11-30'), order('bala', 1, 12000)],
  targets: [target('anu', 20, 240000)],
  plans: [{ owner_id: 'anu', month: '2026-12-01', status: 'approved' as const }],
};

describe('KAN-265 daily meeting', () => {
  it('counts leads by stage and open leads without a next step (the admin comment is not one)', () => {
    const r = meetingRow({ user_id: 'anu', name: 'Anu' }, '2026-12-01', data);
    expect(r.stages).toEqual({ lead: 1, prospect: 1, negotiation: 1, customer: 1, lost: 1 });
    expect(r.openLeads).toBe(3);
    expect(r.noActivityLeads.map((l) => l.id)).toEqual(['l2', 'l5']);
  });
  it('target, goals, actual of the month and the gap', () => {
    const r = meetingRow({ user_id: 'anu', name: 'Anu' }, '2026-12-01', data);
    expect(r).toMatchObject({ targetKwh: 20, goalKwh: 15, goals: 2, actualKwh: 4, actualRevenue: 50000, gapKwh: 16, gapRevenue: 190000, planStatus: 'approved' });
    const b = meetingRow({ user_id: 'bala', name: 'Bala' }, '2026-12-01', data);
    expect(b).toMatchObject({ targetKwh: null, gapKwh: null, actualKwh: 1, planStatus: null, noActivity: 1 });
  });
  it('team total', () => {
    const t = meetingTotal([meetingRow({ user_id: 'anu', name: 'Anu' }, '2026-12-01', data), meetingRow({ user_id: 'bala', name: 'Bala' }, '2026-12-01', data)]);
    expect(t).toMatchObject({ openLeads: 4, noActivity: 3, targetKwh: 20, goalKwh: 18, actualKwh: 5, gapKwh: 16 });
    expect(t.stages.lead).toBe(2);
  });
});

describe('KAN-266 leads needing attention', () => {
  const goals = [{ lead_id: 'd1', owner_id: 'anu' }];
  const acts = [
    { lead_id: 'd2', owner_id: 'anu', status: 'planned' as const, kind: 'call' as const },
    { lead_id: 'd3', owner_id: 'anu', status: 'planned' as const, kind: 'admin_comment' as const },
  ];
  const dealer = (id: string, stage: Lead['stage']) => ({ ...lead(id, 'anu', stage), lead_type: 'dealer' as const });
  it('no goal / no next activity; the admin comment is not a next activity', () => {
    expect(leadGaps(dealer('d1', 'prospect'), goals, acts)).toEqual({ noGoal: false, noActivity: true });
    expect(leadGaps(dealer('d2', 'prospect'), goals, acts)).toEqual({ noGoal: true, noActivity: false });
    expect(leadGaps(dealer('d3', 'lead'), goals, acts)).toEqual({ noGoal: true, noActivity: true });
  });
  it('dealers that are customers still count; lost leads and end customers who bought do not', () => {
    expect(leadGaps(dealer('d4', 'customer'), goals, acts)).not.toBeNull();
    expect(leadGaps(lead('e1', 'anu', 'customer'), goals, acts)).toBeNull();
    expect(leadGaps(dealer('d5', 'lost'), goals, acts)).toBeNull();
  });
  it('filter', () => {
    const g = { noGoal: true, noActivity: false };
    expect([hasAttention(g, 'no_goal'), hasAttention(g, 'no_activity'), hasAttention(g, 'neither'), hasAttention(null, 'no_goal')]).toEqual([true, false, false, false]);
  });
});
