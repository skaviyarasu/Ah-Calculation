/**
 * KAN-265: the daily sales meeting, per salesperson: leads by stage, open leads without a next activity, and the
 * month's target against goals set and orders won (actual), with the gap still to win.
 */
import { sumKwh } from '../energy/index.ts';
import type { Lead } from '../salesLeads/index.ts';
import type { Stage } from '../salesLeads/needs.ts';
import { STAGES } from '../salesLeads/needs.ts';
import type { Goal, GoalPlan, PlanStatus } from '../salesGoals/index.ts';
import { goalCounts } from '../salesGoals/index.ts';
import type { Order, Target } from '../salesTargets/index.ts';
import { inMonth } from '../salesTargets/index.ts';
import type { Activity } from './index.ts';

export interface MeetingRow {
  ownerId: string;
  name: string;
  stages: Record<Stage, number>;
  /** Not lost and not yet a customer. */
  openLeads: number;
  /** Open leads without a planned activity (the admin's comment is not a step). */
  noActivity: number;
  noActivityLeads: Lead[];
  targetKwh: number | null;
  targetRevenue: number | null;
  goals: number;
  goalKwh: number;
  goalRevenue: number;
  planStatus: PlanStatus | null;
  actualKwh: number;
  actualRevenue: number;
  /** Target minus actual, never below 0; null without a target. */
  gapKwh: number | null;
  gapRevenue: number | null;
}

const money = (values: number[]) => Math.round(values.reduce((a, v) => a + Math.round(Number(v) * 100), 0)) / 100;
const emptyStages = (): Record<Stage, number> => Object.fromEntries(STAGES.map((s) => [s.id, 0])) as Record<Stage, number>;
export const isOpenLead = (l: Pick<Lead, 'stage'>): boolean => (l.stage ?? 'lead') !== 'lost' && (l.stage ?? 'lead') !== 'customer';

export function meetingRow(
  person: { user_id: string; name: string },
  month: string,
  d: { leads: Lead[]; acts: Activity[]; goals: Goal[]; orders: Order[]; targets: Target[]; plans: Pick<GoalPlan, 'owner_id' | 'month' | 'status'>[] }
): MeetingRow {
  const id = person.user_id;
  const leads = d.leads.filter((l) => l.owner_id === id);
  const stages = emptyStages();
  for (const l of leads) stages[l.stage ?? 'lead'] += 1;
  const withStep = new Set(d.acts.filter((a) => a.owner_id === id && a.status === 'planned' && a.kind !== 'admin_comment').map((a) => a.lead_id));
  const open = leads.filter(isOpenLead);
  const noActivityLeads = open.filter((l) => !withStep.has(l.id)).sort((a, b) => a.name.localeCompare(b.name));
  const target = d.targets.find((t) => t.owner_id === id && t.month === month) ?? null;
  const goals = d.goals.filter((g) => g.owner_id === id && g.month === month && goalCounts(g));
  const won = d.orders.filter((o) => o.owner_id === id && inMonth(o.order_date, month));
  const actualKwh = sumKwh(won.map((o) => Number(o.kwh)));
  const actualRevenue = money(won.map((o) => Number(o.value_excl_gst)));
  return {
    ownerId: id,
    name: person.name,
    stages,
    openLeads: open.length,
    noActivity: noActivityLeads.length,
    noActivityLeads,
    targetKwh: target ? Number(target.kwh_target) : null,
    targetRevenue: target ? Number(target.revenue_target) : null,
    goals: goals.length,
    goalKwh: sumKwh(goals.map((g) => Number(g.goal_kwh))),
    goalRevenue: money(goals.map((g) => Number(g.goal_revenue))),
    planStatus: d.plans.find((p) => p.owner_id === id && p.month === month)?.status ?? null,
    actualKwh,
    actualRevenue,
    gapKwh: target ? Math.max(0, Math.round((Number(target.kwh_target) - actualKwh) * 1000) / 1000) : null,
    gapRevenue: target ? Math.max(0, money([Number(target.revenue_target), -actualRevenue])) : null,
  };
}

/** The team total of the rows (gap = sum of each salesperson's gap). */
export function meetingTotal(rows: MeetingRow[]): Omit<MeetingRow, 'ownerId' | 'name' | 'noActivityLeads' | 'planStatus'> {
  const stages = emptyStages();
  for (const r of rows) for (const s of STAGES) stages[s.id] += r.stages[s.id];
  const withTarget = rows.filter((r) => r.targetKwh !== null);
  return {
    stages,
    openLeads: rows.reduce((a, r) => a + r.openLeads, 0),
    noActivity: rows.reduce((a, r) => a + r.noActivity, 0),
    targetKwh: withTarget.length ? sumKwh(withTarget.map((r) => r.targetKwh as number)) : null,
    targetRevenue: withTarget.length ? money(withTarget.map((r) => r.targetRevenue as number)) : null,
    goals: rows.reduce((a, r) => a + r.goals, 0),
    goalKwh: sumKwh(rows.map((r) => r.goalKwh)),
    goalRevenue: money(rows.map((r) => r.goalRevenue)),
    actualKwh: sumKwh(rows.map((r) => r.actualKwh)),
    actualRevenue: money(rows.map((r) => r.actualRevenue)),
    gapKwh: withTarget.length ? sumKwh(withTarget.map((r) => r.gapKwh as number)) : null,
    gapRevenue: withTarget.length ? money(withTarget.map((r) => r.gapRevenue as number)) : null,
  };
}

// ---------------------------------------------------------------- KAN-266: leads that need attention

export type Attention = 'no_goal' | 'no_activity' | 'neither';
export const ATTENTION: { id: Attention; label: string }[] = [
  { id: 'neither', label: 'No goal and no next activity' },
  { id: 'no_goal', label: 'No goal this month' },
  { id: 'no_activity', label: 'No next activity' },
];

/** Followed up every month: open leads, and dealers that are already customers (they order again). Lost leads are not. */
export const isFollowedUp = (l: Pick<Lead, 'stage' | 'lead_type'>): boolean => isOpenLead(l) || ((l.stage ?? 'lead') === 'customer' && l.lead_type === 'dealer');

/** What a lead lacks: a goal this month (its salesperson's) and a planned next activity (the admin's comment is not one). Null when not followed up. */
export function leadGaps(
  l: Pick<Lead, 'id' | 'owner_id' | 'stage' | 'lead_type'>,
  goals: Pick<Goal, 'lead_id' | 'owner_id'>[],
  acts: Pick<Activity, 'lead_id' | 'owner_id' | 'status' | 'kind'>[]
): { noGoal: boolean; noActivity: boolean } | null {
  if (!isFollowedUp(l)) return null;
  return {
    noGoal: !goals.some((g) => g.lead_id === l.id && g.owner_id === l.owner_id),
    noActivity: !acts.some((a) => a.lead_id === l.id && a.status === 'planned' && a.kind !== 'admin_comment'),
  };
}

export function hasAttention(gaps: { noGoal: boolean; noActivity: boolean } | null, a: Attention): boolean {
  if (!gaps) return false;
  return a === 'no_goal' ? gaps.noGoal : a === 'no_activity' ? gaps.noActivity : gaps.noGoal && gaps.noActivity;
}
