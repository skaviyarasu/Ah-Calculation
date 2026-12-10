/**
 * Problem solving (KAN-97, TPS kaizen): status of a record and its countermeasures.
 * Plan (whys, root cause) → Do (countermeasures) → Check (did it work?) → Act (close or try again).
 * The database enforces the closing rules; these mirror them for the screen.
 */
import type { Countermeasure, Kaizen } from './types.ts';

export type KaizenStatus = 'analysing' | 'acting' | 'checking' | 'closed';

export const KAIZEN_STATUS_LABEL: Record<KaizenStatus, string> = {
  analysing: 'Analysing',
  acting: 'Acting',
  checking: 'Checking',
  closed: 'Closed',
};

export type CountermeasureState = 'open' | 'overdue' | 'done' | 'check_due' | 'effective' | 'not_effective';

export const COUNTERMEASURE_STATE_LABEL: Record<CountermeasureState, string> = {
  open: 'To do',
  overdue: 'Overdue',
  done: 'Done – check later',
  check_due: 'Check due',
  effective: 'Effective',
  not_effective: 'Not effective',
};

export const kaizenRef = (k: Pick<Kaizen, 'kaizen_no'>) => `PS-${k.kaizen_no}`;

/** Local calendar date as YYYY-MM-DD. */
export const localDate = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export function countermeasureState(cm: Pick<Countermeasure, 'due_date' | 'done_at' | 'check_on' | 'checked_at' | 'effective'>, today: string): CountermeasureState {
  if (cm.checked_at) return cm.effective ? 'effective' : 'not_effective';
  if (cm.done_at) return !cm.check_on || cm.check_on <= today ? 'check_due' : 'done';
  return cm.due_date < today ? 'overdue' : 'open';
}

/**
 * Analysing until there is a root cause and a countermeasure; acting while any countermeasure is
 * not done (or none worked); checking while done ones wait for their check.
 */
export function kaizenStatus(k: Pick<Kaizen, 'closed_at' | 'root_cause' | 'countermeasures'>): KaizenStatus {
  if (k.closed_at) return 'closed';
  if (!k.root_cause?.trim() || k.countermeasures.length === 0) return 'analysing';
  const notDone = k.countermeasures.some((c) => !c.done_at);
  const noneEffective = k.countermeasures.every((c) => c.checked_at && !c.effective);
  if (notDone || noneEffective) return 'acting';
  return 'checking';
}

/** Why the record can't be closed yet, or null. Same rules as the database trigger. */
export function kaizenCloseBlocker(k: Pick<Kaizen, 'closed_at' | 'root_cause' | 'countermeasures'>): string | null {
  if (k.closed_at) return 'Already closed';
  if (!k.root_cause?.trim()) return 'Give the root cause';
  if (k.countermeasures.length === 0) return 'Add a countermeasure';
  const unchecked = k.countermeasures.filter((c) => !c.checked_at).length;
  if (unchecked) return unchecked === 1 ? '1 countermeasure is not done and checked' : `${unchecked} countermeasures are not done and checked`;
  if (!k.countermeasures.some((c) => c.effective)) return 'No countermeasure was effective; add another';
  return null;
}

/** Countermeasures needing attention today: overdue, or due for their check. */
export function attentionCount(k: Pick<Kaizen, 'closed_at' | 'countermeasures'>, today: string): { overdue: number; checkDue: number } {
  if (k.closed_at) return { overdue: 0, checkDue: 0 };
  const states = k.countermeasures.map((c) => countermeasureState(c, today));
  return { overdue: states.filter((s) => s === 'overdue').length, checkDue: states.filter((s) => s === 'check_due').length };
}
