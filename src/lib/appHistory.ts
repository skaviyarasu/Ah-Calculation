/**
 * Pages and the mobile menu in the browser history, so the phone's back button (and the
 * browser's) steps back through them instead of leaving the installed app at once.
 *
 *  - Opening a page pushes { view }. Opening the menu pushes { view, drawer: true }.
 *  - Picking a page from the open menu replaces the menu entry (one back = previous page).
 *  - Redirects (no access to a page) replace the entry, so back never returns to it.
 * The URL does not change.
 */

export interface AppHistoryState {
  view?: string;
  drawer?: boolean;
  /** An open detail inside the page, e.g. a job card (KAN-106): back closes it. */
  detail?: string;
}

export type HistoryAction = 'push' | 'replace' | 'none';

/** How to record a move to `view` from the current history entry. */
export function viewAction(current: AppHistoryState | null | undefined, view: string): HistoryAction {
  if (current?.drawer) return 'replace';
  if (current?.view === view) return 'none';
  return current?.view ? 'push' : 'replace';
}

const state = (): AppHistoryState => (window.history.state ?? {}) as AppHistoryState;

/** The user opened a page (menu, command palette). */
export function recordView(view: string): void {
  const action = viewAction(state(), view);
  if (action === 'push') window.history.pushState({ view }, '');
  else if (action === 'replace') window.history.replaceState({ view }, '');
}

/** The app changed page by itself (redirect): keep the entry in step without adding one. */
export function syncView(view: string): void {
  const s = state();
  if (!s.drawer && s.view !== view) window.history.replaceState({ view }, '');
}

export function recordDrawerOpen(): void {
  if (!state().drawer) window.history.pushState({ ...state(), drawer: true }, '');
}

/** Closing the menu without picking a page: drop its entry. */
export function closeDrawerEntry(): void {
  if (state().drawer) window.history.back();
}

/** How to record opening (id) or closing (null) a detail inside the page. */
export function detailAction(current: AppHistoryState | null | undefined, id: string | null): HistoryAction | 'back' {
  if (id === null) return current?.detail ? 'back' : 'none';
  if (current?.detail === id) return 'none';
  return current?.detail ? 'replace' : 'push';
}

/** Opening or closing a detail (job card) inside the current page, as a history entry. */
export function recordDetail(id: string | null): void {
  const s = state();
  const action = detailAction(s, id);
  if (action === 'push') window.history.pushState({ view: s.view, detail: id }, '');
  else if (action === 'replace') window.history.replaceState({ view: s.view, detail: id }, '');
  else if (action === 'back') window.history.back();
}

export const currentHistoryState = state;

/**
 * After a refresh (KAN-112): the browser keeps the history entry, so the page and the open detail
 * come back. The menu is closed after a refresh, so its flag is dropped from the entry.
 */
export function restoreState(): AppHistoryState {
  const s = state();
  if (!s.drawer) return s;
  const rest: AppHistoryState = { ...s };
  delete rest.drawer;
  window.history.replaceState(rest, '');
  return rest;
}

/** The page to open on start: the restored one, or the default. */
export const startView = (s: AppHistoryState | null | undefined, fallback: string): string => (typeof s?.view === 'string' && s.view ? s.view : fallback);
