/**
 * Tell the customer when the plan slips (KAN-99, TPS customer focus).
 * A job card not yet delivered or closed needs a customer contact after the latest of:
 *   - the promise was revised (revision time);
 *   - open card, promise within 4 working hours (4 h of shop time before the promise, KAN-100);
 *   - open card, promise passed (the promise);
 *   - an andon call was raised (raise time).
 * A contact where the customer was reached, after that time, clears it; "not reached" does not.
 */
import { workingInstantBefore } from './calendar.ts';
import { currentExpected } from './delivery.ts';
import type { ContactChannel, CustomerContact, JobCard, ShopCalendar } from './types.ts';

export const DUE_SOON_CONTACT_MINUTES = 4 * 60;

export type ContactTriggerKind = 'revised' | 'due_soon' | 'overdue' | 'andon';

export const CONTACT_TRIGGER_TEXT: Record<ContactTriggerKind, string> = {
  revised: 'the delivery promise was changed',
  due_soon: 'the delivery is due within 4 working hours and the work is not finished',
  overdue: 'the delivery promise has passed',
  andon: 'an andon call was raised',
};

export const CHANNEL_LABEL: Record<ContactChannel, string> = {
  phone: 'Phone',
  whatsapp: 'WhatsApp',
  sms: 'SMS',
  email: 'Email',
  in_person: 'In person',
};

export interface ContactTrigger {
  kind: ContactTriggerKind;
  at: string;
}

export interface ContactPrompt {
  trigger: ContactTrigger;
  /** The latest attempt after the trigger, when the customer was not reached. */
  notReached: CustomerContact | null;
}

type CardFields = Pick<JobCard, 'status' | 'expected_delivery_at' | 'revised_delivery_at' | 'delivered_at'>;

/** The latest trigger that has happened by `now`, or null. */
export function contactTrigger(
  card: CardFields,
  events: { lastRevisionAt: string | null; lastAndonAt: string | null },
  now: Date,
  calendar: ShopCalendar | null = null,
): ContactTrigger | null {
  if (card.delivered_at || card.status === 'closed') return null;
  const candidates: ContactTrigger[] = [];
  if (events.lastRevisionAt) candidates.push({ kind: 'revised', at: events.lastRevisionAt });
  if (events.lastAndonAt) candidates.push({ kind: 'andon', at: events.lastAndonAt });
  const promise = currentExpected(card);
  if (promise && card.status === 'open') {
    const due = Date.parse(promise);
    const dueSoon = workingInstantBefore(calendar, due, DUE_SOON_CONTACT_MINUTES) ?? due - DUE_SOON_CONTACT_MINUTES * 60000;
    candidates.push({ kind: 'due_soon', at: new Date(dueSoon).toISOString() });
    candidates.push({ kind: 'overdue', at: new Date(due).toISOString() });
  }
  const happened = candidates.filter((c) => Date.parse(c.at) <= now.getTime());
  if (!happened.length) return null;
  return happened.reduce((a, b) => (Date.parse(b.at) > Date.parse(a.at) ? b : a));
}

/** What still needs telling, or null when the customer was reached after the latest trigger. */
export function contactPrompt(
  card: CardFields,
  events: { lastRevisionAt: string | null; lastAndonAt: string | null },
  contacts: CustomerContact[],
  now: Date,
  calendar: ShopCalendar | null = null,
): ContactPrompt | null {
  const trigger = contactTrigger(card, events, now, calendar);
  if (!trigger) return null;
  const after = contacts.filter((c) => Date.parse(c.contacted_at) >= Date.parse(trigger.at));
  if (after.some((c) => c.reached)) return null;
  const notReached = after.length ? after.reduce((a, b) => (Date.parse(b.contacted_at) > Date.parse(a.contacted_at) ? b : a)) : null;
  return { trigger, notReached };
}
