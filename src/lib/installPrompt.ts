/**
 * "Install app": the web app installed on a phone or PC (Progressive Web App).
 *  - Chrome / Edge / Samsung Internet fire `beforeinstallprompt` once, early in the page load;
 *    captureInstallPrompt() (called in main.jsx before React renders) keeps it, so the button
 *    works even when the event fires before sign-in or before the app shell mounts (KAN-119).
 *  - No event on Android (Chrome has not offered it yet, or the app is already installed):
 *    the button explains Chrome's menu → "Add to home screen" → Install.
 *  - iPhone / iPad Safari has no install dialog: users add it with Share → Add to Home Screen.
 *  - Already installed and opened from the home screen: no button.
 */
import { useCallback, useEffect, useState } from 'react';

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export function isStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  return window.matchMedia?.('(display-mode: standalone)').matches || (window.navigator as Navigator & { standalone?: boolean }).standalone === true;
}

/** iPhone / iPad (iPadOS reports itself as a Mac with touch). */
export function isIos(userAgent: string, maxTouchPoints = 0): boolean {
  return /iPhone|iPad|iPod/i.test(userAgent) || (/Macintosh/i.test(userAgent) && maxTouchPoints > 1);
}

export function isAndroid(userAgent: string): boolean {
  return /Android/i.test(userAgent);
}

export const IOS_INSTALL_HELP = 'To install: tap the Share button (square with an arrow) in Safari, then "Add to Home Screen".';
export const ANDROID_INSTALL_HELP =
  'To install: tap the menu (⋮) at the top right of Chrome, then "Add to home screen" and choose Install. If the menu shows "Open app" instead, the app is already installed: open it from your home screen.';

// One store for the whole page, filled from the first moment the page runs.
let deferred: BeforeInstallPromptEvent | null = null;
let installed = isStandalone();
const listeners = new Set<() => void>();
let capturing = false;
const notify = () => listeners.forEach((l) => l());

/** Start listening for the browser's install offer. Call once, before the app renders. */
export function captureInstallPrompt(): void {
  if (capturing || typeof window === 'undefined') return;
  capturing = true;
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault(); // show our button instead of the browser's mini bar
    deferred = e as BeforeInstallPromptEvent;
    notify();
  });
  window.addEventListener('appinstalled', () => {
    installed = true;
    deferred = null;
    notify();
  });
}

export type InstallHelp = 'ios' | 'android' | null;

export function useInstallPrompt() {
  captureInstallPrompt(); // in case main.jsx did not (tests, other entry points)
  const [, rerender] = useState(0);
  useEffect(() => {
    const l = () => rerender((n) => n + 1);
    listeners.add(l);
    return () => {
      listeners.delete(l);
    };
  }, []);

  const install = useCallback(async () => {
    const event = deferred;
    if (!event) return;
    await event.prompt();
    await event.userChoice;
    deferred = null; // a prompt can be used once
    notify();
  }, []);

  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  const ios = typeof navigator !== 'undefined' && isIos(ua, navigator.maxTouchPoints);
  const android = isAndroid(ua);
  const help: InstallHelp = installed || deferred ? null : ios ? 'ios' : android ? 'android' : null;
  return {
    /** Show an "Install app" button. */
    canInstall: !installed && (deferred !== null || help !== null),
    /** No install dialog to open: show these steps instead. */
    help,
    install,
  };
}

/** Notice to show when there is no install dialog to open (KindNotice title + next step). */
export function installHelpNotice(help: InstallHelp): { title: string; next: string } | null {
  if (help === 'ios') return { title: 'Install on iPhone or iPad', next: IOS_INSTALL_HELP };
  if (help === 'android') return { title: 'Install on Android', next: ANDROID_INSTALL_HELP };
  return null;
}
