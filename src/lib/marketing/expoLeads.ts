/**
 * KAN-226: expo leads (Marketing). A marketing team member records each visitor at an expo: name, mobile,
 * customer segment, follow-up (date + how) and notes. Each member sees their own leads; the marketing admin
 * sees everyone's. Table mk_expo_leads (migration 20261224100000_marketing_expo_leads).
 */
import { normalizePhone } from '../salesLeads/index.ts';
import { englishProblem } from '../speech/script.ts';

export const SEGMENTS = [
  { id: 'ev_owner', label: 'EV Owner' },
  { id: 'ev_buyer', label: 'EV Buyer' },
  { id: 'architect', label: 'Architect' },
  { id: 'contractor_engineer', label: 'Contractor / Engineer' },
  { id: 'electrician', label: 'Electrician' },
] as const;
export type Segment = (typeof SEGMENTS)[number]['id'];

export const FOLLOW_UP_HOW = [
  { id: 'call', label: 'Call' },
  { id: 'whatsapp', label: 'WhatsApp' },
  { id: 'visit', label: 'Visit' },
  { id: 'send_quote', label: 'Send quote' },
] as const;
export type FollowUpHow = (typeof FOLLOW_UP_HOW)[number]['id'];

export const segmentLabel = (id: string | null | undefined) => SEGMENTS.find((s) => s.id === id)?.label ?? '';
export const followUpLabel = (id: string | null | undefined) => FOLLOW_UP_HOW.find((s) => s.id === id)?.label ?? '';

/** A saved expo lead as read from the database. */
export interface ExpoLead {
  id: string;
  owner_id: string;
  event_name: string;
  name: string;
  mobile: string;
  segment: Segment;
  follow_up_on: string | null;
  follow_up_how: FollowUpHow | null;
  notes: string | null;
  brand: string;
  selling_entity: string;
  created_at: string;
  updated_at: string;
}

/** The form as the member fills it in. */
export interface ExpoLeadInput {
  event_name: string;
  name: string;
  mobile: string;
  segment: Segment | '';
  follow_up_on: string;
  follow_up_how: FollowUpHow | '';
  notes: string;
}

export const emptyInput = (event_name = ''): ExpoLeadInput => ({ event_name, name: '', mobile: '', segment: '', follow_up_on: '', follow_up_how: '', notes: '' });

export const toInput = (l: ExpoLead): ExpoLeadInput => ({
  event_name: l.event_name,
  name: l.name,
  mobile: l.mobile,
  segment: l.segment,
  follow_up_on: l.follow_up_on ?? '',
  follow_up_how: l.follow_up_how ?? '',
  notes: l.notes ?? '',
});

const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** What is wrong with the form, or null when it can be saved. */
export function expoLeadProblem(input: ExpoLeadInput): string | null {
  const event = input.event_name.trim();
  if (!event) return 'Type the expo name (it is kept for the next leads).';
  if (event.length > 120) return 'The expo name is longer than 120 letters.';
  const name = input.name.trim();
  if (!name) return 'Type the name.';
  if (name.length > 120) return 'The name is longer than 120 letters.';
  const english = englishProblem(event, 'the expo name') ?? englishProblem(name, 'the name');
  if (english) return english;
  if (!normalizePhone(input.mobile)) return 'Type a mobile number of 7 to 15 digits, for example 9876543210 or +91 98765 43210.';
  if (!SEGMENTS.some((s) => s.id === input.segment)) return 'Pick the customer segment.';
  if (input.follow_up_how && !input.follow_up_on) return 'Pick the follow-up date, or untick how to follow up.';
  if (input.follow_up_on && !input.follow_up_how) return 'Pick how to follow up: call, WhatsApp, visit or send quote.';
  if (input.follow_up_on && !DATE.test(input.follow_up_on)) return 'The follow-up date is not a date.';
  if (input.notes.trim().length > 1000) return 'The notes are longer than 1000 letters.';
  return null;
}

/** The row to save: trimmed, mobile normalized, empty follow-up and notes as null. Call after expoLeadProblem. */
export const cleanExpoLead = (input: ExpoLeadInput) => ({
  event_name: input.event_name.trim(),
  name: input.name.trim(),
  mobile: normalizePhone(input.mobile) as string,
  segment: input.segment as Segment,
  follow_up_on: input.follow_up_on || null,
  follow_up_how: (input.follow_up_how || null) as FollowUpHow | null,
  notes: input.notes.trim() || null,
});
export type ExpoLeadRow = ReturnType<typeof cleanExpoLead>;

/** yyyy-mm-dd of a local date, days from today. */
export function dayFromToday(days: number, now = new Date()): string {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** True when the lead was recorded today (local time). */
export const recordedToday = (l: ExpoLead, now = new Date()) => {
  const d = new Date(l.created_at);
  return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() && d.getDate() === now.getDate();
};

/** Search by name, mobile, notes or expo name (digits match the mobile ignoring spaces). */
export function matchesExpoLead(l: ExpoLead, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const digits = q.replace(/[\s\-+]/g, '');
  if (/^\d+$/.test(digits) && l.mobile.includes(digits)) return true;
  return [l.name, l.event_name, l.notes ?? '', segmentLabel(l.segment)].some((t) => t.toLowerCase().includes(q));
}

/** Download rows (header first) for the marketing admin's Excel. */
export function exportRows(leads: ExpoLead[], ownerName: (id: string) => string): Array<Array<string>> {
  return [
    ['Recorded', 'Recorded by', 'Expo', 'Name', 'Mobile', 'Customer segment', 'Follow-up date', 'Follow-up how', 'Notes'],
    ...leads.map((l) => [
      new Date(l.created_at).toLocaleString(),
      ownerName(l.owner_id),
      l.event_name,
      l.name,
      l.mobile,
      segmentLabel(l.segment),
      l.follow_up_on ?? '',
      followUpLabel(l.follow_up_how),
      l.notes ?? '',
    ]),
  ];
}

/** Friendly text for a save error (the database refuses a second lead with the same mobile for the same member). */
export function saveErrorText(message: string): string {
  if (/mk_expo_leads_owner_id_mobile_key|duplicate key/i.test(message)) return 'You already recorded this mobile number. Find it in your leads below and change it there.';
  return message;
}
