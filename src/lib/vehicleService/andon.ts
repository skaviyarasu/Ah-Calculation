/**
 * Andon board rules (KAN-96, Toyota Production System): every job card in the shop gets a colour
 * from what is happening now, so abnormalities are seen while there is still time to act.
 *   red   = abnormal: work running past target + tolerance, delivery overdue, a deviation without a
 *           reason, or an open andon call;
 *   amber = at risk: 80 % of a target used, or the delivery promise within 4 working hours;
 * Phase time and "due soon" count shop working hours (KAN-100) when a calendar is given.
 *   green = on plan.
 */
import { workingMinutes } from './calendar.ts';
import { contactPrompt } from './customerContact.ts';
import { currentExpected } from './delivery.ts';
import { formatMinutes, logMinutes } from './durations.ts';
import { PHASES, PHASE_LABEL } from './phase.ts';
import { problemTimes, stageTimes } from './timeline.ts';
import type { AndonCallRow, BoardItem, DeviationReason, JobCardPhase, PhaseLimit, ServiceStage, ShopCalendar } from './types.ts';

export type AndonLevel = 'green' | 'amber' | 'red';

/** Share of a target at which a card turns amber. */
export const AMBER_SHARE = 0.8;
/** A delivery promise this close (working minutes) turns the card amber. */
export const DUE_SOON_MINUTES = 4 * 60;

export interface AndonSignal {
  level: Exclude<AndonLevel, 'green'>;
  text: string;
  /** Set for an open andon call. */
  callId?: string;
}

const RANK: Record<AndonLevel, number> = { green: 0, amber: 1, red: 2 };

/** Level of a running target: red past target + tolerance, amber from 80 % of it. */
export function targetLevel(plannedMinutes: number | null, actualMinutes: number, tolerancePct: number): AndonLevel {
  if (plannedMinutes === null || !(plannedMinutes > 0)) return 'green';
  if (actualMinutes > plannedMinutes * (1 + tolerancePct / 100)) return 'red';
  return actualMinutes >= plannedMinutes * AMBER_SHARE ? 'amber' : 'green';
}

export interface AndonContext {
  stages: ServiceStage[];
  limits: PhaseLimit[];
  tolerancePct: number;
  stageName: (id: string) => string;
  reasonName: (id: string) => string;
  now: Date;
  /** The card's shop calendar; without one, clock time. */
  calendar?: ShopCalendar | null;
}

export interface AndonState {
  level: AndonLevel;
  signals: AndonSignal[];
  /** Minutes to the current delivery promise (negative = overdue); null = none. */
  minutesToPromise: number | null;
}

/** The colour of one job card on the board, with the reasons for it (worst first). */
export function andonState(item: BoardItem, ctx: AndonContext): AndonState {
  const { card } = item;
  const signals: AndonSignal[] = [];
  const add = (level: AndonLevel, text: string, callId?: string) => {
    if (level !== 'green') signals.push({ level, text, callId });
  };

  for (const call of item.openCalls) add('red', `Andon: ${ctx.reasonName(call.reason_id)}${call.acknowledged_at ? ' (acknowledged)' : ''}`, call.id);
  if (item.unexplainedDeviations > 0) {
    add('red', item.unexplainedDeviations === 1 ? '1 deviation needs a reason' : `${item.unexplainedDeviations} deviations need a reason`);
  }

  const promise = currentExpected(card);
  const minutesToPromise = promise && !card.delivered_at ? (Date.parse(promise) - ctx.now.getTime()) / 60000 : null;
  if (minutesToPromise !== null) {
    if (minutesToPromise < 0) add('red', `Delivery overdue by ${formatMinutes(-minutesToPromise)}`);
    else {
      const working = workingMinutes(ctx.calendar ?? null, ctx.now, promise as string);
      if (working <= DUE_SOON_MINUTES) add('amber', ctx.calendar ? `Delivery due in ${formatMinutes(working)} of working time` : `Delivery due in ${formatMinutes(minutesToPromise)}`);
    }
  }

  const tell = contactPrompt(card, item, item.contacts, ctx.now, ctx.calendar ?? null);
  if (tell) add('amber', tell.notReached ? 'Customer not reached yet – try again' : 'Customer not told');

  if (card.status === 'open') {
    for (const row of stageTimes(item.stageLogs, ctx.stages, ctx.now).filter((r) => r.running)) {
      const level = targetLevel(row.plannedMinutes, row.actualMinutes, ctx.tolerancePct);
      add(level, `${ctx.stageName(row.stageId)} ${formatMinutes(row.actualMinutes)} of ${formatMinutes(row.plannedMinutes ?? 0)}`);
    }
    for (const row of problemTimes(item.stageLogs, item.problems, ctx.now).filter((r) => r.running)) {
      const level = targetLevel(row.plannedMinutes, row.actualMinutes, ctx.tolerancePct);
      const n = item.problems.findIndex((p) => p.id === row.problemId) + 1;
      add(level, `Problem ${n}: ${formatMinutes(row.actualMinutes)} of ${formatMinutes(row.plannedMinutes ?? 0)} estimated`);
    }
    if (item.phaseEntry) {
      const limit = ctx.limits.find((l) => l.phase === item.phaseEntry?.phase);
      const inPhase = ctx.calendar ? workingMinutes(ctx.calendar, item.phaseEntry.entered_at, ctx.now) : logMinutes({ started_at: item.phaseEntry.entered_at, ended_at: null }, ctx.now);
      const level = targetLevel(limit ? limit.limit_hours * 60 : null, inPhase, ctx.tolerancePct);
      add(level, `${PHASE_LABEL[item.phaseEntry.phase]} ${formatMinutes(inPhase)} of ${formatMinutes(limit ? limit.limit_hours * 60 : 0)}`);
    }
  }

  signals.sort((a, b) => RANK[b.level] - RANK[a.level]);
  const level: AndonLevel = signals.some((s) => s.level === 'red') ? 'red' : signals.length ? 'amber' : 'green';
  return { level, signals, minutesToPromise };
}

export type BoardColumnId = JobCardPhase | 'awaiting_delivery';

export const BOARD_COLUMN_LABEL: Record<BoardColumnId, string> = { ...PHASE_LABEL, awaiting_delivery: 'Completed – awaiting delivery' };

export const boardColumnOf = (item: Pick<BoardItem, 'card'>): BoardColumnId => (item.card.status === 'open' ? item.card.phase : 'awaiting_delivery');

export interface BoardColumn<T> {
  id: BoardColumnId;
  items: T[];
  red: number;
  amber: number;
}

/**
 * Cards per column in process order (columns without cards are left out unless listed in `always`).
 * Within a column: red, then amber, then green; then the nearest delivery promise first (no promise last).
 */
export function boardColumns<T extends { item: BoardItem; state: AndonState }>(cards: T[], always: BoardColumnId[] = []): BoardColumn<T>[] {
  const order: BoardColumnId[] = [...PHASES, 'awaiting_delivery'];
  return order
    .map((id) => {
      const items = cards
        .filter((c) => boardColumnOf(c.item) === id)
        .sort(
          (a, b) =>
            RANK[b.state.level] - RANK[a.state.level] ||
            (a.state.minutesToPromise ?? Infinity) - (b.state.minutesToPromise ?? Infinity) ||
            a.item.card.received_at.localeCompare(b.item.card.received_at),
        );
      return { id, items, red: items.filter((c) => c.state.level === 'red').length, amber: items.filter((c) => c.state.level === 'amber').length };
    })
    .filter((col) => col.items.length > 0 || always.includes(col.id));
}

export interface AndonReasonStats {
  reasonId: string;
  name: string;
  calls: number;
  open: number;
  /** Average minutes from raised to acknowledged / resolved (answered calls only); null = none yet. */
  avgToAcknowledge: number | null;
  avgToResolve: number | null;
}

const avg = (values: number[]) => (values.length ? values.reduce((t, v) => t + v, 0) / values.length : null);
const minutes = (from: string, to: string) => (Date.parse(to) - Date.parse(from)) / 60000;

/** Andon calls per reason with response times, most calls first. */
export function andonStats(calls: Pick<AndonCallRow, 'reason_id' | 'raised_at' | 'acknowledged_at' | 'resolved_at'>[], reasons: DeviationReason[]): AndonReasonStats[] {
  const ids = [...new Set(calls.map((c) => c.reason_id))];
  return ids
    .map((reasonId) => {
      const own = calls.filter((c) => c.reason_id === reasonId);
      return {
        reasonId,
        name: reasons.find((r) => r.id === reasonId)?.name ?? 'Unknown reason',
        calls: own.length,
        open: own.filter((c) => !c.resolved_at).length,
        avgToAcknowledge: avg(own.filter((c) => c.acknowledged_at).map((c) => minutes(c.raised_at, c.acknowledged_at as string))),
        avgToResolve: avg(own.filter((c) => c.resolved_at).map((c) => minutes(c.raised_at, c.resolved_at as string))),
      };
    })
    .sort((a, b) => b.calls - a.calls || a.name.localeCompare(b.name));
}
