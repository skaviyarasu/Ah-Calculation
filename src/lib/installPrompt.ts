/**
 * "Install app": the web app installed on a phone or PC (Progressive Web App).
 *  - Chrome / Edge / Samsung Internet fire `beforeinstallprompt`; we keep it and show our own
 *    button, which opens the browser's install dialog.
 *  - iPhone / iPad Safari has no install dialog: users add it with Share → Add to Home Screen.
 *  - Already installed (opened from the home screen): no button.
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

export const IOS_INSTALL_HELP = 'To install: tap the Share button (square with an arrow) in Safari, then "Add to Home Screen".';

export function useInstallPrompt() {
  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(null);
  const [installed, setInstalled] = useState(isStandalone);

  useEffect(() => {
    const onPrompt = (e: Event) => {
      e.preventDefault(); // show our button instead of the browser's mini bar
      setDeferred(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setInstalled(true);
      setDeferred(null);
    };
    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  const install = useCallback(async () => {
    if (!deferred) return;
    await deferred.prompt();
    await deferred.userChoice;
    setDeferred(null); // a prompt can be used once
  }, [deferred]);

  const ios = typeof navigator !== 'undefined' && isIos(navigator.userAgent, navigator.maxTouchPoints);
  return {
    /** Show an "Install app" button. */
    canInstall: !installed && (deferred !== null || ios),
    /** Safari on iPhone/iPad: show IOS_INSTALL_HELP instead of a dialog. */
    needsIosHelp: !installed && deferred === null && ios,
    install,
  };
}
