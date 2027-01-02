/**
 * KAN-146: "Plan my month". The month's target becomes SMART goals on the salesperson's own leads: kWh and
 * revenue before GST (Specific, Measurable), a close-by date in the month (Time-bound), checked against what the
 * lead said it needs (Achievable) and, weighted by the stage's chance of closing, against the target (Relevant).
 * The plan is submitted to the admin, who approves it or sends it back with a comment.
 */
import { sumKwh } from '../energy/index.ts';
import type { Chemistry, Pack, Rate, Warranty } from '../priceCalculator/index.ts';
import { defaultWarranty, notSoldWith, packLabel, parsePrice } from '../priceCalculator/index.ts';
import type { Lead } from '../salesLeads/index.ts';
import type { Chances, Stage } from '../salesLeads/needs.ts';
import { leadTotals } from '../salesLeads/needs.ts';
import type { Order, OrderLineInput } from '../salesTargets/index.ts';
import { inMonth, monthEnd, monthName, orderPreview, startLines } from '../salesTargets/index.ts';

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
  /** KAN-263: the batteries and warranty the goal was set from (null on goals with typed kWh). */
  lines?: GoalLine[] | null;
  warranty_id?: string | null;
  warranty_name?: string | null;
  /** KAN-273: added after the plan was approved: the admin decides it on its own. Null = part of the plan. */
  added_status?: AddedStatus | null;
  /** Why the admin declined it. */
  added_comment?: string | null;
  updated_at?: string;
}
export type AddedStatus = 'waiting' | 'approved' | 'declined';
export const ADDED_STATUS_LABELS: Record<AddedStatus, string> = { waiting: 'Waiting for approval', approved: 'Added later, approved', declined: 'Declined' };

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
/** KAN-273: a goal can also be added to an approved plan (the admin approves that goal); not while the plan waits for approval. */
export const canAddGoals = (plan: Pick<GoalPlan, 'status'> | null | undefined): boolean => canEditGoals(plan) || plan?.status === 'approved';
/** In an approved plan only a goal added later that is waiting or declined can change. */
export const canChangeGoal = (plan: Pick<GoalPlan, 'status'> | null | undefined, goal: Pick<Goal, 'added_status'>): boolean =>
  canEditGoals(plan) || (plan?.status === 'approved' && !goalCounts(goal));
/** A goal that belongs to the plan: not one added later that is still waiting, or was declined. */
export const goalCounts = (goal: Pick<Goal, 'added_status'>): boolean => goal.added_status !== 'waiting' && goal.added_status !== 'declined';

/** Last day of the month, "2027-01-31". */
export const lastDay = (month: string): string => {
  const d = new Date(`${monthEnd(month)}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
};

// ---- Goal input ----

/** KAN-263: a battery on a goal, as it was chosen. */
export interface GoalLine {
  pack_id: string;
  chemistry: Chemistry;
  voltage_v: number;
  capacity_ah: number;
  quantity: number;
}

/**
 * KAN-263: the goal is set from battery models and the warranty sold, like an order: kWh and the price-list
 * value are worked out from them. Revenue left empty = the price-list value.
 */
export interface GoalInput {
  lead_id: string;
  lines: OrderLineInput[];
  /** Empty = the default warranty. */
  warranty_id: string;
  revenue: string;
  close_by: string;
  note: string;
}

export interface GoalPreview {
  kwh: number;
  /** Price-list value before GST at the warranty's price per Wh; null when a chemistry has no price. */
  listValue: number | null;
  count: number;
  warranty: Warranty | null;
  /** KAN-272: a battery that is not sold with the warranty chosen, in words; null when all are. */
  notSold: string | null;
}

/** The warranty chosen, or the default one. */
export const goalWarranty = (g: Pick<GoalInput, 'warranty_id'>, warranties: Warranty[]): Warranty | null =>
  (g.warranty_id ? warranties.find((w) => w.id === g.warranty_id) : null) ?? defaultWarranty(warranties);

/** kWh and price-list value of the chosen batteries; without warranty options, the plain price per Wh. */
export function goalPreview(g: Pick<GoalInput, 'lines' | 'warranty_id'>, packs: Pack[], warranties: Warranty[], rates: Rate[]): GoalPreview {
  const warranty = goalWarranty(g, warranties);
  return { ...orderPreview(g.lines, packs, warranties.length ? warranty?.rates ?? [] : rates), warranty, notSold: notSoldWith(g.lines.map((l) => l.pack_id), packs, warranty) };
}

export function goalProblem(g: GoalInput, month: string, preview: Pick<GoalPreview, 'kwh' | 'listValue' | 'notSold'>): string | null {
  if (!g.lead_id) return 'Choose the lead.';
  const used = g.lines.filter((l) => l.pack_id);
  if (used.length === 0) return 'Choose at least one battery.';
  if (new Set(used.map((l) => l.pack_id)).size !== used.length) return 'A battery is chosen twice; add the quantities together.';
  for (const l of used) if (!/^\d+$/.test(l.quantity.trim()) || Number(l.quantity) < 1) return 'Type how many of each battery (1 or more).';
  if (!(preview.kwh > 0)) return 'Choose at least one battery.';
  if (preview.notSold) return preview.notSold;
  if (g.revenue.trim() !== '' && parsePrice(g.revenue) === null) return 'Type the revenue before GST in rupees, or leave it empty to use the price list.';
  if (g.revenue.trim() === '' && preview.listValue === null) return 'There is no price per Wh for one of the batteries with this warranty: type the revenue before GST.';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(g.close_by) || !inMonth(g.close_by, month)) return `Choose a close-by date in ${monthName(month)}.`;
  if (g.note.trim().length > 300) return 'The note is longer than 300 letters.';
  return null;
}

/** Ready to save. Call after goalProblem. */
export function cleanGoal(month: string, g: GoalInput, preview: GoalPreview, packs: Pack[]) {
  const lines: GoalLine[] = g.lines
    .filter((l) => l.pack_id)
    .map((l) => {
      const p = packs.find((x) => x.id === l.pack_id) as Pack;
      return { pack_id: l.pack_id, chemistry: p.chemistry, voltage_v: Number(p.voltage_v), capacity_ah: Number(p.capacity_ah), quantity: Number(l.quantity.trim()) };
    });
  return {
    month,
    lead_id: g.lead_id,
    goal_kwh: preview.kwh,
    goal_revenue: (g.revenue.trim() === '' ? preview.listValue : parsePrice(g.revenue)) as number,
    close_by: g.close_by,
    note: g.note.trim() || null,
    lines,
    warranty_id: preview.warranty?.id ?? null,
    warranty_name: preview.warranty?.name ?? null,
  };
}
export type GoalRow = ReturnType<typeof cleanGoal>;

/** A goal to change: its batteries, or (a goal with typed kWh) the lead's need lines. */
export function toGoalInput(g: Goal, lead?: Lead): GoalInput {
  const lines = g.lines?.length ? g.lines.map((l) => ({ pack_id: l.pack_id, quantity: String(l.quantity) })) : startLines(lead?.needs ?? [], []);
  return { lead_id: g.lead_id, lines, warranty_id: g.warranty_id ?? '', revenue: g.lines?.length ? String(Number(g.goal_revenue)) : '', close_by: g.close_by, note: g.note ?? '' };
}

/** A first goal for a lead: the need lines that have one of our batteries, closing at the end of the month. */
export function suggestGoal(lead: Lead, month: string): GoalInput {
  return { lead_id: lead.id, lines: startLines(lead.needs ?? [], []), warranty_id: '', revenue: '', close_by: lastDay(month), note: '' };
}

/** "8 × LFP 60 V 30 Ah, 2 × NMC 48 V 24 Ah"; null for a goal with typed kWh. */
export const goalLinesText = (g: Pick<Goal, 'lines'>): string | null =>
  g.lines?.length ? g.lines.map((l) => `${l.quantity} × ${packLabel(l)}`).join(', ') : null;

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

/** Leads a goal can be set on in the month: the salesperson's own, not lost, without a goal yet. */
export const plannableLeads = (leads: Lead[], ownerId: string, goals: Pick<Goal, 'lead_id'>[]): Lead[] =>
  leads.filter((l) => l.owner_id === ownerId && (l.stage ?? 'lead') !== 'lost' && !goals.some((g) => g.lead_id === l.id)).sort((a, b) => a.name.localeCompare(b.name));
