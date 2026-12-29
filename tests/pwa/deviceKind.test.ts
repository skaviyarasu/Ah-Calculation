import { afterEach, describe, expect, it, vi } from 'vitest';
import { LAPTOP_ONLY_VIEWS, TOUCH_ONLY_QUERY, forDevice, isTouchOnlyDevice, viewAllowedOnDevice } from '../../src/lib/deviceKind.ts';

const groups = [
  { id: 'pack', items: [{ id: 'ah-balancer' }] },
  { id: 'grading', items: [{ id: 'cell-grouping' }] },
  { id: 'service', items: [{ id: 'service-my-work' }, { id: 'job-cards' }] },
  { id: 'setup', items: [{ id: 'admin' }] },
];

describe('laptop-only pages (KAN-114)', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('hides Pack manufacturing and Cell grading on a phone or tablet only', () => {
    expect(forDevice(groups, true).map((g) => g.id)).toEqual(['service', 'setup']);
    expect(forDevice(groups, false)).toEqual(groups);
  });

  it('does not open their pages on a phone or tablet', () => {
    for (const view of ['ah-balancer', 'cell-grouping', 'resume-check', 'grading-history', 'unassigned-cells']) {
      expect(LAPTOP_ONLY_VIEWS.has(view)).toBe(true);
      expect(viewAllowedOnDevice(view, true)).toBe(false);
      expect(viewAllowedOnDevice(view, false)).toBe(true);
    }
    expect(viewAllowedOnDevice('job-cards', true)).toBe(true);
    expect(viewAllowedOnDevice('service-my-work', true)).toBe(true);
  });

  it('treats a touch-only device as a phone or tablet, and a device with a touchpad as a laptop', () => {
    const stub = (matches: boolean) =>
      vi.stubGlobal('window', { matchMedia: (q: string) => ({ matches: q === TOUCH_ONLY_QUERY && matches }) });
    stub(true);
    expect(isTouchOnlyDevice()).toBe(true);
    stub(false);
    expect(isTouchOnlyDevice()).toBe(false);
  });
});
