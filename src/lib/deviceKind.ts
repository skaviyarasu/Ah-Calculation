/**
 * KAN-114: laptop-only work. Pack manufacturing (Job Optimizer) and Cell grading use large tables,
 * report files and uploads, so they are offered only on a laptop or PC, never on a phone or tablet.
 *
 * A phone or tablet is a device whose main input is touch: no mouse or touchpad that can hover.
 * A laptop with a touch screen still has a touchpad, so it keeps everything.
 */
import { useEffect, useState } from 'react';

export const TOUCH_ONLY_QUERY = '(hover: none) and (pointer: coarse)';

/** Menu groups shown only on a laptop. */
export const LAPTOP_ONLY_GROUPS: ReadonlySet<string> = new Set(['pack', 'grading']);

/** Pages of those groups; they do not open on a phone or tablet. */
export const LAPTOP_ONLY_VIEWS: ReadonlySet<string> = new Set(['ah-balancer', 'pack-balancing', 'cell-grouping', 'resume-check', 'grading-history', 'unassigned-cells']);

export const LAPTOP_ONLY_NOTICE = {
  title: 'Pack manufacturing and cell grading open on a laptop',
  next: 'Next: open Genie on a laptop or PC to use them.',
};

/** True on a phone or tablet (touch is the main input). */
export function isTouchOnlyDevice(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia(TOUCH_ONLY_QUERY).matches;
}

/** The menu without the laptop-only groups on a phone or tablet. */
export function forDevice<G extends { id: string }>(groups: G[], touchOnly: boolean): G[] {
  return touchOnly ? groups.filter((g) => !LAPTOP_ONLY_GROUPS.has(g.id)) : groups;
}

/** Whether a page may be shown on this device. */
export const viewAllowedOnDevice = (view: string, touchOnly: boolean): boolean => !(touchOnly && LAPTOP_ONLY_VIEWS.has(view));

/** Follows the device kind (e.g. a tablet docked to a keyboard and touchpad). */
export function useTouchOnlyDevice(): boolean {
  const [touchOnly, setTouchOnly] = useState(isTouchOnlyDevice);
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia(TOUCH_ONLY_QUERY);
    const onChange = () => setTouchOnly(mq.matches);
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, []);
  return touchOnly;
}
