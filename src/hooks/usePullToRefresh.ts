import { useEffect, useRef, useState } from 'react';
import { PULL_THRESHOLD, canStartPull, pullDistance } from '../lib/pullToRefresh.ts';
import type { PullNode, PullPhase } from '../lib/pullToRefresh.ts';

/** How long the indicator says "Refreshing…" after the page has been reloaded. */
const SHOW_MS = 700;

/**
 * Pull down from the top of the page to refresh (KAN-112), on touch screens. Not while a dialog
 * (the menu) is open. Returns the indicator distance and phase.
 */
export function usePullToRefresh(onRefresh: () => void): { distance: number; phase: PullPhase } {
  const [distance, setDistance] = useState(0);
  const [phase, setPhase] = useState<PullPhase>('idle');
  const start = useRef<{ x: number; y: number } | null>(null);
  const pulled = useRef(0);
  const refresh = useRef(onRefresh);
  refresh.current = onRefresh;

  useEffect(() => {
    const overflowY = (el: PullNode) => (el instanceof Element ? getComputedStyle(el).overflowY : '');
    const reset = () => {
      start.current = null;
      pulled.current = 0;
      setDistance(0);
    };
    const onStart = (e: TouchEvent) => {
      if (e.touches.length !== 1 || document.querySelector('[aria-modal="true"]')) return;
      if (!canStartPull(e.target as unknown as PullNode, window.scrollY, overflowY)) return;
      start.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
    };
    const onMove = (e: TouchEvent) => {
      if (!start.current) return;
      const d = pullDistance(e.touches[0].clientY - start.current.y, e.touches[0].clientX - start.current.x);
      if (d === 0 && pulled.current === 0) {
        // Scrolling up or sideways: not a pull.
        if (e.touches[0].clientY < start.current.y || Math.abs(e.touches[0].clientX - start.current.x) > 10) start.current = null;
        return;
      }
      if (e.cancelable) e.preventDefault(); // keep the page still while pulling
      pulled.current = d;
      setDistance(d);
      setPhase(d >= PULL_THRESHOLD ? 'ready' : 'pulling');
    };
    const onEnd = () => {
      if (!start.current) return;
      const ready = pulled.current >= PULL_THRESHOLD;
      reset();
      if (!ready) {
        setPhase('idle');
        return;
      }
      setPhase('refreshing');
      refresh.current();
      window.setTimeout(() => setPhase('idle'), SHOW_MS);
    };
    window.addEventListener('touchstart', onStart, { passive: true });
    window.addEventListener('touchmove', onMove, { passive: false });
    window.addEventListener('touchend', onEnd);
    window.addEventListener('touchcancel', onEnd);
    return () => {
      window.removeEventListener('touchstart', onStart);
      window.removeEventListener('touchmove', onMove);
      window.removeEventListener('touchend', onEnd);
      window.removeEventListener('touchcancel', onEnd);
    };
  }, []);

  return { distance, phase };
}
