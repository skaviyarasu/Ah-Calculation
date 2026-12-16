/**
 * KAN-146: "Plan my month". The month's target becomes SMART goals on the salesperson's own leads: kWh and
 * revenue before GST (Specific, Measurable), a close-by date in the month (Time-bound), checked against what the
 * lead said it needs (Achievable) and, weighted by the stage's chance of closing, against the target (Relevant).
 * The plan is submitted to the admin, who approves it or sends it back with a comment.
 */
import { sumKwh } from '../energy/index.ts';
import type { Pack, Rate } from '../priceCalculator/index.ts';
import { parsePrice } from '../priceCalculator/index.ts';
import type { Lead } from '../salesLeads/index.ts';
import type { Chances, Stage } from '../salesLeads/needs.ts';
import { leadTotals } from '../salesLeads/needs.ts';
import type { Order } from '../salesTargets/index.ts';
import { inMonth, monthEnd, parseKwh } from '../salesTargets/index.ts';

export type PlanStatus = 'draft' | 'submitted' | 'approved' | 'sent_back';

export interface GoalPlan {
  owner_id: string;
  month: string;
  status: PlanStatus;
  admin_comment: string | null;
  submitted_at: string | null;
  decided_by: string | null;
  decided_at: string | null;
  updated_at: string;
}

export interface Goal {
  id: string;
  owner_id: string;
  month: string;
  lead_id: string;
  goal_kwh: number;
  goal_revenue: number;
  close_by: string;
  note: string | null;
}

export interface PlanEvent {
  id: string;
  owner_id: string;
  month: string;
  from_status: PlanStatus | null;
  to_status: PlanStatus;
  comment: string | null;
  goals: number;
  goal_kwh: number;
  changed_by: string | null;
  changed_at: string;
}

export const PLAN_STATUS_LABELS: Record<PlanStatus, string> = { draft: 'Draft', submitted: 'Waiting for approval', approved: 'Approved', sent_back: 'Sent back' };
/** Goals can be changed while the plan is a draft or sent back (or before there is a plan). */
export const canEditGoals = (plan: Pick<GoalPlan, 'status'> | null | undefined): boolean => !plan || plan.status === 'draft' || plan.status === 'sent_back';

/** Last day of the month, "2027-01-31". */
export const lastDay = (month: string): string => {
  const d = new Date(`${monthEnd(month)}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
};

// ---- Goal input ----

export interface GoalInput {
  lead_id: string;
  kwh: string;
  revenue: string;
  close_by: string;
  note: string;
}

export function goalProblem(g: GoalInput, month: string): string | null {
  if (!g.lead_id) return 'Choose the lead.';
  const k = parseKwh(g.kwh);
  if (k === null || k <= 0) return 'Type the kWh you aim to win from this lead this month, for example 30.24.';
  if (parsePrice(g.revenue) === null) return 'Type the revenue before GST you aim for, in rupees.';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(g.close_by) || !inMonth(g.close_by, month)) return 'Choose a close-by date in this month.';
  if (g.note.trim().length > 300) return 'The note is longer than 300 letters.';
  return null;
}

/** Ready to save. Call after goalProblem. */
export const cleanGoal = (month: string, g: GoalInput) => ({
  month,
  lead_id: g.lead_id,
  goal_kwh: parseKwh(g.kwh) as number,
  goal_revenue: parsePrice(g.revenue) as number,
  close_by: g.close_by,
  note: g.note.trim() || null,
});
export type GoalRow = ReturnType<typeof cleanGoal>;

export const toGoalInput = (g: Goal): GoalInput => ({ lead_id: g.lead_id, kwh: String(Number(g.goal_kwh)), revenue: String(Number(g.goal_revenue)), close_by: g.close_by, note: g.note ?? '' });

/**
 * A first goal for a lead: what the lead said it needs (a dealer's monthly need) in kWh and its expected revenue,
 * to be closed by the end of the month.
 */
export function suggestGoal(lead: Lead, packs: Pack[], rates: Rate[], month: string): GoalInput {
  const t = leadTotals(lead.needs ?? [], packs, rates);
  return { lead_id: lead.id, kwh: t.kwh > 0 ? String(t.kwh) : '', revenue: t.revenue > 0 ? String(t.revenue) : '', close_by: lastDay(month), note: '' };
}

// ---- Checks ----

export interface GoalCheck {
  /** kWh the lead said it needs (per month for a dealer). */
  needKwh: number;
  stage: Stage;
  chance: number;
  /** Goal weighted by the stage's chance of closing. */
  weightedKwh: number;
  weightedRevenue: number;
  /** Won so far: orders on this lead in the month, credited to the plan's salesperson. */
  wonKwh: number;
  wonRevenue: number;
  warnings: string[];
}

export function checkGoal(goal: Pick<Goal, 'goal_kwh' | 'goal_revenue' | 'close_by' | 'month' | 'owner_id' | 'lead_id'>, lead: Lead | undefined, packs: Pack[], rates: Rate[], chances: Chances, orders: Order[], today: string): GoalCheck {
  const stage: Stage = lead?.stage ?? 'lead';
  const chance = chances[stage] ?? 0;
  const needKwh = lead ? leadTotals(lead.needs ?? [], packs, rates).kwh : 0;
  const won = orders.filter((o) => o.lead_id === goal.lead_id && o.owner_id === goal.owner_id && inMonth(o.order_date, goal.month));
  const wonKwh = sumKwh(won.map((o) => Number(o.kwh)));
  const wonRevenue = Math.round(won.reduce((a, o) => a + Math.round(Number(o.value_excl_gst) * 100), 0)) / 100;
  const kwh = Number(goal.goal_kwh);
  const warnings: string[] = [];
  if (!lead) warnings.push('This lead is no longer yours.');
  else {
    if (stage === 'lost') warnings.push(`The lead is lost${lead.lost_reason ? ` (${lead.lost_reason})` : ''}: the goal will not count toward the target.`);
    if (needKwh === 0) warnings.push('No need recorded on the lead: add what the customer asks for, so the goal can be checked.');
    else if (kwh > needKwh * 1.0001) warnings.push(`Goal ${kwh} kWh is above what the lead needs (${needKwh} kWh${lead.lead_type === 'dealer' ? ' a month' : ''}).`);
  }
  if (goal.close_by < today && wonKwh < kwh) warnings.push('The close-by date has passed and the goal is not reached.');
  return {
    needKwh,
    stage,
    chance,
    weightedKwh: Math.round(kwh * chance * 1000) / 100000,
    weightedRevenue: Math.round(Number(goal.goal_revenue) * chance) / 100,
    wonKwh,
    wonRevenue,
    warnings,
  };
}

export interface PlanSummary {
  goals: number;
  goalKwh: number;
  goalRevenue: number;
  weightedKwh: number;
  weightedRevenue: number;
  wonKwh: number;
  wonRevenue: number;
  /** Target minus weighted goals (0 when covered); null without a target. */
  gapKwh: number | null;
  gapRevenue: number | null;
  /** About how many more leads like the average weighted goal are needed to cover the kWh gap. */
  moreLeads: number | null;
}

export function summarize(checks: { goal: Pick<Goal, 'goal_kwh' | 'goal_revenue'>; check: GoalCheck }[], target: { kwh_target: number; revenue_target: number } | null): PlanSummary {
  const weightedKwh = sumKwh(checks.map((c) => c.check.weightedKwh));
  const weightedRevenue = Math.round(checks.reduce((a, c) => a + Math.round(c.check.weightedRevenue * 100), 0)) / 100;
  const gapKwh = target ? Math.max(0, Math.round((Number(target.kwh_target) - weightedKwh) * 1000) / 1000) : null;
  const gapRevenue = target ? Math.max(0, Math.round((Number(target.revenue_target) - weightedRevenue) * 100) / 100) : null;
  const counted = checks.filter((c) => c.check.weightedKwh > 0);
  const avg = counted.length ? weightedKwh / counted.length : 0;
  return {
    goals: checks.length,
    goalKwh: sumKwh(checks.map((c) => Number(c.goal.goal_kwh))),
    goalRevenue: Math.round(checks.reduce((a, c) => a + Math.round(Number(c.goal.goal_revenue) * 100), 0)) / 100,
    weightedKwh,
    weightedRevenue,
    wonKwh: sumKwh(checks.map((c) => c.check.wonKwh)),
    wonRevenue: Math.round(checks.reduce((a, c) => a + Math.round(c.check.wonRevenue * 100), 0)) / 100,
    gapKwh,
    gapRevenue,
    moreLeads: gapKwh === null || gapKwh === 0 ? (gapKwh === 0 ? 0 : null) : avg > 0 ? Math.ceil(gapKwh / avg) : null,
  };
}

/** Leads a goal can be set on this month: the salesperson's own, not lost, without a goal yet. */
export const plannableLeads = (leads: Lead[], ownerId: string, goals: Pick<Goal, 'lead_id'>[]): Lead[] =>
  leads.filter((l) => l.owner_id === ownerId && (l.stage ?? 'lead') !== 'lost' && !goals.some((g) => g.lead_id === l.id)).sort((a, b) => a.name.localeCompare(b.name));
