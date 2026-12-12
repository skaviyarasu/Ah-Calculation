/**
 * Comebacks and follow-up (KAN-102, TPS: a repeat repair is the clearest quality signal).
 *
 * - A comeback: a problem matched (in the database) to an approved problem of the same type on an
 *   earlier job card for the same vehicle/unit, delivered within the service type's window. The
 *   advisor confirms it (starts a problem-solving record) or dismisses it with a reason.
 * - Comeback rate: confirmed comebacks over problems delivered, per technician and problem type of
 *   the earlier problem.
 * - Follow-up: due a set number of days after delivery until the customer is reached.
 */
import type { ComebackState, FollowUpItem, FollowUpOutcome, Problem } from './types.ts';

export const COMEBACK_LABEL: Record<ComebackState, string> = {
  suggested: 'Possible comeback',
  confirmed: 'Comeback',
  dismissed: 'Not a comeback',
};

export const FOLLOW_UP_OUTCOME_LABEL: Record<FollowUpOutcome, string> = {
  all_well: 'All well',
  problem: 'Has a problem',
};

export interface RateRow {
  key: string;
  delivered: number;
  comebacks: number;
}

/**
 * Comeback rate per group: delivered approved problems, and how many of them came back
 * (a confirmed comeback points at them).
 */
export function comebackRate(
  delivered: Pick<Problem, 'id' | 'approval' | 'technician_id' | 'problem_type_id'>[],
  cameBack: Set<string>,
  groupBy: 'technician_id' | 'problem_type_id',
): RateRow[] {
  const rows = new Map<string, RateRow>();
  for (const p of delivered) {
    if (p.approval !== 'approved') continue;
    const key = p[groupBy] ?? '';
    const row = rows.get(key) ?? { key, delivered: 0, comebacks: 0 };
    row.delivered += 1;
    if (cameBack.has(p.id)) row.comebacks += 1;
    rows.set(key, row);
  }
  return [...rows.values()].sort((a, b) => b.comebacks / b.delivered - a.comebacks / a.delivered || b.delivered - a.delivered);
}

export type FollowUpStatus = 'upcoming' | 'due' | 'retry';

/** upcoming = not due yet; due = due, not tried; retry = tried but the customer was not reached. */
export function followUpStatus(item: Pick<FollowUpItem, 'dueAt' | 'attempts'>, now = Date.now()): FollowUpStatus {
  if (Date.parse(item.dueAt) > now) return 'upcoming';
  return item.attempts.length > 0 ? 'retry' : 'due';
}

/** Due first (oldest due date first), then retries, then upcoming. */
export function sortFollowUps<T extends Pick<FollowUpItem, 'dueAt' | 'attempts'>>(items: T[], now = Date.now()): T[] {
  const rank: Record<FollowUpStatus, number> = { due: 0, retry: 1, upcoming: 2 };
  return [...items].sort((a, b) => rank[followUpStatus(a, now)] - rank[followUpStatus(b, now)] || a.dueAt.localeCompare(b.dueAt));
}

/** KAN-115: a rework can be linked by hand while the card is open and the problem has no comeback, or the suggested one was dismissed. */
export const canLinkRework = (problem: Pick<Problem, 'comeback_state'>, editable: boolean): boolean =>
  editable && (problem.comeback_state == null || problem.comeback_state === 'dismissed');

/** Why the rework link can't be saved yet (null = it can). */
export function reworkLinkError(earlierProblemId: string, note: string): string | null {
  if (!earlierProblemId) return 'Pick the earlier job card and problem.';
  if (!note.trim()) return 'Say why this is a rework of that job.';
  return null;
}
