import { describe, expect, it } from 'vitest';
import { landingView } from '../../src/lib/landing';

const optimizer = { items: [{ id: 'ah-balancer' }] };
const grading = { items: [{ id: 'cell-grouping' }] };
const service = { items: [{ id: 'job-cards' }, { id: 'service-setup' }] };

describe('landing page (KAN-168)', () => {
  it('opens Job Optimizer for people who may use it', () => {
    expect(landingView([optimizer, grading, service], false)).toBe('ah-balancer');
  });
  it('without Job Optimizer opens the first page in the menu, not Job Optimizer', () => {
    expect(landingView([service], false)).toBe('job-cards');
    expect(landingView([grading, service], false)).toBe('cell-grouping');
  });
  it('on a phone opens the first page there even with Job Optimizer', () => {
    expect(landingView([service], true)).toBe('job-cards');
  });
  it('no pages at all: nothing to open', () => {
    expect(landingView([], false)).toBeNull();
  });
});
