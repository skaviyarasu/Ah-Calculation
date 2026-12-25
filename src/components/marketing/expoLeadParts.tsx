import React, { useEffect, useState } from 'react';
import type { Expo, ExpoDraft, ExpoRow, ExpoLead, FollowUp, FollowUpArgs, FollowUpHow, FollowUpInput, HandOverArgs, HandOverInput, MemberDue, Status } from '../../lib/marketing/expoLeads.ts';
import { FOLLOW_UP_HOW, STATUSES, cleanExpo, emptyExpo, expoProblem, expoText, saveErrorText, sortedExpos, toExpoDraft, dayFromToday, emptyHandOver, followUpArgs, followUpLabel, followUpProblem, handOverArgs, handOverProblem, isClosed, newFollowUp, statusLabel } from '../../lib/marketing/expoLeads.ts';
import { ConfirmButton, ErrorBox, Field, LinkButton, errorText, field, formatDateTime } from '../vehicleService/ui.tsx';
import VoiceInput from '../VoiceInput.tsx';

/** KAN-227: managing expo leads: record a follow-up, the history, follow-ups due per member, same-mobile leads. */

export const showDate = (d: string | null) => (d ? new Date(`${d}T00:00:00`).toLocaleDateString() : '');

const STATUS_TONE: Record<Status, string> = {
  new: 'border-genie-info-border bg-genie-info-bg text-genie-info-fg',
  contacted: 'border-genie-info-border bg-genie-info-bg text-genie-info-fg',
  interested: 'border-genie-success-border bg-genie-success-bg text-genie-success-fg',
  not_interested: 'border-genie-border bg-genie-muted text-genie-text-secondary',
  converted: 'border-genie-success-border bg-genie-success-bg text-genie-success-fg',
};

export function StatusPill({ status }: { status: Status }) {
  return <span className={`genie-pill ${STATUS_TONE[status]}`}>{statusLabel(status)}</span>;
}

function Choices<T extends string>({ label, options, value, onPick }: { label: string; options: readonly { id: T; label: string }[]; value: T | ''; onPick: (v: T) => void }) {
  return (
    <div className="flex flex-col gap-2" role="radiogroup" aria-label={label}>
      <span className="genie-label">{label}</span>
      <div className="grid grid-cols-2 gap-2 md:grid-cols-5">
        {options.map((o) => {
          const on = value === o.id;
          return (
            <button key={o.id} type="button" role="radio" aria-checked={on} className={`${on ? 'genie-choice-selected' : 'genie-choice'} w-full min-w-0`} onClick={() => onPick(o.id)}>
              {o.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

const QUICK_DAYS = [
  { label: 'Tomorrow', days: 1 },
  { label: 'In 3 days', days: 3 },
  { label: 'Next week', days: 7 },
];

/** Record one follow-up: how, what happened (voice), new status (+ reason), next follow-up. */
export function FollowUpPanel({ lead, onRecord, onCancel }: { lead: ExpoLead; onRecord: (args: FollowUpArgs) => Promise<void>; onCancel: () => void }) {
  const [f, setF] = useState<FollowUpInput>(() => newFollowUp(lead));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (patch: Partial<FollowUpInput>) => setF((x) => ({ ...x, ...patch }));
  const save = async () => {
    const problem = followUpProblem(f);
    if (problem) return setError(problem);
    setBusy(true);
    setError(null);
    try {
      await onRecord(followUpArgs(lead.id, f));
    } catch (e) {
      setError(errorText(e));
      setBusy(false);
    }
  };
  const closed = isClosed(f.status);
  return (
    <div className="flex flex-col gap-4 rounded-genie-md bg-genie-muted p-4">
      <p className="text-base font-semibold text-genie-text">Follow-up with {lead.name}</p>
      <Choices label="How did you follow up?" options={FOLLOW_UP_HOW} value={f.how} onPick={(how) => set({ how })} />
      <Field label="What happened" className="w-full">
        <VoiceInput voiceLabel="What happened" multiline rows={3} id={`fu-${lead.id}-outcome`} value={f.outcome} maxLength={1000} placeholder="What they said, what they need, price asked…" onValueChange={(v) => set({ outcome: v })} />
      </Field>
      <Choices label="Status now" options={STATUSES} value={f.status} onPick={(status) => set({ status, ...(isClosed(status) ? { next_on: '', next_how: '' } : {}) })} />
      {f.status === 'not_interested' && (
        <Field label="Why not interested" className="w-full">
          <VoiceInput voiceLabel="Why not interested" id={`fu-${lead.id}-reason`} value={f.reason} maxLength={300} placeholder="Price, bought elsewhere, no need now…" onValueChange={(v) => set({ reason: v })} />
        </Field>
      )}
      {!closed && (
        <div className="flex flex-col gap-2">
          <div className="grid grid-cols-2 gap-2 md:grid-cols-5" role="radiogroup" aria-label="Next follow-up">
            <span className="genie-label col-span-2 md:col-span-5">Next follow-up</span>
            <button type="button" role="radio" aria-checked={!f.next_how} className={`${!f.next_how ? 'genie-choice-selected' : 'genie-choice'} w-full min-w-0`} onClick={() => set({ next_how: '', next_on: '' })}>
              None
            </button>
            {FOLLOW_UP_HOW.map((h) => {
              const on = f.next_how === h.id;
              return (
                <button key={h.id} type="button" role="radio" aria-checked={on} className={`${on ? 'genie-choice-selected' : 'genie-choice'} w-full min-w-0`} onClick={() => set({ next_how: h.id as FollowUpHow, next_on: f.next_on || dayFromToday(1) })}>
                  {h.label}
                </button>
              );
            })}
          </div>
          {f.next_how && (
            <div className="flex flex-wrap items-end gap-3">
              <Field label="Next follow-up date" className="basis-48">
                <input className={field} type="date" min={dayFromToday(0)} value={f.next_on} onChange={(e) => set({ next_on: e.target.value })} />
              </Field>
              <div className="flex flex-wrap gap-2">
                {QUICK_DAYS.map((q) => (
                  <button key={q.label} type="button" className="genie-btn-secondary" onClick={() => set({ next_on: dayFromToday(q.days) })}>
                    {q.label}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
      <ErrorBox message={error} />
      <div className="flex flex-wrap gap-3">
        <button type="button" className="genie-btn-secondary" disabled={busy} onClick={save}>
          {busy ? 'Saving…' : 'Save follow-up'}
        </button>
        <button type="button" className="genie-btn-secondary" disabled={busy} onClick={onCancel}>
          Cancel
        </button>
      </div>
    </div>
  );
}

/** The lead's follow-ups, newest first (loaded when opened). */
export function History({ leadId, load, nameOf, version }: { leadId: string; load: (id: string) => Promise<FollowUp[]>; nameOf: (id: string | null) => string; version: number }) {
  const [items, setItems] = useState<FollowUp[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    load(leadId).then(
      (list) => !cancelled && setItems(list),
      (e) => !cancelled && setError(errorText(e))
    );
    return () => {
      cancelled = true;
    };
  }, [leadId, load, version]);
  if (error) return <ErrorBox message={error} />;
  if (!items) return <p className="text-sm text-genie-text-secondary">Loading follow-ups…</p>;
  if (!items.length) return <p className="text-sm text-genie-text-secondary">No follow-ups yet.</p>;
  return (
    <ol className="flex flex-col gap-2 border-l-2 border-genie-border pl-3">
      {items.map((x) => (
        <li key={x.id} className="text-sm leading-[1.4]">
          <p className="text-genie-text-secondary">
            {formatDateTime(x.recorded_at)} · {nameOf(x.recorded_by)} · {x.how ? followUpLabel(x.how) : 'Note'}
            {x.status_before !== x.status_after && ` · ${statusLabel(x.status_before)} → ${statusLabel(x.status_after)}`}
          </p>
          <p className="whitespace-pre-wrap text-genie-text">{x.outcome}</p>
          {x.next_follow_up_on && (
            <p className="text-genie-text-secondary">
              Next: {followUpLabel(x.next_follow_up_how)} on {showDate(x.next_follow_up_on)}
            </p>
          )}
        </li>
      ))}
    </ol>
  );
}

/** Marketing admin: follow-ups due per member. */
export function DueByMemberCard({ rows, nameOf }: { rows: MemberDue[]; nameOf: (id: string) => string }) {
  if (!rows.length) return null;
  return (
    <section className="genie-card">
      <h3 className="genie-card-title">Follow-ups due per member</h3>
      <div className="w-full overflow-x-auto">
        <table className="w-full text-left text-sm leading-[1.4]">
          <thead>
            <tr className="text-genie-text-secondary">
              <th className="py-2 pr-4 font-medium">Member</th>
              <th className="py-2 pr-4 font-medium">Overdue</th>
              <th className="py-2 pr-4 font-medium">Today</th>
              <th className="py-2 pr-4 font-medium">Next 7 days</th>
              <th className="py-2 pr-4 font-medium">Interested</th>
              <th className="py-2 font-medium">Leads</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.ownerId} className="border-t border-genie-border">
                <td className="py-2 pr-4 font-medium text-genie-text">{nameOf(r.ownerId)}</td>
                <td className={`py-2 pr-4 ${r.overdue ? 'font-semibold text-genie-danger-fg' : 'text-genie-text'}`}>{r.overdue}</td>
                <td className={`py-2 pr-4 ${r.today ? 'font-semibold text-genie-warning-fg' : 'text-genie-text'}`}>{r.today}</td>
                <td className="py-2 pr-4 text-genie-text">{r.week}</td>
                <td className="py-2 pr-4 text-genie-text">{r.interested}</td>
                <td className="py-2 text-genie-text">{r.leads}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

/** Marketing admin: leads with the same mobile; keep one, the other's notes and follow-ups move to it. */
export function DuplicatesCard({ groups, nameOf, onMerge }: { groups: ExpoLead[][]; nameOf: (id: string) => string; onMerge: (keep: ExpoLead, drop: ExpoLead) => Promise<void> }) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (!groups.length) return null;
  const merge = async (keep: ExpoLead, drop: ExpoLead) => {
    setBusy(true);
    setError(null);
    try {
      await onMerge(keep, drop);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="genie-card">
      <h3 className="genie-card-title">Same mobile ({groups.length})</h3>
      <p className="text-xs leading-[1.4] text-genie-text-secondary">
        The same visitor recorded more than once. Keep one: the other lead&apos;s notes and follow-ups move to it, then the other lead is removed.
      </p>
      <ErrorBox message={error} />
      <ul className="flex flex-col">
        {groups.map((g) => (
          <li key={g[0].mobile} className="flex flex-col gap-2 border-t border-genie-border py-3">
            <p className="text-sm font-semibold text-genie-text">{g[0].mobile}</p>
            {g.map((l) => {
              const other = g.find((x) => x.id !== l.id)!;
              return (
                <div key={l.id} className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm text-genie-text">
                    {l.name} · {nameOf(l.owner_id)} · {statusLabel(l.status)} · {formatDateTime(l.created_at)}
                  </p>
                  {g.length === 2 && (
                    <ConfirmButton disabled={busy} question={`Keep ${nameOf(l.owner_id)}'s lead and remove ${nameOf(other.owner_id)}'s?`} confirmLabel="Keep this one" onConfirm={() => merge(l, other)}>
                      Keep this one
                    </ConfirmButton>
                  )}
                </div>
              );
            })}
            {g.length > 2 && <p className="text-xs text-genie-text-secondary">More than two copies: remove the extra ones from the list below, then merge the last two here.</p>}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** KAN-228: marketing admin hands an interested lead to a salesperson; the location Sales needs is asked here. */
export function HandOverPanel({
  lead,
  salespeople,
  onHandOver,
  onCancel,
}: {
  lead: ExpoLead;
  salespeople: { user_id: string; name: string }[];
  onHandOver: (args: HandOverArgs) => Promise<void>;
  onCancel: () => void;
}) {
  const [h, setH] = useState<HandOverInput>(emptyHandOver);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (patch: Partial<HandOverInput>) => setH((x) => ({ ...x, ...patch }));
  const save = async () => {
    const problem = handOverProblem(h);
    if (problem) return setError(problem);
    setBusy(true);
    setError(null);
    try {
      await onHandOver(handOverArgs(lead.id, h));
    } catch (e) {
      setError(errorText(e));
      setBusy(false);
    }
  };
  return (
    <div className="flex flex-col gap-4 rounded-genie-md bg-genie-muted p-4">
      <p className="text-base font-semibold text-genie-text">Hand {lead.name} to Sales</p>
      <p className="text-xs leading-[1.4] text-genie-text-secondary">
        The salesperson gets a Sales lead with the notes and follow-ups, and a call for today. This lead then becomes Converted and can no longer be changed.
      </p>
      {salespeople.length === 0 ? (
        <p className="text-sm text-genie-text">No salespeople yet: give someone the Sales role in Admin Studio first.</p>
      ) : (
        <Field label="Salesperson" className="w-full md:basis-72">
          <select className={field} value={h.salesperson} onChange={(e) => set({ salesperson: e.target.value })}>
            <option value="">Pick a salesperson</option>
            {salespeople.map((s) => (
              <option key={s.user_id} value={s.user_id}>
                {s.name}
              </option>
            ))}
          </select>
        </Field>
      )}
      <Field label="Location (area or town)" className="w-full">
        <VoiceInput english voiceLabel="Location" id={`ho-${lead.id}-location`} value={h.location} maxLength={200} placeholder="Anna Nagar, Chennai" onValueChange={(v) => set({ location: v })} />
      </Field>
      <Field label="Map link (optional)" className="w-full">
        <input className={field} type="url" inputMode="url" value={h.map_link} maxLength={500} placeholder="https://maps.app.goo.gl/…" onChange={(e) => set({ map_link: e.target.value })} />
      </Field>
      <ErrorBox message={error} />
      <div className="flex flex-wrap gap-3">
        <button type="button" className="genie-btn-secondary" disabled={busy || salespeople.length === 0} onClick={save}>
          {busy ? 'Handing over…' : 'Hand over to Sales'}
        </button>
        <button type="button" className="genie-btn-secondary" disabled={busy} onClick={onCancel}>
          Cancel
        </button>
      </div>
    </div>
  );
}

/**
 * KAN-235: the marketing admin keeps the list of expos. Members pick the expo from the open ones when they
 * record a lead. Close an expo after the event (it is never removed); leads keep the name they were saved with.
 */
export function ExposCard({ expos, leadCount, onSave }: { expos: Expo[]; leadCount: (id: string) => number; onSave: (id: string | null, row: ExpoRow | { active: boolean }) => Promise<Expo> }) {
  const [adding, setAdding] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [draft, setDraft] = useState<ExpoDraft>(emptyExpo());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [showClosed, setShowClosed] = useState(false);
  const list = sortedExpos(expos);
  const open = list.filter((e) => e.active);
  const closed = list.filter((e) => !e.active);

  const start = (e: Expo | null) => {
    setAdding(!e);
    setEditId(e?.id ?? null);
    setDraft(e ? toExpoDraft(e) : emptyExpo());
    setError(null);
    setNote(null);
  };
  const cancel = () => {
    setAdding(false);
    setEditId(null);
    setError(null);
  };
  const save = async () => {
    const problem = expoProblem(draft, expos, editId);
    if (problem) return setError(problem);
    setBusy(true);
    setError(null);
    try {
      const e = await onSave(editId, cleanExpo(draft));
      setNote(editId ? `${e.name} changed. Leads already saved keep the name they were saved with.` : `${e.name} added. The team can pick it now.`);
      cancel();
    } catch (err) {
      setError(saveErrorText(errorText(err)));
    } finally {
      setBusy(false);
    }
  };
  const setActive = async (e: Expo, active: boolean) => {
    setBusy(true);
    setError(null);
    try {
      await onSave(e.id, { active });
      setNote(active ? `${e.name} is open again.` : `${e.name} closed. It no longer shows when recording a lead.`);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  const form = (
    <div className="flex flex-col gap-3 rounded-genie-md bg-genie-muted p-3">
      <div className="flex flex-wrap items-end gap-3">
        <Field label="Expo name" className="basis-64 grow">
          <VoiceInput voiceLabel="Expo name" english id="expo-name" value={draft.name} maxLength={120} autoComplete="off" placeholder="Build Expo 2026" onValueChange={(v) => setDraft({ ...draft, name: v })} />
        </Field>
        <Field label="Place (optional)" className="basis-48 grow">
          <VoiceInput voiceLabel="Place" english id="expo-place" value={draft.place} maxLength={120} autoComplete="off" placeholder="Chennai Trade Centre" onValueChange={(v) => setDraft({ ...draft, place: v })} />
        </Field>
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <Field label="First day (optional)" className="basis-40 grow">
          <input className={field} type="date" value={draft.starts_on} onChange={(e) => setDraft({ ...draft, starts_on: e.target.value })} />
        </Field>
        <Field label="Last day (optional)" className="basis-40 grow">
          <input className={field} type="date" value={draft.ends_on} min={draft.starts_on || undefined} onChange={(e) => setDraft({ ...draft, ends_on: e.target.value })} />
        </Field>
      </div>
      <ErrorBox message={error} />
      <div className="flex flex-wrap gap-3">
        <button type="button" className="genie-btn-secondary" disabled={busy} onClick={save}>
          {busy ? 'Saving…' : editId ? 'Save expo' : 'Add expo'}
        </button>
        <button type="button" className="genie-btn-secondary" disabled={busy} onClick={cancel}>
          Cancel
        </button>
      </div>
    </div>
  );

  const row = (e: Expo) => {
    const n = leadCount(e.id);
    return (
      <li key={e.id} className="flex flex-col gap-2 py-3">
        {editId === e.id ? (
          form
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-medium text-genie-text">{expoText(e)}</span>
              {!e.active && <span className="genie-pill border-genie-border bg-genie-muted text-genie-text-secondary">Closed</span>}
            </div>
            <p className="text-sm text-genie-text-secondary">
              {n} {n === 1 ? 'lead' : 'leads'}
            </p>
            <div className="flex flex-wrap gap-x-4">
              <LinkButton disabled={busy} onClick={() => start(e)}>Change</LinkButton>
              {e.active ? (
                <LinkButton disabled={busy} onClick={() => setActive(e, false)}>Close after the expo</LinkButton>
              ) : (
                <LinkButton disabled={busy} onClick={() => setActive(e, true)}>Open again</LinkButton>
              )}
            </div>
          </>
        )}
      </li>
    );
  };

  return (
    <section className="genie-card">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="genie-card-title">Expos</h3>
          <p className="text-xs text-genie-text-secondary">The team picks the expo from the open ones when recording a lead. Close an expo after the event.</p>
        </div>
        {!adding && (
          <button type="button" className="genie-btn-secondary" onClick={() => start(null)}>
            New expo
          </button>
        )}
      </div>
      {note && (
        <div role="status" className="rounded-genie-md border border-genie-success-border bg-genie-success-bg px-4 py-3 text-sm text-genie-success-fg">
          {note}
        </div>
      )}
      {adding && form}
      {!adding && editId === null && <ErrorBox message={error} />}
      {open.length === 0 ? (
        <p className="text-sm text-genie-text-secondary">No open expo. Add the next expo so the team can record leads.</p>
      ) : (
        <ul className="flex flex-col divide-y divide-genie-border">{open.map(row)}</ul>
      )}
      {closed.length > 0 && (
        <details open={showClosed} onToggle={(ev) => setShowClosed((ev.target as HTMLDetailsElement).open)}>
          <summary className="flex min-h-12 cursor-pointer items-center text-sm font-medium text-genie-primary">Closed expos ({closed.length})</summary>
          <ul className="flex flex-col divide-y divide-genie-border">{closed.map(row)}</ul>
        </details>
      )}
    </section>
  );
}
