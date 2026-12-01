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

export const currentHistoryState = state;
