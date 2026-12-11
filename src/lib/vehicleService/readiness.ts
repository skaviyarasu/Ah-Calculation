/**
 * Ready to start, projected finish and priority (KAN-92, TPS: flow the work, start long lead
 * times first, warn before the promise is missed).
 *
 * - Readiness per approved problem (by hand): spares in hand, and outsourced work back.
 * - Projected finish of a problem: the later of now and its blocker (spares ETA, vendor due
 *   date), plus its remaining estimated hours, counted in shop working time.
 * - Job card: projected finish = latest problem; slack = promise − projected finish (working time).
 * - Ranking: problems needing an action (spares to check/order, work to send out) first, even
 *   with slack; then smallest slack.
 */
import { workingInstantAfter, workingMinutes } from './calendar.ts';
import { currentExpected } from './delivery.ts';
import { logMinutes } from './durations.ts';
import type { BoardItem, JobCard, JobCardWait, Problem, ProblemType, ShopCalendar, SparesState, StageLog, WaitingReason } from './types.ts';

export const SPARES_STATE_LABEL: Record<SparesState, string> = {
  not_checked: 'Spares not checked',
  in_hand: 'Spares in hand / none needed',
  to_order: 'Spares to order',
  ordered: 'Spares ordered',
};

export type ReadinessState = 'ready' | 'decision' | 'spares_not_checked' | 'spares_to_order' | 'spares_ordered' | 'to_send' | 'at_vendor';

export const READINESS_LABEL: Record<ReadinessState, string> = {
  ready: 'Ready',
  decision: 'Awaiting customer decision',
  spares_not_checked: 'Check spares',
  spares_to_order: 'Order spares',
  spares_ordered: 'Waiting for spares',
  to_send: 'Send to vendor',
  at_vendor: 'At vendor',
};

type ReadyFields = Pick<Problem, 'approval' | 'spares_state' | 'outsourced' | 'outsource_sent_at' | 'outsource_returned_at'>;

/** The first thing keeping the problem from being worked on (null = declined, not part of the work). */
export function problemReadiness(p: ReadyFields): ReadinessState | null {
  if (p.approval === 'declined') return null;
  if (p.approval === 'pending') return 'decision';
  if (p.spares_state === 'not_checked') return 'spares_not_checked';
  if (p.spares_state === 'to_order') return 'spares_to_order';
  if (p.outsourced && !p.outsource_sent_at) return 'to_send';
  if (p.spares_state === 'ordered') return 'spares_ordered';
  if (p.outsourced && !p.outsource_returned_at) return 'at_vendor';
  return 'ready';
}

/** Someone has to act now (check or order spares, send the work out, get the decision). */
export const needsAction = (s: ReadinessState | null): boolean => s === 'decision' || s === 'spares_not_checked' || s === 'spares_to_order' || s === 'to_send';

/** Problems (approved or awaiting a decision) that keep the card from going into In service; mirrors vs_job_card_not_ready. */
export const notReadyCount = (problems: ReadyFields[]): number => problems.filter((p) => {
  const s = problemReadiness(p);
  return s !== null && s !== 'ready';
}).length;

export const startBlocker = (problems: ReadyFields[]): string | null => {
  const n = notReadyCount(problems);
  return n === 0 ? null : `Not ready to start: ${n} problem${n === 1 ? '' : 's'} still wait${n === 1 ? 's' : ''} for spares, outsourced work or the customer’s decision.`;
};

const ms = (iso: string) => Date.parse(iso);
const DAY = 86400000;

export interface ProblemProjection {
  problemId: string;
  readiness: ReadinessState;
  /** When the problem can be worked on (ms); null = unknown (spares not checked / to order). */
  availableAt: number | null;
  remainingMinutes: number;
  /** Projected finish (ms); null when it depends on an unknown date. */
  finishAt: number | null;
}

/** Projection of one approved (or pending) problem. */
export function projectProblem(
  p: Problem,
  logs: StageLog[],
  now: number,
  calendar: ShopCalendar | null,
  type: Pick<ProblemType, 'outsource_days'> | null,
): ProblemProjection | null {
  const readiness = problemReadiness(p);
  if (readiness === null) return null;
  const logged = logs.filter((l) => l.problem_id === p.id).reduce((s, l) => s + logMinutes(l, new Date(now)), 0);
  const remainingMinutes = p.status === 'open' ? Math.max(0, (Number(p.estimated_hours ?? 0) * 60) - logged) : 0;
  let availableAt: number | null = now;
  if (readiness === 'spares_ordered' && p.spares_eta) availableAt = Math.max(now, ms(p.spares_eta));
  else if (readiness === 'at_vendor' && p.outsource_due_at) availableAt = Math.max(now, ms(p.outsource_due_at));
  else if (readiness === 'to_send') availableAt = type?.outsource_days ? now + type.outsource_days * DAY : null;
  else if (readiness === 'spares_not_checked' || readiness === 'spares_to_order' || readiness === 'decision') availableAt = null;
  // Spares ordered and work at a vendor: wait for the later of the two.
  if (availableAt !== null && p.spares_state === 'ordered' && p.spares_eta) availableAt = Math.max(availableAt, ms(p.spares_eta));
  if (availableAt !== null && p.outsourced && p.outsource_sent_at && !p.outsource_returned_at && p.outsource_due_at) availableAt = Math.max(availableAt, ms(p.outsource_due_at));
  // KAN-93: a scheduled problem starts at its planned start (or later, if it can't be worked on yet).
  if (availableAt !== null && p.status === 'open' && p.planned_start_at) availableAt = Math.max(availableAt, ms(p.planned_start_at));
  const finishAt = availableAt === null ? null : workingInstantAfter(calendar, availableAt, remainingMinutes);
  return { problemId: p.id, readiness, availableAt, remainingMinutes, finishAt };
}

export type PriorityStatus = 'action' | 'blocked' | 'late' | 'will_be_late' | 'at_risk' | 'on_track' | 'no_promise';

export const PRIORITY_LABEL: Record<PriorityStatus, string> = {
  action: 'Blocked: action needed',
  blocked: 'Blocked: waiting for spares or vendor',
  late: 'Late',
  will_be_late: 'Will be late',
  at_risk: 'At risk',
  on_track: 'On track',
  no_promise: 'No promise',
};

export interface CardProjection {
  problems: ProblemProjection[];
  /** Latest problem finish (ms); null when some problem's finish is unknown. */
  finishAt: number | null;
  promiseAt: number | null;
  /** Working minutes from projected finish to the promise (negative = past it); null = unknown. */
  slackMinutes: number | null;
  actionNeeded: boolean;
  status: PriorityStatus;
}

export function projectCard(
  card: Pick<JobCard, 'expected_delivery_at' | 'revised_delivery_at' | 'delivered_at'> & Partial<Pick<JobCard, 'firm_delivery_at'>>,
  problems: Problem[],
  logs: StageLog[],
  opts: { now: number; calendar: ShopCalendar | null; problemTypes: Pick<ProblemType, 'id' | 'outsource_days'>[]; bufferHours: number },
): CardProjection {
  const projections = problems
    .map((p) => projectProblem(p, logs, opts.now, opts.calendar, opts.problemTypes.find((t) => t.id === p.problem_type_id) ?? null))
    .filter((x): x is ProblemProjection => x !== null);
  const unknown = projections.some((x) => x.finishAt === null);
  const finishAt = unknown ? null : projections.reduce((m, x) => Math.max(m, x.finishAt as number), opts.now);
  const promise = currentExpected(card);
  const promiseAt = promise ? ms(promise) : null;
  const slackMinutes =
    finishAt === null || promiseAt === null
      ? null
      : finishAt <= promiseAt
        ? workingMinutes(opts.calendar, finishAt, promiseAt)
        : -workingMinutes(opts.calendar, promiseAt, finishAt);
  const actionNeeded = projections.some((x) => needsAction(x.readiness));
  const blocked = projections.some((x) => x.readiness === 'spares_ordered' || x.readiness === 'at_vendor');
  let status: PriorityStatus;
  if (actionNeeded) status = 'action';
  else if (promiseAt !== null && opts.now > promiseAt) status = 'late';
  else if (slackMinutes !== null && slackMinutes < 0) status = 'will_be_late';
  else if (blocked && slackMinutes === null) status = 'blocked';
  else if (promiseAt === null) status = 'no_promise';
  else if (slackMinutes !== null && slackMinutes < opts.bufferHours * 60) status = 'at_risk';
  else if (blocked) status = 'blocked';
  else status = 'on_track';
  return { problems: projections, finishAt, promiseAt, slackMinutes, actionNeeded, status };
}

/** Ranking: action needed first (even with slack), then smallest slack; unknown slack after known; then oldest. */
export function rankPriority<T extends { projection: CardProjection; received_at: string }>(rows: T[]): T[] {
  const key = (r: T) => [r.projection.actionNeeded ? 0 : 1, r.projection.slackMinutes === null ? 1 : 0, r.projection.slackMinutes ?? 0, ms(r.received_at)];
  return [...rows].sort((a, b) => {
    const ka = key(a);
    const kb = key(b);
    for (let i = 0; i < ka.length; i += 1) if (ka[i] !== kb[i]) return ka[i] - kb[i];
    return 0;
  });
}

export interface WaitingInfo {
  /** Text shown on the board; null = being worked on. */
  reason: string | null;
  /** Worked out from the job card (true), or recorded by the advisor (false). */
  derived: boolean;
  since: string | null;
}

/** Why an open job card is waiting: a running stage = working; else the obvious reason; else the recorded one. */
export function waitingInfo(
  item: Pick<BoardItem, 'card' | 'problems' | 'stageLogs' | 'wait'>,
  reasons: Pick<WaitingReason, 'id' | 'name'>[],
): WaitingInfo {
  if (item.card.status !== 'open') return { reason: null, derived: true, since: null };
  if (item.stageLogs.some((l) => !l.ended_at)) return { reason: null, derived: true, since: null };
  const states = item.problems.map(problemReadiness).filter((s): s is ReadinessState => s !== null);
  const derived = (text: string): WaitingInfo => ({ reason: text, derived: true, since: null });
  if (states.includes('decision')) return derived('Awaiting the customer’s decision');
  if (item.problems.some((p) => p.approval !== 'declined' && p.needs_analysis && !p.analysis_done_at)) return derived('Analysis to do');
  if (states.includes('spares_not_checked') || states.includes('spares_to_order')) return derived('Spares to check or order');
  if (states.includes('to_send')) return derived('Work to send to the vendor');
  if (states.includes('spares_ordered')) return derived('Waiting for spares');
  if (states.includes('at_vendor')) return derived('At the vendor');
  if (item.wait) return { reason: reasons.find((r) => r.id === item.wait?.reason_id)?.name ?? 'Waiting', derived: false, since: item.wait.started_at };
  return { reason: null, derived: true, since: null };
}

/** Recorded waiting minutes per reason (clock time; open waits counted up to now). */
export function waitingByReason(waits: JobCardWait[], reasons: Pick<WaitingReason, 'id' | 'name'>[], now = Date.now()) {
  const out = new Map<string, { name: string; count: number; minutes: number }>();
  for (const w of waits) {
    const name = reasons.find((r) => r.id === w.reason_id)?.name ?? '—';
    const row = out.get(w.reason_id) ?? { name, count: 0, minutes: 0 };
    row.count += 1;
    row.minutes += Math.max(0, ((w.ended_at ? ms(w.ended_at) : now) - ms(w.started_at)) / 60000);
    out.set(w.reason_id, row);
  }
  return [...out.values()].sort((a, b) => b.minutes - a.minutes);
}

/** What to do, and where, for a problem that needs someone to act (KAN-104). */
export const READINESS_ACTION: Partial<Record<ReadinessState, string>> = {
  decision: 'get the customer’s decision (Quotation tab)',
  spares_not_checked: 'check the spares: in hand, none needed, or to order (Problems tab)',
  spares_to_order: 'order the spares and enter the expected date (Problems tab)',
  to_send: 'send the work to the vendor (Problems tab)',
};

export interface ActionItem {
  problemId: string;
  /** 1-based position of the problem on the job card. */
  number: number;
  description: string;
  action: string;
}

/** The problems that make a job card "Blocked: action needed", each with the action to take. */
export function actionItems(problems: (ReadyFields & Pick<Problem, 'id' | 'description'>)[]): ActionItem[] {
  return problems.flatMap((p, i) => {
    const state = problemReadiness(p);
    return state !== null && needsAction(state) ? [{ problemId: p.id, number: i + 1, description: p.description, action: READINESS_ACTION[state] as string }] : [];
  });
}
