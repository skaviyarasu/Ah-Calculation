/**
 * KAN-147: activities toward each goal, challenges raised to the admin, the Today list.
 * Standard activities per stage are worked back from the goal's close-by date; a planned activity past its date is
 * overdue; every open goal needs a next activity.
 */
import { englishProblem } from '../speech/script.ts';
import type { Stage } from '../salesLeads/needs.ts';

/** admin_comment (KAN-262): the sales admin's comment on the lead, sent to its salesperson; made only by the admin. */
export type ActivityKind = 'call' | 'visit' | 'demo' | 'price_list' | 'follow_up' | 'negotiation' | 'order' | 'admin_comment';
export type ActivityStatus = 'planned' | 'done' | 'cancelled';

export interface Activity {
  id: string;
  owner_id: string;
  lead_id: string;
  goal_id: string | null;
  kind: ActivityKind;
  title: string | null;
  due_on: string;
  status: ActivityStatus;
  outcome: string | null;
  closed_at: string | null;
  reschedules: number;
  created_at: string;
  /** KAN-262: who sent the admin's comment, and its text (admin_comment only). */
  sent_by?: string | null;
  comment?: string | null;
  /** Filled by the API for lists across leads. */
  lead_name?: string | null;
  lead_phone?: string | null;
}

export interface Reschedule {
  id: string;
  activity_id: string;
  old_due_on: string;
  new_due_on: string;
  reason: string;
  changed_at: string;
}

export type ChallengeKind = 'price' | 'competitor' | 'credit' | 'stock' | 'product' | 'other';

export interface Challenge {
  id: string;
  owner_id: string;
  lead_id: string;
  kind: ChallengeKind;
  detail: string;
  raised: boolean;
  raised_at: string | null;
  admin_reply: string | null;
  replied_at: string | null;
  status: 'open' | 'resolved';
  resolved_at: string | null;
  created_at: string;
  lead_name?: string | null;
}

export const ACTIVITY_KINDS: { id: ActivityKind; label: string }[] = [
  { id: 'call', label: 'Call' },
  { id: 'visit', label: 'Visit' },
  { id: 'demo', label: 'Demo' },
  { id: 'price_list', label: 'Send price list' },
  { id: 'follow_up', label: 'Follow-up' },
  { id: 'negotiation', label: 'Negotiation' },
  { id: 'order', label: 'Take the order' },
];
export const kindLabel = (k: ActivityKind): string => (k === 'admin_comment' ? "Admin's comment" : ACTIVITY_KINDS.find((x) => x.id === k)?.label ?? k);

/** KAN-262: the admin's comment is answered, not a step toward the order. */
export const isAdminComment = (a: Pick<Activity, 'kind'>): boolean => a.kind === 'admin_comment';

export const CHALLENGE_KINDS: { id: ChallengeKind; label: string }[] = [
  { id: 'price', label: 'Price' },
  { id: 'competitor', label: 'Competitor' },
  { id: 'credit', label: 'Credit' },
  { id: 'stock', label: 'Stock' },
  { id: 'product', label: 'Product' },
  { id: 'other', label: 'Other' },
];
export const challengeLabel = (k: ChallengeKind): string => CHALLENGE_KINDS.find((x) => x.id === k)?.label ?? k;

/** Standard activities per stage, as days before the close-by date (0 = on the date). */
export const STANDARD_STEPS: Record<Exclude<Stage, 'lost'>, { kind: ActivityKind; daysBefore: number }[]> = {
  lead: [
    { kind: 'call', daysBefore: 21 },
    { kind: 'visit', daysBefore: 17 },
    { kind: 'demo', daysBefore: 14 },
    { kind: 'price_list', daysBefore: 10 },
    { kind: 'follow_up', daysBefore: 6 },
    { kind: 'negotiation', daysBefore: 3 },
    { kind: 'order', daysBefore: 0 },
  ],
  prospect: [
    { kind: 'visit', daysBefore: 14 },
    { kind: 'demo', daysBefore: 10 },
    { kind: 'price_list', daysBefore: 7 },
    { kind: 'follow_up', daysBefore: 4 },
    { kind: 'negotiation', daysBefore: 2 },
    { kind: 'order', daysBefore: 0 },
  ],
  negotiation: [
    { kind: 'follow_up', daysBefore: 5 },
    { kind: 'negotiation', daysBefore: 2 },
    { kind: 'order', daysBefore: 0 },
  ],
  customer: [
    { kind: 'call', daysBefore: 7 },
    { kind: 'follow_up', daysBefore: 3 },
    { kind: 'order', daysBefore: 0 },
  ],
};

const addDays = (iso: string, days: number): string => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};
export { addDays };

export interface ProposedActivity {
  kind: ActivityKind;
  due_on: string;
  /** Ticked to be added. */
  take: boolean;
}

/**
 * Standard activities for the lead's stage, dated back from the close-by date. Steps that would fall before today
 * move to today; a step already planned on the lead (same kind, still planned) is left unticked.
 */
export function proposeActivities(stage: Stage, closeBy: string, today: string, planned: Pick<Activity, 'kind' | 'status'>[]): ProposedActivity[] {
  if (stage === 'lost') return [];
  const end = closeBy < today ? today : closeBy;
  return STANDARD_STEPS[stage].map((s) => {
    const due = addDays(end, -s.daysBefore);
    return { kind: s.kind, due_on: due < today ? today : due, take: !planned.some((a) => a.status === 'planned' && a.kind === s.kind) };
  });
}

export const isOverdue = (a: Pick<Activity, 'status' | 'due_on'>, today: string): boolean => a.status === 'planned' && a.due_on < today;

/** Planned activities, soonest first. */
export const plannedOf = (acts: Activity[]): Activity[] => acts.filter((a) => a.status === 'planned').sort((a, b) => a.due_on.localeCompare(b.due_on) || a.created_at.localeCompare(b.created_at));

/** Buckets for the Today list. */
export function todayBuckets(acts: Activity[], today: string) {
  const planned = plannedOf(acts);
  const weekEnd = addDays(today, 7);
  return {
    overdue: planned.filter((a) => a.due_on < today),
    today: planned.filter((a) => a.due_on === today),
    week: planned.filter((a) => a.due_on > today && a.due_on <= weekEnd),
    later: planned.filter((a) => a.due_on > weekEnd),
  };
}

export type NextState = { state: 'none' } | { state: 'overdue'; next: Activity } | { state: 'ok'; next: Activity };

/** Next activity on a goal's lead: one tied to the goal, or else any planned on the lead. */
export function nextForGoal(goal: { id: string; lead_id: string }, acts: Activity[], today: string): NextState {
  const onLead = plannedOf(acts.filter((a) => a.lead_id === goal.lead_id && !isAdminComment(a)));
  const next = onLead.find((a) => a.goal_id === goal.id) ?? onLead[0];
  if (!next) return { state: 'none' };
  return isOverdue(next, today) ? { state: 'overdue', next } : { state: 'ok', next };
}

/** Goals that need attention: no next activity, or the next one is overdue. Won goals (reached) are left out. */
export function goalsNeedingActivity<G extends { id: string; lead_id: string }>(goals: G[], acts: Activity[], today: string, reached: (g: G) => boolean = () => false): { goal: G; next: NextState }[] {
  return goals.filter((g) => !reached(g)).map((g) => ({ goal: g, next: nextForGoal(g, acts, today) })).filter((x) => x.next.state !== 'ok');
}

export function activityProblem(a: { kind: string; due_on: string; title: string }): string | null {
  if (!ACTIVITY_KINDS.some((k) => k.id === a.kind)) return 'Choose what to do.';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(a.due_on)) return 'Choose the date.';
  if (a.title.trim().length > 120) return 'The note is longer than 120 letters.';
  if (englishProblem(a.title, 'the title')) return englishProblem(a.title, 'the title');
  return null;
}

export const reasonProblem = (text: string, what: string, max = 300): string | null =>
  !text.trim() ? `Type ${what}.` : text.trim().length > max ? `${what[0].toUpperCase()}${what.slice(1)} is longer than ${max} letters.` : null;

export function challengeProblem(c: { kind: string; detail: string }): string | null {
  if (!CHALLENGE_KINDS.some((k) => k.id === c.kind)) return 'Choose the kind of challenge.';
  return reasonProblem(c.detail, 'what the challenge is', 500);
}
