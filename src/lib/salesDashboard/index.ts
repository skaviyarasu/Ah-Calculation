/**
 * KAN-148: sales dashboard. Pure figures for one salesperson's month and for the team: target vs achieved (kWh,
 * revenue before GST), goals of the approved plan (reached / on track / at risk with the reason), weighted pipeline,
 * activities and challenges, and top leads. KAN-233: the value quoted on price lists in the month.
 */
import { sumKwh } from '../energy/index.ts';
import type { Pack, Rate } from '../priceCalculator/index.ts';
import type { Lead, SentPriceList } from '../salesLeads/index.ts';
import type { Chances } from '../salesLeads/needs.ts';
import { leadTotals } from '../salesLeads/needs.ts';
import type { Achieved, Order, Target } from '../salesTargets/index.ts';
import { achieved, inMonth, monthEnd, percentOf, remaining } from '../salesTargets/index.ts';
import type { Goal, GoalPlan } from '../salesGoals/index.ts';
import { goalCounts } from '../salesGoals/index.ts';
import type { Activity, Challenge } from '../salesActivities/index.ts';
import { nextForGoal, todayBuckets } from '../salesActivities/index.ts';

export type GoalState = 'reached' | 'on_track' | 'at_risk';

export interface GoalStatus {
  goal: Goal;
  lead: Lead | undefined;
  state: GoalState;
  /** Why it is at risk (empty otherwise). */
  reasons: string[];
  wonKwh: number;
}

/** Reached when this month's orders on the lead cover the goal; at risk when the lead is lost, the date passed, or no / overdue next activity. */
export function goalStatus(goal: Goal, lead: Lead | undefined, orders: Order[], acts: Activity[], today: string): GoalStatus {
  const wonKwh = sumKwh(orders.filter((o) => o.lead_id === goal.lead_id && o.owner_id === goal.owner_id && inMonth(o.order_date, goal.month)).map((o) => Number(o.kwh)));
  if (wonKwh >= Number(goal.goal_kwh)) return { goal, lead, state: 'reached', reasons: [], wonKwh };
  const reasons: string[] = [];
  if (!lead) reasons.push('Lead no longer yours');
  else if ((lead.stage ?? 'lead') === 'lost') reasons.push('Lead lost');
  if (goal.close_by < today) reasons.push('Close-by date passed');
  const next = nextForGoal(goal, acts, today);
  if (next.state === 'none') reasons.push('No next activity');
  else if (next.state === 'overdue') reasons.push('Next activity overdue');
  return { goal, lead, state: reasons.length ? 'at_risk' : 'on_track', reasons, wonKwh };
}

/** Days left in the month counting today; the whole month when it has not started, 0 once it is over. */
export function daysLeft(month: string, today: string): number {
  const end = monthEnd(month);
  if (today >= end) return 0;
  const from = today < month ? month : today;
  return Math.round((Date.parse(`${end}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000);
}

/**
 * Weighted kWh of a salesperson's open leads: need kWh × stage chance. Lost leads count nothing; a customer counts
 * only when a dealer (their monthly reorder), since a one-off customer has already ordered.
 */
export function pipeline(leads: Lead[], ownerId: string | null, packs: Pack[], rates: Rate[], chances: Chances): { leads: number; kwh: number; weightedKwh: number; weightedRevenue: number } {
  const open = leads.filter((l) => (ownerId === null || l.owner_id === ownerId) && countsInPipeline(l));
  let w = 0;
  let wr = 0;
  const all: number[] = [];
  for (const l of open) {
    const t = leadTotals(l.needs ?? [], packs, rates);
    const c = chances[l.stage ?? 'lead'] ?? 0;
    all.push(t.kwh);
    w += Math.round(t.kwh * c * 1000);
    wr += Math.round(t.revenue * c);
  }
  return { leads: open.length, kwh: sumKwh(all), weightedKwh: w / 100000, weightedRevenue: wr / 100 };
}

const countsInPipeline = (l: Lead): boolean => {
  const s = l.stage ?? 'lead';
  return s !== 'lost' && (s !== 'customer' || l.lead_type === 'dealer');
};

export interface PersonMonth {
  ownerId: string;
  target: Target | null;
  achieved: Achieved;
  kwhPct: number | null;
  revenuePct: number | null;
  kwhLeft: number | null;
  revenueLeft: number | null;
  daysLeft: number;
  /** kWh still needed per day left (null without a target or days). */
  kwhPerDay: number | null;
  deliveredKwh: number;
  paidKwh: number;
  plan: GoalPlan | null;
  /** KAN-273: goals added after the plan was approved, waiting for the admin. */
  addedWaiting: number;
  /** Goals count only once the plan is approved. */
  goalsCounted: boolean;
  goals: GoalStatus[];
  reached: number;
  onTrack: number;
  atRisk: number;
  pipeline: ReturnType<typeof pipeline>;
  overdue: number;
  dueToday: number;
  openChallenges: number;
  /** Raised to the admin and not yet replied to. */
  waitingReply: number;
  /** KAN-233: value quoted on price lists dated in the month. */
  quoted: Quoted;
}

export interface MonthData {
  month: string;
  today: string;
  targets: Target[];
  orders: Order[];
  plans: GoalPlan[];
  goals: Goal[];
  leads: Lead[];
  packs: Pack[];
  rates: Rate[];
  chances: Chances;
  acts: Activity[];
  challenges: Challenge[];
  /** KAN-233: price lists dated in the month (own leads'; admin: all). */
  priceLists?: SentPriceList[];
}

export interface Quoted {
  /** Value before GST of the latest price list per lead in the month. */
  value: number;
  kwh: number;
  leads: number;
  /** Price lists with quantities sent in the month (re-sends left out). */
  lists: number;
  /** Order value placed from those price lists. */
  won: number;
}

/**
 * KAN-233: the value quoted in a month: for each lead, the latest price list with quantities dated in the month
 * (a lead quoted twice counts once, at the newer value; re-sends are left out). Credited to the lead's salesperson
 * (as orders are); ownerId null = everyone. `won` = order value placed from any of the month's price lists.
 */
export function quoted(lists: SentPriceList[], leads: Pick<Lead, 'id' | 'owner_id'>[], orders: Order[], ownerId: string | null, month: string): Quoted {
  const owner = new Map(leads.map((l) => [l.id, l.owner_id]));
  const mine = lists.filter(
    (p) => !p.resent_from && p.value_excl_gst !== null && p.value_excl_gst !== undefined && inMonth(p.list_date, month) && (ownerId === null || (owner.get(p.lead_id) ?? p.made_by) === ownerId)
  );
  const latest = new Map<string, SentPriceList>();
  for (const p of mine) {
    const at = latest.get(p.lead_id);
    if (!at || p.made_at > at.made_at) latest.set(p.lead_id, p);
  }
  const ids = new Set(mine.map((p) => p.id));
  const kept = [...latest.values()];
  return {
    value: Math.round(kept.reduce((a, p) => a + Math.round(Number(p.value_excl_gst) * 100), 0)) / 100,
    kwh: sumKwh(kept.map((p) => Number(p.kwh ?? 0))),
    leads: kept.length,
    lists: mine.length,
    won: Math.round(orders.filter((o) => o.price_list_id && ids.has(o.price_list_id)).reduce((a, o) => a + Math.round(Number(o.value_excl_gst) * 100), 0)) / 100,
  };
}

export function personMonth(ownerId: string, d: MonthData): PersonMonth {
  const target = d.targets.find((t) => t.owner_id === ownerId && t.month === d.month) ?? null;
  const a = achieved(d.orders, ownerId, d.month);
  const mine = d.orders.filter((o) => o.owner_id === ownerId && inMonth(o.order_date, d.month));
  const plan = d.plans.find((p) => p.owner_id === ownerId && p.month === d.month) ?? null;
  const leads = new Map(d.leads.map((l) => [l.id, l]));
  const acts = d.acts.filter((x) => x.owner_id === ownerId);
  const goals = d.goals.filter((g) => g.owner_id === ownerId && g.month === d.month && goalCounts(g)).map((g) => goalStatus(g, leads.get(g.lead_id), d.orders, acts, d.today));
  const days = daysLeft(d.month, d.today);
  const kwhLeft = target ? remaining(a.kwh, target.kwh_target) : null;
  const b = todayBuckets(acts, d.today);
  const ch = d.challenges.filter((c) => c.owner_id === ownerId && c.status === 'open');
  return {
    ownerId,
    target,
    achieved: a,
    kwhPct: percentOf(a.kwh, target?.kwh_target),
    revenuePct: percentOf(a.revenue, target?.revenue_target),
    kwhLeft,
    revenueLeft: target ? Math.max(0, Math.round((Number(target.revenue_target) - a.revenue) * 100) / 100) : null,
    daysLeft: days,
    kwhPerDay: kwhLeft !== null && kwhLeft > 0 && days > 0 ? Math.ceil((kwhLeft / days) * 100) / 100 : null,
    deliveredKwh: sumKwh(mine.filter((o) => o.delivered_on).map((o) => Number(o.kwh))),
    paidKwh: sumKwh(mine.filter((o) => o.paid_on).map((o) => Number(o.kwh))),
    plan,
    addedWaiting: d.goals.filter((g) => g.owner_id === ownerId && g.month === d.month && g.added_status === 'waiting').length,
    goalsCounted: plan?.status === 'approved',
    goals,
    reached: goals.filter((g) => g.state === 'reached').length,
    onTrack: goals.filter((g) => g.state === 'on_track').length,
    atRisk: goals.filter((g) => g.state === 'at_risk').length,
    pipeline: pipeline(d.leads, ownerId, d.packs, d.rates, d.chances),
    overdue: b.overdue.length,
    dueToday: b.today.length,
    openChallenges: ch.length,
    waitingReply: ch.filter((c) => c.raised && !c.admin_reply).length,
    quoted: quoted(d.priceLists ?? [], d.leads, d.orders, ownerId, d.month),
  };
}

export interface TeamMonth {
  people: (PersonMonth & { name: string })[];
  kwhTarget: number;
  revenueTarget: number;
  achieved: Achieved;
  kwhPct: number | null;
  revenuePct: number | null;
  /** Plans submitted, or approved with added goals waiting (KAN-273). */
  plansWaiting: number;
  goalsAtRisk: number;
  overdue: number;
  waitingReply: number;
  pipeline: ReturnType<typeof pipeline>;
  quoted: Quoted;
}

export function teamMonth(people: { user_id: string; name: string }[], d: MonthData): TeamMonth {
  const rows = people.map((p) => ({ ...personMonth(p.user_id, d), name: p.name }));
  const kwhTarget = sumKwh(rows.map((r) => Number(r.target?.kwh_target ?? 0)));
  const revenueTarget = Math.round(rows.reduce((s, r) => s + Math.round(Number(r.target?.revenue_target ?? 0) * 100), 0)) / 100;
  const a = achieved(d.orders, null, d.month);
  return {
    people: rows,
    kwhTarget,
    revenueTarget,
    achieved: a,
    kwhPct: percentOf(a.kwh, kwhTarget),
    revenuePct: percentOf(a.revenue, revenueTarget),
    plansWaiting: rows.filter((r) => r.plan?.status === 'submitted' || r.addedWaiting > 0).length,
    goalsAtRisk: rows.reduce((s, r) => s + (r.goalsCounted ? r.atRisk : 0), 0),
    overdue: rows.reduce((s, r) => s + r.overdue, 0),
    waitingReply: rows.reduce((s, r) => s + r.waitingReply, 0),
    pipeline: pipeline(d.leads, null, d.packs, d.rates, d.chances),
    quoted: quoted(d.priceLists ?? [], d.leads, d.orders, null, d.month),
  };
}

export interface TopLead {
  lead: Lead;
  kwh: number;
}

/** Leads with the most kWh won in the month, most first. */
export function topWon(orders: Order[], leads: Lead[], month: string, limit = 5): TopLead[] {
  const by = new Map<string, number[]>();
  for (const o of orders) if (inMonth(o.order_date, month)) by.set(o.lead_id, [...(by.get(o.lead_id) ?? []), Number(o.kwh)]);
  const leadById = new Map(leads.map((l) => [l.id, l]));
  return [...by.entries()]
    .filter(([id]) => leadById.has(id))
    .map(([id, k]) => ({ lead: leadById.get(id) as Lead, kwh: sumKwh(k) }))
    .sort((a, b) => b.kwh - a.kwh || a.lead.name.localeCompare(b.lead.name))
    .slice(0, limit);
}

/** Open leads with the most weighted need kWh, most first. */
export function topOpen(leads: Lead[], packs: Pack[], rates: Rate[], chances: Chances, limit = 5): TopLead[] {
  return leads
    .filter(countsInPipeline)
    .map((l) => ({ lead: l, kwh: Math.round(leadTotals(l.needs ?? [], packs, rates).kwh * (chances[l.stage ?? 'lead'] ?? 0) * 1000) / 100000 }))
    .filter((x) => x.kwh > 0)
    .sort((a, b) => b.kwh - a.kwh || a.lead.name.localeCompare(b.lead.name))
    .slice(0, limit);
}
