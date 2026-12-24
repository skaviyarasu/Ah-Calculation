import React, { useEffect, useMemo, useState } from 'react';
import type { ExpoLead, ExpoLeadInput, ExpoLeadRow, FollowUpHow, Segment } from '../../lib/marketing/expoLeads.ts';
import {
  FOLLOW_UP_HOW,
  SEGMENTS,
  cleanExpoLead,
  dayFromToday,
  emptyInput,
  expoLeadProblem,
  exportRows,
  followUpLabel,
  matchesExpoLead,
  recordedToday,
  saveErrorText,
  segmentLabel,
  toInput,
} from '../../lib/marketing/expoLeads.ts';
import { ConfirmButton, ErrorBox, Field, LinkButton, errorText, field, formatDateTime } from '../vehicleService/ui.tsx';
import VoiceInput from '../VoiceInput.tsx';

/**
 * KAN-226: Expo leads (Marketing). Record each expo visitor: expo name (kept on this phone for the next lead),
 * name, mobile, customer segment, follow-up (date + how) and notes, with voice typing on the text fields.
 * A member sees their own leads; the marketing admin sees everyone's and downloads them.
 */
export interface ExpoLeadsApi {
  listLeads(): Promise<ExpoLead[]>;
  addLead(lead: ExpoLeadRow): Promise<ExpoLead>;
  updateLead(id: string, lead: ExpoLeadRow): Promise<ExpoLead>;
  deleteLead(id: string): Promise<void>;
  /** Marketing admin: member id → name. */
  listOwnerNames(): Promise<Record<string, string>>;
}

const EVENT_KEY = 'genie.expoLeads.event';
const loadEvent = () => {
  try {
    return localStorage.getItem(EVENT_KEY) ?? '';
  } catch {
    return '';
  }
};
const saveEvent = (v: string) => {
  try {
    localStorage.setItem(EVENT_KEY, v);
  } catch {
    /* private mode: not remembered */
  }
};

const QUICK_DAYS = [
  { label: 'Tomorrow', days: 1 },
  { label: 'In 3 days', days: 3 },
  { label: 'Next week', days: 7 },
];

function LeadForm({ draft, setDraft, idPrefix }: { draft: ExpoLeadInput; setDraft: (d: ExpoLeadInput) => void; idPrefix: string }) {
  const set = (patch: Partial<ExpoLeadInput>) => setDraft({ ...draft, ...patch });
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end gap-3">
        <Field label="Expo" className="basis-64 grow">
          <VoiceInput voiceLabel="Expo" english id={`${idPrefix}-event`} value={draft.event_name} maxLength={120} autoComplete="off" placeholder="Expo name and place" onValueChange={(v) => set({ event_name: v })} />
        </Field>
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <Field label="Name" className="basis-64 grow">
          <VoiceInput voiceLabel="Name" english id={`${idPrefix}-name`} value={draft.name} maxLength={120} autoComplete="off" onValueChange={(v) => set({ name: v })} />
        </Field>
        <Field label="Mobile" className="basis-48 grow">
          <input className={field} value={draft.mobile} type="tel" inputMode="tel" autoComplete="off" placeholder="98765 43210" onChange={(e) => set({ mobile: e.target.value })} />
        </Field>
      </div>

      <div className="flex flex-col gap-2" role="radiogroup" aria-label="Customer segment">
        <span className="genie-label">Customer segment</span>
        <div className="grid grid-cols-2 gap-2 md:grid-cols-5">
          {SEGMENTS.map((s) => {
            const on = draft.segment === s.id;
            return (
              <button key={s.id} type="button" role="radio" aria-checked={on} className={`${on ? 'genie-choice-selected' : 'genie-choice'} w-full min-w-0`} onClick={() => set({ segment: s.id as Segment })}>
                {s.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex flex-col gap-2">
        <span className="genie-label">Follow-up</span>
        <div className="grid grid-cols-2 gap-2 md:grid-cols-5" role="radiogroup" aria-label="How to follow up">
          <button type="button" role="radio" aria-checked={!draft.follow_up_how} className={`${!draft.follow_up_how ? 'genie-choice-selected' : 'genie-choice'} w-full min-w-0`} onClick={() => set({ follow_up_how: '', follow_up_on: '' })}>
            No follow-up
          </button>
          {FOLLOW_UP_HOW.map((h) => {
            const on = draft.follow_up_how === h.id;
            return (
              <button
                key={h.id}
                type="button"
                role="radio"
                aria-checked={on}
                className={`${on ? 'genie-choice-selected' : 'genie-choice'} w-full min-w-0`}
                onClick={() => set({ follow_up_how: h.id as FollowUpHow, follow_up_on: draft.follow_up_on || dayFromToday(1) })}
              >
                {h.label}
              </button>
            );
          })}
        </div>
        {draft.follow_up_how && (
          <div className="flex flex-wrap items-end gap-3">
            <Field label="Follow-up date" className="basis-48">
              <input className={field} type="date" min={dayFromToday(0)} value={draft.follow_up_on} onChange={(e) => set({ follow_up_on: e.target.value })} />
            </Field>
            <div className="flex flex-wrap gap-2">
              {QUICK_DAYS.map((q) => (
                <button key={q.label} type="button" className="genie-btn-secondary" onClick={() => set({ follow_up_on: dayFromToday(q.days) })}>
                  {q.label}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      <Field label="Notes" className="w-full">
        <VoiceInput voiceLabel="Notes" multiline rows={3} id={`${idPrefix}-notes`} value={draft.notes} maxLength={1000} placeholder="What they need, vehicle, battery, budget…" onValueChange={(v) => set({ notes: v })} />
      </Field>
    </div>
  );
}

/** One lead in the list, with change and remove. */
function LeadRowView({ lead, ownerName, onSaved, onRemoved, api }: { lead: ExpoLead; ownerName: string | null; onSaved: (l: ExpoLead) => void; onRemoved: (id: string) => void; api: ExpoLeadsApi }) {
  const [editing, setEditing] = useState<ExpoLeadInput | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const save = async () => {
    if (!editing) return;
    const problem = expoLeadProblem(editing);
    if (problem) return setError(problem);
    setBusy(true);
    setError(null);
    try {
      onSaved(await api.updateLead(lead.id, cleanExpoLead(editing)));
      setEditing(null);
    } catch (e) {
      setError(saveErrorText(errorText(e)));
    } finally {
      setBusy(false);
    }
  };
  const remove = async () => {
    setBusy(true);
    setError(null);
    try {
      await api.deleteLead(lead.id);
      onRemoved(lead.id);
    } catch (e) {
      setError(errorText(e));
      setBusy(false);
    }
  };
  if (editing)
    return (
      <li className="flex flex-col gap-3 border-t border-genie-border py-4">
        <LeadForm draft={editing} setDraft={setEditing} idPrefix={`edit-${lead.id}`} />
        <ErrorBox message={error} />
        <div className="flex flex-wrap gap-3">
          <button type="button" className="genie-btn-secondary" disabled={busy} onClick={save}>
            Save changes
          </button>
          <button type="button" className="genie-btn-secondary" disabled={busy} onClick={() => setEditing(null)}>
            Cancel
          </button>
        </div>
      </li>
    );
  return (
    <li className="flex flex-col gap-1 border-t border-genie-border py-3 leading-[1.4]">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-base font-semibold text-genie-text">
          {lead.name} <span className="font-normal text-genie-text-secondary">· {lead.mobile}</span>
        </p>
        <span className="genie-pill border-genie-info-border bg-genie-info-bg text-genie-info-fg">{segmentLabel(lead.segment)}</span>
      </div>
      <p className="text-sm text-genie-text-secondary">
        {lead.follow_up_how ? `Follow up: ${followUpLabel(lead.follow_up_how)} on ${new Date(`${lead.follow_up_on}T00:00:00`).toLocaleDateString()}` : 'No follow-up'} · {lead.event_name} · {formatDateTime(lead.created_at)}
        {ownerName !== null && ` · ${ownerName}`}
      </p>
      {lead.notes && <p className="whitespace-pre-wrap text-sm text-genie-text">{lead.notes}</p>}
      <ErrorBox message={error} />
      <div className="flex flex-wrap items-center">
        <LinkButton disabled={busy} onClick={() => setEditing(toInput(lead))}>
          Change
        </LinkButton>
        <ConfirmButton link danger disabled={busy} question={`Remove ${lead.name}?`} confirmLabel="Remove" onConfirm={remove}>
          Remove
        </ConfirmButton>
      </div>
    </li>
  );
}

export default function ExpoLeads({ api, me, isAdmin }: { api: ExpoLeadsApi; me: { id: string; name: string }; isAdmin: boolean }) {
  const [leads, setLeads] = useState<ExpoLead[] | null>(null);
  const [names, setNames] = useState<Record<string, string>>({});
  const [loadError, setLoadError] = useState<string | null>(null);
  const [draft, setDraft] = useState<ExpoLeadInput>(() => emptyInput(loadEvent()));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [who, setWho] = useState<'mine' | 'all'>(isAdmin ? 'all' : 'mine');
  const [segment, setSegment] = useState<Segment | ''>('');

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [list, owners] = await Promise.all([api.listLeads(), isAdmin ? api.listOwnerNames() : Promise.resolve({})]);
        if (cancelled) return;
        setLeads(list);
        setNames(owners);
      } catch (e) {
        if (!cancelled) setLoadError(errorText(e));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [api, isAdmin]);

  const save = async () => {
    const problem = expoLeadProblem(draft);
    if (problem) return setError(problem);
    setSaving(true);
    setError(null);
    setSaved(null);
    try {
      const lead = await api.addLead(cleanExpoLead(draft));
      setLeads((l) => [lead, ...(l ?? [])]);
      saveEvent(lead.event_name);
      setDraft(emptyInput(lead.event_name));
      setSaved(`${lead.name} saved.`);
    } catch (e) {
      setError(saveErrorText(errorText(e)));
    } finally {
      setSaving(false);
    }
  };

  const ownerName = (id: string) => (id === me.id ? `${me.name || 'You'} (you)` : names[id] ?? 'Team member');
  const shown = useMemo(
    () => (leads ?? []).filter((l) => (who === 'all' || l.owner_id === me.id) && (!segment || l.segment === segment) && matchesExpoLead(l, query)),
    [leads, who, segment, query, me.id]
  );
  const mineToday = (leads ?? []).filter((l) => l.owner_id === me.id && recordedToday(l)).length;

  const download = async () => {
    const XLSX = await import('xlsx');
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(exportRows(shown, ownerName)), 'Expo leads');
    XLSX.writeFile(book, `expo_leads_${new Date().toISOString().slice(0, 10)}.xlsx`);
  };

  return (
    <div className="flex flex-col gap-6">
      <section className="genie-card">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="genie-card-title">Record a lead</h3>
          <span className="text-sm text-genie-text-secondary">You recorded {mineToday} today</span>
        </div>
        <LeadForm draft={draft} setDraft={setDraft} idPrefix="new" />
        <ErrorBox message={error} />
        {saved && (
          <div role="status" className="rounded-genie-md border border-genie-success-border bg-genie-success-bg px-4 py-3 text-sm text-genie-success-fg">
            {saved} Ready for the next visitor.
          </div>
        )}
        <div>
          <button type="button" className="genie-btn-primary" disabled={saving} onClick={save}>
            {saving ? 'Saving…' : 'Save lead'}
          </button>
        </div>
      </section>

      <section className="genie-card">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="genie-card-title">{isAdmin && who === 'all' ? 'All expo leads' : 'My expo leads'}</h3>
          {isAdmin && shown.length > 0 && (
            <button type="button" className="genie-btn-secondary" onClick={download}>
              Download Excel
            </button>
          )}
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <Field label="Search" className="basis-64 grow">
            <input className={field} value={query} type="search" placeholder="Name, mobile, notes or expo" onChange={(e) => setQuery(e.target.value)} />
          </Field>
          <Field label="Segment" className="basis-48">
            <select className={field} value={segment} onChange={(e) => setSegment(e.target.value as Segment | '')}>
              <option value="">All segments</option>
              {SEGMENTS.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
            </select>
          </Field>
          {isAdmin && (
            <Field label="Recorded by" className="basis-48">
              <select className={field} value={who} onChange={(e) => setWho(e.target.value as 'mine' | 'all')}>
                <option value="all">Everyone</option>
                <option value="mine">Me</option>
              </select>
            </Field>
          )}
        </div>
        <ErrorBox message={loadError} />
        {leads === null && !loadError ? (
          <p className="text-sm text-genie-text-secondary">Loading leads…</p>
        ) : shown.length === 0 ? (
          <p className="text-sm text-genie-text-secondary">{(leads ?? []).length ? 'No leads match.' : 'No leads yet. The leads you save show here.'}</p>
        ) : (
          <>
            <p className="text-sm text-genie-text-secondary">
              {shown.length} lead{shown.length === 1 ? '' : 's'}
            </p>
            <ul className="flex flex-col">
              {shown.map((l) => (
                <LeadRowView
                  key={l.id}
                  lead={l}
                  api={api}
                  ownerName={isAdmin ? ownerName(l.owner_id) : null}
                  onSaved={(n) => setLeads((all) => (all ?? []).map((x) => (x.id === n.id ? n : x)))}
                  onRemoved={(id) => setLeads((all) => (all ?? []).filter((x) => x.id !== id))}
                />
              ))}
            </ul>
          </>
        )}
      </section>
    </div>
  );
}
