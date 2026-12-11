import React from 'react';
import { usePullToRefresh } from '../hooks/usePullToRefresh.ts';
import { PULL_LABEL, PULL_THRESHOLD } from '../lib/pullToRefresh.ts';

/**
 * Pull down to refresh (KAN-112): an indicator at the top of the screen that follows the finger;
 * letting go past the line calls onRefresh. Shown only while pulling or refreshing.
 */
export default function PullToRefresh({ onRefresh }: { onRefresh: () => void }) {
  const { distance, phase } = usePullToRefresh(onRefresh);
  const visible = phase !== 'idle';
  const offset = phase === 'refreshing' ? PULL_THRESHOLD : distance;
  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 top-0 z-[60] flex justify-center"
      style={{ transform: `translateY(${Math.max(0, offset - 40)}px)`, transition: phase === 'pulling' || phase === 'ready' ? 'none' : 'transform 200ms ease-out' }}
    >
      {visible && (
        <div className="mt-2 flex items-center gap-2 rounded-full border border-genie-border bg-genie-surface px-4 py-2 text-sm font-medium leading-[1.4] text-genie-text shadow-md">
          <span
            aria-hidden="true"
            className={`inline-block text-base ${phase === 'refreshing' ? 'animate-spin' : ''}`}
            style={phase === 'refreshing' ? undefined : { transform: `rotate(${Math.min(1, distance / PULL_THRESHOLD) * 180}deg)` }}
          >
            {phase === 'refreshing' ? '↻' : '↓'}
          </span>
          <span>{PULL_LABEL[phase]}</span>
        </div>
      )}
    </div>
  );
}
