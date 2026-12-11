import { describe, expect, it } from 'vitest';
import { startView } from '../../src/lib/appHistory.ts';
import { PULL_MAX, PULL_THRESHOLD, canStartPull, pullDistance } from '../../src/lib/pullToRefresh.ts';
import type { PullNode } from '../../src/lib/pullToRefresh.ts';

// KAN-112: same page after a refresh; pull down to refresh.
describe('page after a refresh', () => {
  it('reopens the page kept in the history entry', () => {
    expect(startView({ view: 'service-my-work', detail: 'jc1' }, 'ah-balancer')).toBe('service-my-work');
  });
  it('opens the default page on a fresh start', () => {
    expect(startView(null, 'ah-balancer')).toBe('ah-balancer');
    expect(startView({}, 'ah-balancer')).toBe('ah-balancer');
  });
});

describe('pull distance', () => {
  it('follows the finger with resistance, up to a maximum', () => {
    expect(pullDistance(100)).toBe(50);
    expect(pullDistance(1000)).toBe(PULL_MAX);
    expect(pullDistance(2 * PULL_THRESHOLD)).toBe(PULL_THRESHOLD);
  });
  it('does not pull on upward or mostly sideways moves', () => {
    expect(pullDistance(-40)).toBe(0);
    expect(pullDistance(30, 60)).toBe(0);
  });
});

describe('when a pull may start', () => {
  const node = (over: Partial<PullNode> = {}, parent: PullNode | null = null): PullNode => ({ tagName: 'DIV', scrollTop: 0, scrollHeight: 100, clientHeight: 100, parentElement: parent, ...over });
  const style = (scrolling: PullNode | null) => (el: PullNode) => (el === scrolling ? 'auto' : 'visible');
  const body = node({ tagName: 'BODY' });

  it('from the top of the page', () => {
    expect(canStartPull(node({}, body), 0, style(null))).toBe(true);
  });
  it('not when the page is scrolled down', () => {
    expect(canStartPull(node({}, body), 120, style(null))).toBe(false);
  });
  it('not from a text field', () => {
    expect(canStartPull(node({ tagName: 'input' }, body), 0, style(null))).toBe(false);
    expect(canStartPull(node({ tagName: 'SELECT' }, body), 0, style(null))).toBe(false);
    expect(canStartPull(node({ isContentEditable: true }, body), 0, style(null))).toBe(false);
  });
  it('not inside a box that is scrolled down; yes when that box is at its top', () => {
    const box = node({ scrollTop: 40, scrollHeight: 800, clientHeight: 300 }, body);
    expect(canStartPull(node({}, box), 0, style(box))).toBe(false);
    const boxAtTop = node({ scrollTop: 0, scrollHeight: 800, clientHeight: 300 }, body);
    expect(canStartPull(node({}, boxAtTop), 0, style(boxAtTop))).toBe(true);
  });
});
