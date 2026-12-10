import { describe, expect, it } from 'vitest';
import { contactPrompt, contactTrigger } from '../../src/lib/vehicleService/index.ts';
import type { CustomerContact, JobCard } from '../../src/lib/vehicleService/index.ts';

const now = new Date('2026-12-10T12:00:00Z');
const ago = (m: number) => new Date(now.getTime() - m * 60000).toISOString();
const ahead = (m: number) => new Date(now.getTime() + m * 60000).toISOString();
const card = (over: Partial<JobCard> = {}) =>
  ({ status: 'open', expected_delivery_at: ahead(600), revised_delivery_at: null, delivered_at: null, ...over }) as Pick<
    JobCard,
    'status' | 'expected_delivery_at' | 'revised_delivery_at' | 'delivered_at'
  >;
const none = { lastRevisionAt: null, lastAndonAt: null };
const contact = (minsAgo: number, reached: boolean): CustomerContact => ({ id: `c${minsAgo}`, job_card_id: 'jc', contacted_at: ago(minsAgo), channel: 'phone', reached, note: 'told' });

describe('contact trigger', () => {
  it('is nothing while on plan', () => {
    expect(contactTrigger(card(), none, now)).toBeNull();
  });
  it('starts 4 hours before the promise on an open card, and again when it passes', () => {
    expect(contactTrigger(card({ expected_delivery_at: ahead(180) }), none, now)).toEqual({ kind: 'due_soon', at: ago(60) });
    expect(contactTrigger(card({ expected_delivery_at: ago(30) }), none, now)).toEqual({ kind: 'overdue', at: ago(30) });
    expect(contactTrigger(card({ expected_delivery_at: ahead(600), revised_delivery_at: ahead(120) }), none, now)?.kind).toBe('due_soon');
  });
  it('fires on a revision or an andon call, whichever is latest', () => {
    expect(contactTrigger(card(), { lastRevisionAt: ago(20), lastAndonAt: ago(50) }, now)).toEqual({ kind: 'revised', at: ago(20) });
    expect(contactTrigger(card(), { lastRevisionAt: ago(90), lastAndonAt: ago(5) }, now)).toEqual({ kind: 'andon', at: ago(5) });
  });
  it('ignores time triggers once the work is completed, and everything once delivered or closed', () => {
    expect(contactTrigger(card({ status: 'completed', expected_delivery_at: ago(30) }), none, now)).toBeNull();
    expect(contactTrigger(card({ status: 'completed' }), { lastRevisionAt: ago(10), lastAndonAt: null }, now)?.kind).toBe('revised');
    expect(contactTrigger(card({ delivered_at: ago(1) }), { lastRevisionAt: ago(10), lastAndonAt: null }, now)).toBeNull();
    expect(contactTrigger(card({ status: 'closed' }), { lastRevisionAt: ago(10), lastAndonAt: null }, now)).toBeNull();
  });
});

describe('contact prompt', () => {
  const revised = { lastRevisionAt: ago(60), lastAndonAt: null };
  it('clears when the customer was reached after the trigger', () => {
    expect(contactPrompt(card(), revised, [contact(30, true)], now)).toBeNull();
  });
  it('stays when the only contact after the trigger did not reach the customer', () => {
    const p = contactPrompt(card(), revised, [contact(30, false)], now);
    expect(p?.trigger.kind).toBe('revised');
    expect(p?.notReached?.id).toBe('c30');
  });
  it('comes back for a newer trigger', () => {
    expect(contactPrompt(card(), revised, [contact(90, true)], now)).toMatchObject({ notReached: null });
  });
});
