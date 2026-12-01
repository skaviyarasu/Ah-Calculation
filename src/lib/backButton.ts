/**
 * Android back button in the mobile app. Screens register what "back" means for them
 * (close a menu, leave a detail page); the newest registration that handles it wins.
 * When nothing handles it, the app goes to the background (like other Android apps).
 * In the browser this does nothing.
 */
import { useEffect, useRef } from 'react';
import { Capacitor } from '@capacitor/core';

/** Returns true when it handled the back press. */
type BackHandler = () => boolean;

const handlers: BackHandler[] = [];
let listening = false;

/** Runs the newest handler first; exported for tests. */
export function handleBack(): boolean {
  for (let i = handlers.length - 1; i >= 0; i--) {
    if (handlers[i]()) return true;
  }
  return false;
}

/** Registers a handler; returns the function that removes it. */
export function addBackHandler(handler: BackHandler): () => void {
  handlers.push(handler);
  return () => {
    const i = handlers.lastIndexOf(handler);
    if (i >= 0) handlers.splice(i, 1);
  };
}

async function listen(): Promise<void> {
  if (listening || !Capacitor.isNativePlatform() || Capacitor.getPlatform() !== 'android') return;
  listening = true;
  const { App } = await import('@capacitor/app');
  await App.addListener('backButton', () => {
    if (!handleBack()) App.minimizeApp();
  });
}

/**
 * While `active`, the back button calls `onBack` (and goes no further).
 * Example: useBackButton(drawerOpen, () => setDrawerOpen(false)).
 */
export function useBackButton(active: boolean, onBack: () => void): void {
  const latest = useRef(onBack);
  latest.current = onBack;
  useEffect(() => {
    listen();
    if (!active) return undefined;
    return addBackHandler(() => {
      latest.current();
      return true;
    });
  }, [active]);
}
