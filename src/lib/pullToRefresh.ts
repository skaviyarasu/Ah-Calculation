/**
 * Pull down to refresh (KAN-112): the installed app has no browser pull-to-refresh, so the app
 * has its own. Pure helpers, so the rules can be tested without a browser.
 */

/** Pull this far (px, after resistance) and let go to refresh. */
export const PULL_THRESHOLD = 64;
/** The indicator stops moving here. */
export const PULL_MAX = 96;

/** Finger movement → indicator distance, with resistance. Sideways or upward moves do not pull. */
export function pullDistance(dy: number, dx = 0): number {
  if (dy <= 0 || Math.abs(dx) > dy) return 0;
  return Math.min(PULL_MAX, dy * 0.5);
}

/** The part of an element the pull rules look at (a DOM Element fits). */
export interface PullNode {
  tagName?: string;
  isContentEditable?: boolean;
  scrollTop?: number;
  scrollHeight?: number;
  clientHeight?: number;
  parentElement?: PullNode | null;
}

const FIELDS = new Set(['INPUT', 'TEXTAREA', 'SELECT']);

/**
 * Whether a pull may start from this touch: the page is at the top, the touch is not in a text field,
 * and no box around the touch is scrolled down (that box scrolls instead). overflowY gives an element's
 * computed overflow-y.
 */
export function canStartPull(target: PullNode | null, pageScrollY: number, overflowY: (el: PullNode) => string): boolean {
  if (pageScrollY > 0) return false;
  for (let el = target; el; el = el.parentElement ?? null) {
    if ((el.tagName && FIELDS.has(el.tagName.toUpperCase())) || el.isContentEditable) return false;
    const scrolls = (el.scrollHeight ?? 0) > (el.clientHeight ?? 0) && /auto|scroll/.test(overflowY(el));
    if (scrolls && (el.scrollTop ?? 0) > 0) return false;
  }
  return true;
}

export type PullPhase = 'idle' | 'pulling' | 'ready' | 'refreshing';

export const PULL_LABEL: Record<PullPhase, string> = {
  idle: '',
  pulling: 'Pull to refresh',
  ready: 'Release to refresh',
  refreshing: 'Refreshing…',
};
