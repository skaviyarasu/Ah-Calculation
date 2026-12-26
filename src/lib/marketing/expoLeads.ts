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
  { id: 'solar', label: 'Solar' }, // KAN-242
] as const;
export type Segment = (typeof SEGMENTS)[number]['id'];

export const FOLLOW_UP_HOW = [
  { id: 'call', label: 'Call' },
  { id: 'whatsapp', label: 'WhatsApp' },
  { id: 'visit', label: 'Visit' },
  { id: 'send_quote', label: 'Send quote' },
] as const;
export type FollowUpHow = (typeof FOLLOW_UP_HOW)[number]['id'];

/** KAN-227: where the lead stands. Not interested and converted are closed (no next follow-up). */
export const STATUSES = [
  { id: 'new', label: 'New' },
  { id: 'contacted', label: 'Contacted' },
  { id: 'interested', label: 'Interested' },
  { id: 'not_interested', label: 'Not interested' },
  { id: 'converted', label: 'Converted' },
] as const;
export type Status = (typeof STATUSES)[number]['id'];
export const statusLabel = (id: string | null | undefined) => STATUSES.find((s) => s.id === id)?.label ?? '';
export const isClosed = (s: string) => s === 'not_interested' || s === 'converted';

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
  status: Status;
  status_reason: string | null;
  status_changed_at: string;
  assigned_by: string | null;
  assigned_at: string | null;
  /** KAN-228: handed to Sales (read-only after); the Sales lead link is cleared if Sales removes it. */
  sales_lead_id?: string | null;
  handed_over_to?: string | null;
  handed_over_by?: string | null;
  handed_over_at?: string | null;
  /** KAN-235: the expo from the list (null only for leads saved by an older app). */
  expo_id?: string | null;
}

/** KAN-235: an expo in the list kept by the marketing admin (table mk_expos). Closed = active false. */
export interface Expo {
  id: string;
  name: string;
  place: string | null;
  starts_on: string | null;
  ends_on: string | null;
  active: boolean;
}

const dayText = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });

/** "Build Expo 2026 · Chennai · 26 Dec 2026 - 28 Dec 2026" (place and dates when set). */
export function expoText(e: Pick<Expo, 'name' | 'place' | 'starts_on' | 'ends_on'>): string {
  const dates = e.starts_on && e.ends_on && e.starts_on !== e.ends_on ? `${dayText(e.starts_on)} - ${dayText(e.ends_on)}` : e.starts_on || e.ends_on ? dayText((e.starts_on || e.ends_on) as string) : '';
  return [e.name, e.place, dates].filter(Boolean).join(' · ');
}

/** Newest first: by start date (expos without a date last), then name. */
const byNewest = (a: Expo, b: Expo) => (b.starts_on ?? '').localeCompare(a.starts_on ?? '') || a.name.localeCompare(b.name);

/** The expos a lead can be recorded at: the open ones, plus the lead's own expo if it has been closed since. */
export function pickableExpos(expos: Expo[], keepId = ''): Expo[] {
  return expos.filter((e) => e.active || e.id === keepId).sort(byNewest);
}

/** For the admin's list: open first, then closed, each newest first. */
export const sortedExpos = (expos: Expo[]) => [...expos].sort((a, b) => Number(b.active) - Number(a.active) || byNewest(a, b));

/** The expo kept for the next lead: the remembered id if still open, else an open expo with the remembered name (older app kept the name). */
export function rememberedExpo(expos: Expo[], id: string, name: string): Expo | null {
  const open = expos.filter((e) => e.active);
  return open.find((e) => e.id === id) ?? (name ? open.find((e) => e.name.trim().toLowerCase() === name.trim().toLowerCase()) ?? null : null);
}

/** The marketing admin's expo form. */
export interface ExpoDraft {
  name: string;
  place: string;
  starts_on: string;
  ends_on: string;
}
export const emptyExpo = (): ExpoDraft => ({ name: '', place: '', starts_on: '', ends_on: '' });
export const toExpoDraft = (e: Expo): ExpoDraft => ({ name: e.name, place: e.place ?? '', starts_on: e.starts_on ?? '', ends_on: e.ends_on ?? '' });

export function expoProblem(d: ExpoDraft, expos: Pick<Expo, 'id' | 'name'>[], id: string | null = null): string | null {
  const name = d.name.trim();
  if (!name) return 'Type the expo name.';
  if (name.length > 120) return 'The expo name is longer than 120 letters.';
  if (d.place.trim().length > 120) return 'The place is longer than 120 letters.';
  const english = englishProblem(name, 'the expo name') ?? englishProblem(d.place, 'the place');
  if (english) return english;
  if (expos.some((e) => e.id !== id && e.name.trim().toLowerCase() === name.toLowerCase())) return 'This expo is already in the list (open it again if it was closed).';
  if (d.starts_on && d.ends_on && d.ends_on < d.starts_on) return 'The last day is before the first day.';
  return null;
}

export const cleanExpo = (d: ExpoDraft) => ({ name: d.name.trim(), place: d.place.trim() || null, starts_on: d.starts_on || null, ends_on: d.ends_on || null });
export type ExpoRow = ReturnType<typeof cleanExpo>;

/** One follow-up in a lead's history (how is null for a merge note). */
export interface FollowUp {
  id: string;
  lead_id: string;
  recorded_by: string | null;
  recorded_at: string;
  how: FollowUpHow | null;
  outcome: string;
  status_before: Status;
  status_after: Status;
  next_follow_up_on: string | null;
  next_follow_up_how: FollowUpHow | null;
}

/** The follow-up form. */
export interface FollowUpInput {
  how: FollowUpHow | '';
  outcome: string;
  status: Status;
  reason: string;
  next_on: string;
  next_how: FollowUpHow | '';
}

/** A new follow-up form for the lead: status moves on from New to Contacted; next follow-up empty. */
export const newFollowUp = (l: Pick<ExpoLead, 'status' | 'follow_up_how'>): FollowUpInput => ({
  how: l.follow_up_how ?? '',
  outcome: '',
  status: l.status === 'new' ? 'contacted' : l.status,
  reason: '',
  next_on: '',
  next_how: '',
});

/** What is wrong with the follow-up, or null when it can be saved. */
export function followUpProblem(f: FollowUpInput): string | null {
  if (!f.how) return 'Pick how you followed up: call, WhatsApp, visit or send quote.';
  if (!f.outcome.trim()) return 'Type or speak what happened.';
  if (f.outcome.trim().length > 1000) return 'What happened is longer than 1000 letters.';
  if (!STATUSES.some((s) => s.id === f.status)) return 'Pick the status.';
  if (f.status === 'not_interested' && !f.reason.trim()) return 'Type why they are not interested.';
  if (f.reason.trim().length > 300) return 'The reason is longer than 300 letters.';
  if (isClosed(f.status) && (f.next_on || f.next_how)) return `A lead that is ${statusLabel(f.status).toLowerCase()} has no next follow-up.`;
  if (f.next_how && !f.next_on) return 'Pick the next follow-up date.';
  if (f.next_on && !f.next_how) return 'Pick how to follow up next.';
  if (f.next_on && !DATE.test(f.next_on)) return 'The next follow-up date is not a date.';
  return null;
}

/** Arguments for mk_record_follow_up. Call after followUpProblem. */
export const followUpArgs = (leadId: string, f: FollowUpInput) => ({
  p_lead: leadId,
  p_how: f.how,
  p_outcome: f.outcome.trim(),
  p_status: f.status,
  p_reason: f.status === 'not_interested' ? f.reason.trim() : null,
  p_next_on: f.next_on || null,
  p_next_how: f.next_how || null,
});
export type FollowUpArgs = ReturnType<typeof followUpArgs>;

export type Due = 'overdue' | 'today' | 'upcoming' | 'none';

/** When the next follow-up falls, against today (yyyy-mm-dd). */
export function dueOf(l: Pick<ExpoLead, 'follow_up_on'>, today: string): Due {
  if (!l.follow_up_on) return 'none';
  return l.follow_up_on < today ? 'overdue' : l.follow_up_on === today ? 'today' : 'upcoming';
}

export interface MemberDue {
  ownerId: string;
  leads: number;
  overdue: number;
  today: number;
  week: number;
  interested: number;
}

/** Per member: leads, follow-ups overdue, due today, due in the next 7 days, interested. Most overdue first. */
export function dueByMember(leads: ExpoLead[], today: string, weekEnd: string): MemberDue[] {
  const m = new Map<string, MemberDue>();
  for (const l of leads) {
    const r = m.get(l.owner_id) ?? { ownerId: l.owner_id, leads: 0, overdue: 0, today: 0, week: 0, interested: 0 };
    r.leads++;
    const d = dueOf(l, today);
    if (d === 'overdue') r.overdue++;
    if (d === 'today') r.today++;
    if (d === 'upcoming' && l.follow_up_on! <= weekEnd) r.week++;
    if (l.status === 'interested') r.interested++;
    m.set(l.owner_id, r);
  }
  return [...m.values()].sort((a, b) => b.overdue - a.overdue || b.today - a.today || b.leads - a.leads);
}

/** Leads sharing a mobile (recorded by more than one member), oldest first in each group. */
export function duplicateGroups(leads: ExpoLead[]): ExpoLead[][] {
  const by = new Map<string, ExpoLead[]>();
  for (const l of leads) by.set(l.mobile, [...(by.get(l.mobile) ?? []), l]);
  return [...by.values()].filter((g) => g.length > 1).map((g) => [...g].sort((a, b) => a.created_at.localeCompare(b.created_at)));
}

/** The form as the member fills it in. */
export interface ExpoLeadInput {
  /** KAN-235: picked from the list; event_name follows it (the database saves the expo's name). */
  expo_id: string;
  event_name: string;
  name: string;
  mobile: string;
  segment: Segment | '';
  follow_up_on: string;
  follow_up_how: FollowUpHow | '';
  notes: string;
}

export const emptyInput = (expo_id = '', event_name = ''): ExpoLeadInput => ({ expo_id, event_name, name: '', mobile: '', segment: '', follow_up_on: '', follow_up_how: '', notes: '' });

export const toInput = (l: ExpoLead): ExpoLeadInput => ({
  expo_id: l.expo_id ?? '',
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
  if (!input.expo_id) return 'Pick the expo (it is kept for the next leads).';
  const name = input.name.trim();
  if (!name) return 'Type the name.';
  if (name.length > 120) return 'The name is longer than 120 letters.';
  const english = englishProblem(name, 'the name');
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
  expo_id: input.expo_id,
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
    ['Recorded', 'Recorded by', 'Expo', 'Name', 'Mobile', 'Customer segment', 'Status', 'Reason', 'Follow-up date', 'Follow-up how', 'Notes'],
    ...leads.map((l) => [
      new Date(l.created_at).toLocaleString(),
      ownerName(l.owner_id),
      l.event_name,
      l.name,
      l.mobile,
      segmentLabel(l.segment),
      statusLabel(l.status),
      l.status_reason ?? '',
      l.follow_up_on ?? '',
      followUpLabel(l.follow_up_how),
      l.notes ?? '',
    ]),
  ];
}

/**
 * The request got no answer (no signal, connection dropped): Safari says "Load failed", Chrome "Failed to fetch",
 * Firefox "NetworkError…". Not a refusal by the database.
 */
export const isConnectionError = (message: string): boolean => /load failed|failed to fetch(?! dynamically)|networkerror|network request failed|network connection was lost|internet connection appears to be offline/i.test(message);

/** Why the leads could not be loaded, in plain words. */
export const loadErrorText = (message: string): string => (isConnectionError(message) ? 'Could not reach the server. Check your internet connection, then try again.' : message);

/** Reads again after each wait (ms) when the connection failed; any other error is thrown at once. For reads only: a save could be stored twice. */
export async function readWithRetry<T>(read: () => Promise<T>, textOf: (e: unknown) => string, waits: number[] = [1000, 3000]): Promise<T> {
  for (let i = 0; ; i++) {
    try {
      return await read();
    } catch (e) {
      if (i >= waits.length || !isConnectionError(textOf(e))) throw e;
      await new Promise((done) => setTimeout(done, waits[i]));
    }
  }
}

/** Friendly text for a save error (the database refuses a second lead with the same mobile for the same member). */
export function saveErrorText(message: string): string {
  if (isConnectionError(message)) return 'Could not reach the server, so this may not be saved. Check your internet connection, then try again.';
  if (/mk_expos_name_idx/i.test(message)) return 'This expo is already in the list (open it again if it was closed).';
  if (/mk_expo_leads_owner_id_mobile_key|duplicate key/i.test(message)) return 'This member already has a lead with this mobile number. Find it in the leads below (or merge the two under Same mobile).';
  if (/mk_expo_leads_closed_check/i.test(message)) return 'This lead is closed (not interested or converted), so it has no next follow-up. Record a follow-up to open it again.';
  return message;
}

/** KAN-228: the hand-over to Sales form. */
export interface HandOverInput {
  salesperson: string;
  location: string;
  map_link: string;
}
export const emptyHandOver = (): HandOverInput => ({ salesperson: '', location: '', map_link: '' });

/** Where a handed-over lead is in Sales. */
export interface SalesProgress {
  expo_lead_id: string;
  salesperson: string;
  stage: string;
  stage_changed_at: string;
}

/** Only an interested lead not yet handed over can go to Sales. */
export const canHandOver = (l: Pick<ExpoLead, 'status' | 'handed_over_at'>) => l.status === 'interested' && !l.handed_over_at;

/** What is wrong with the hand-over, or null. Location in English letters (Sales rule, KAN-153). */
export function handOverProblem(h: HandOverInput): string | null {
  if (!h.salesperson) return 'Pick the salesperson.';
  const loc = h.location.trim();
  if (!loc) return 'Type or speak the location (area or town): Sales needs it.';
  if (loc.length > 200) return 'The location is longer than 200 letters.';
  const english = englishProblem(loc, 'the location');
  if (english) return english;
  const map = h.map_link.trim();
  if (map && !/^https?:\/\//i.test(map)) return 'The map link must start with http:// or https://. Leave it empty if you have none.';
  if (map.length > 500) return 'The map link is too long.';
  return null;
}

/** Arguments for mk_hand_over_to_sales. Call after handOverProblem. */
export const handOverArgs = (leadId: string, h: HandOverInput) => ({
  p_lead: leadId,
  p_salesperson: h.salesperson,
  p_location: h.location.trim(),
  p_map_link: h.map_link.trim() || null,
});
export type HandOverArgs = ReturnType<typeof handOverArgs>;

const SALES_STAGES: Record<string, string> = { lead: 'Lead', prospect: 'Prospect', negotiation: 'Negotiation', customer: 'Customer', lost: 'Lost' };
export const salesStageLabel = (s: string) => SALES_STAGES[s] ?? s;
