import React, { useEffect, useMemo, useState } from 'react';
import type { Due, Expo, ExpoLead, ExpoLeadInput, ExpoLeadRow, ExpoRow, FollowUp, FollowUpArgs, FollowUpHow, HandOverArgs, SalesProgress, Segment, Status } from '../../lib/marketing/expoLeads.ts';
import {
  FOLLOW_UP_HOW,
  SEGMENTS,
  STATUSES,
  canHandOver,
  cleanExpoLead,
  dayFromToday,
  dueByMember,
  dueOf,
  duplicateGroups,
  emptyInput,
  expoLeadProblem,
  pickableExpos,
  rememberedExpo,
  exportRows,
  followUpLabel,
  loadErrorText,
  matchesExpoLead,
  readWithRetry,
  recordedToday,
  salesStageLabel,
  saveErrorText,
  segmentLabel,
  toInput,
} from '../../lib/marketing/expoLeads.ts';
import { ConfirmButton, ErrorBox, Field, KindNotice, LinkButton, errorText, field, formatDateTime } from '../vehicleService/ui.tsx';
import VoiceInput from '../VoiceInput.tsx';
import { DueByMemberCard, DuplicatesCard, ExposCard, FollowUpPanel, HandOverPanel, History, StatusPill, showDate } from './expoLeadParts.tsx';

/**
 * KAN-226: Expo leads (Marketing). Record each expo visitor: expo name (kept on this phone for the next lead),
 * name, mobile, customer segment, follow-up (date + how) and notes, with voice typing on the text fields.
 * A member sees their own leads; the marketing admin sees everyone's and downloads them.
 * KAN-227: status, follow-ups with history, due today / overdue; the marketing admin assigns leads to members (KAN-257: a member gives own leads too),
 * sees follow-ups due per member and merges leads with the same mobile.
 * KAN-235: the expo is picked from the list the marketing admin keeps (Team tab); the choice stays for the next lead.
 */
export interface ExpoLeadsApi {
  listLeads(): Promise<ExpoLead[]>;
  /** KAN-235: the expos (open and closed). */
  listExpos(): Promise<Expo[]>;
  /** KAN-235 marketing admin: add an expo (id null) or change one. */
  saveExpo(id: string | null, row: ExpoRow | { active: boolean }): Promise<Expo>;
  addLead(lead: ExpoLeadRow): Promise<ExpoLead>;
  updateLead(id: string, lead: ExpoLeadRow): Promise<ExpoLead>;
  deleteLead(id: string): Promise<void>;
  /** Marketing members and lead owners (is_member: leads may be given to them). */
  listTeam(): Promise<TeamMember[]>;
  /** A lead's follow-ups, newest first. */
  listFollowUps(leadId: string): Promise<FollowUp[]>;
  /** Record a follow-up; returns the lead with its new status and next follow-up. */
  recordFollowUp(args: FollowUpArgs): Promise<ExpoLead>;
  /** Marketing admin: give leads to another member; returns how many moved. */
  assignLeads(ids: string[], ownerId: string): Promise<number>;
  /** Marketing admin: keep one lead, move the other's notes and follow-ups to it, remove the other. */
  mergeLeads(keepId: string, dropId: string): Promise<ExpoLead>;
  /** KAN-228 marketing admin: salespeople to hand leads to. */
  listSalespeople(): Promise<{ user_id: string; name: string }[]>;
  /** KAN-228: Sales stage of the handed-over leads. */
  listSalesProgress(): Promise<SalesProgress[]>;
  /** KAN-228 marketing admin: hand an interested lead to a salesperson; returns the expo lead (now converted). */
  handOver(args: HandOverArgs): Promise<ExpoLead>;
}

export type TeamMember = { user_id: string; name: string; is_member: boolean };

/** Before KAN-235 the phone kept the typed expo name; now it keeps the expo picked from the list. */
const EVENT_KEY = 'genie.expoLeads.event';
const EXPO_KEY = 'genie.expoLeads.expo';
/** KAN-229: the open tab, remembered on the phone. */
type Tab = 'record' | 'leads' | 'team';
const TAB_KEY = 'genie.expoLeads.tab';
const loadTab = (isAdmin: boolean): Tab => {
  try {
    const v = localStorage.getItem(TAB_KEY);
    return v === 'leads' || (v === 'team' && isAdmin) ? v : 'record';
  } catch {
    return 'record';
  }
};
const saveTab = (v: Tab) => {
  try {
    localStorage.setItem(TAB_KEY, v);
  } catch {
    /* private mode: not remembered */
  }
};
const loadKept = () => {
  try {
    return { id: localStorage.getItem(EXPO_KEY) ?? '', name: localStorage.getItem(EVENT_KEY) ?? '' };
  } catch {
    return { id: '', name: '' };
  }
};
const keepExpo = (id: string, name: string) => {
  try {
    localStorage.setItem(EXPO_KEY, id);
    localStorage.setItem(EVENT_KEY, name);
  } catch {
    /* private mode: not remembered */
  }
};

const QUICK_DAYS = [
  { label: 'Tomorrow', days: 1 },
  { label: 'In 3 days', days: 3 },
  { label: 'Next week', days: 7 },
];

function LeadForm({ draft, setDraft, idPrefix, expos, keepId = '', isAdmin }: { draft: ExpoLeadInput; setDraft: (d: ExpoLeadInput) => void; idPrefix: string; expos: Expo[]; keepId?: string; isAdmin: boolean }) {
  const set = (patch: Partial<ExpoLeadInput>) => setDraft({ ...draft, ...patch });
  const choices = pickableExpos(expos, keepId);
  return (
    <div className="flex flex-col gap-4">
      {choices.length === 0 ? (
        <KindNotice title="No open expo yet" next={isAdmin ? 'Add the expo in the Team tab, under Expos.' : 'Ask the marketing admin to add the expo.'} />
      ) : (
        <div className="flex flex-wrap items-end gap-3">
          <Field label="Expo" className="basis-64 grow">
            <select
              id={`${idPrefix}-expo`}
              className={field}
              value={draft.expo_id}
              onChange={(e) => {
                const x = choices.find((c) => c.id === e.target.value);
                set({ expo_id: x?.id ?? '', event_name: x?.name ?? '' });
              }}
            >
              <option value="">Pick the expo</option>
              {choices.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                  {c.active ? '' : ' (closed)'}
                </option>
              ))}
            </select>
          </Field>
        </div>
      )}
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
        <div className="grid grid-cols-2 gap-2 md:grid-cols-3 lg:grid-cols-6">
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

/** One lead in the list: follow-up, history, change, remove (and a tick box for the marketing admin). */
function LeadRowView({
  lead,
  ownerName,
  nameOf,
  onSaved,
  onRemoved,
  api,
  today,
  ticked,
  onTick,
  progress,
  salespeople,
  onHandedOver,
  expos,
  isAdmin,
}: {
  expos: Expo[];
  isAdmin: boolean;
  lead: ExpoLead;
  ownerName: string | null;
  nameOf: (id: string | null) => string;
  onSaved: (l: ExpoLead) => void;
  onRemoved: (id: string) => void;
  api: ExpoLeadsApi;
  today: string;
  ticked?: boolean;
  onTick?: (on: boolean) => void;
  progress?: SalesProgress;
  salespeople?: { user_id: string; name: string }[];
  onHandedOver?: (l: ExpoLead) => void;
}) {
  const [mode, setMode] = useState<'view' | 'edit' | 'follow' | 'hand'>('view');
  const [editing, setEditing] = useState<ExpoLeadInput | null>(null);
  const [showHistory, setShowHistory] = useState(false);
  const [notesOpen, setNotesOpen] = useState(false);
  const [historyVersion, setHistoryVersion] = useState(0);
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
      setMode('view');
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
  const record = async (args: FollowUpArgs) => {
    onSaved(await api.recordFollowUp(args));
    setMode('view');
    setShowHistory(true);
    setHistoryVersion((v) => v + 1);
  };
  if (mode === 'edit' && editing)
    return (
      <li className="flex flex-col gap-3 border-t border-genie-border py-4">
        <LeadForm draft={editing} setDraft={setEditing} idPrefix={`edit-${lead.id}`} expos={expos} keepId={lead.expo_id ?? ''} isAdmin={isAdmin} />
        <ErrorBox message={error} />
        <div className="flex flex-wrap gap-3">
          <button type="button" className="genie-btn-secondary" disabled={busy} onClick={save}>
            Save changes
          </button>
          <button type="button" className="genie-btn-secondary" disabled={busy} onClick={() => setMode('view')}>
            Cancel
          </button>
        </div>
      </li>
    );
  const handOver = async (args: HandOverArgs) => {
    const l = await api.handOver(args);
    onSaved(l);
    onHandedOver?.(l);
    setMode('view');
    setShowHistory(true);
    setHistoryVersion((v) => v + 1);
  };
  const handed = Boolean(lead.handed_over_at);
  const due = dueOf(lead, today);
  const dueTone = due === 'overdue' ? 'font-semibold text-genie-danger-fg' : due === 'today' ? 'font-semibold text-genie-warning-fg' : 'text-genie-text-secondary';
  return (
    <li className="flex gap-3 border-t border-genie-border py-3 leading-[1.4]">
      {onTick && !handed && (
        <label className="flex h-12 w-12 shrink-0 cursor-pointer items-center justify-center" title="Tick to give to another member">
          <input type="checkbox" className="h-5 w-5" checked={Boolean(ticked)} aria-label={`Tick ${lead.name}`} onChange={(e) => onTick(e.target.checked)} />
        </label>
      )}
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <p className="text-base font-semibold text-genie-text">
            {lead.name} <span className="font-normal text-genie-text-secondary">· {lead.mobile}</span>
          </p>
          <div className="flex flex-wrap gap-2">
            <StatusPill status={lead.status} />
            <span className="genie-pill border-genie-info-border bg-genie-info-bg text-genie-info-fg">{segmentLabel(lead.segment)}</span>
          </div>
        </div>
        <p className="text-sm">
          <span className={dueTone}>
            {handed
              ? progress
                ? `Handed to Sales: ${progress.salesperson} · ${salesStageLabel(progress.stage)}`
                : 'Handed to Sales (the Sales lead was removed)'
              : lead.follow_up_how
              ? `${due === 'overdue' ? 'Overdue: ' : due === 'today' ? 'Today: ' : 'Next: '}${followUpLabel(lead.follow_up_how)} on ${showDate(lead.follow_up_on)}`
              : lead.status === 'not_interested'
                ? `Not interested: ${lead.status_reason ?? ''}`
                : 'No follow-up'}
          </span>
          <span className="text-genie-text-secondary">
            {' '}
            · {lead.event_name} · {formatDateTime(lead.created_at)}
            {ownerName !== null && ` · ${ownerName}`}
            {lead.assigned_by && lead.assigned_by !== lead.owner_id && ` · given by ${nameOf(lead.assigned_by)}${lead.assigned_at ? ` on ${showDate(lead.assigned_at.slice(0, 10))}` : ''}`}
          </span>
        </p>
        {lead.notes && (
          <button type="button" className={`whitespace-pre-wrap text-left text-sm text-genie-text ${notesOpen ? '' : 'line-clamp-2'}`} aria-expanded={notesOpen} title={notesOpen ? 'Show less' : 'Show all'} onClick={() => setNotesOpen((o) => !o)}>
            {lead.notes}
          </button>
        )}
        <ErrorBox message={error} />
        {mode === 'follow' ? (
          <FollowUpPanel lead={lead} onRecord={record} onCancel={() => setMode('view')} />
        ) : mode === 'hand' && salespeople ? (
          <HandOverPanel lead={lead} salespeople={salespeople} onHandOver={handOver} onCancel={() => setMode('view')} />
        ) : handed ? (
          <div className="flex flex-wrap items-center gap-y-2">
            <LinkButton onClick={() => setShowHistory((s) => !s)}>{showHistory ? 'Hide follow-ups' : 'Follow-ups'}</LinkButton>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-y-2">
            <button type="button" className="genie-btn-secondary mr-3" disabled={busy} onClick={() => setMode('follow')}>
              Record follow-up
            </button>
            {salespeople && canHandOver(lead) && (
              <button type="button" className="genie-btn-secondary mr-3" disabled={busy} onClick={() => setMode('hand')}>
                Hand over to Sales
              </button>
            )}
            <LinkButton onClick={() => setShowHistory((s) => !s)}>{showHistory ? 'Hide follow-ups' : 'Follow-ups'}</LinkButton>
            <LinkButton
              disabled={busy}
              onClick={() => {
                setEditing(toInput(lead));
                setMode('edit');
              }}
            >
              Change
            </LinkButton>
            <ConfirmButton link danger disabled={busy} question={`Remove ${lead.name} and its follow-ups?`} confirmLabel="Remove" onConfirm={remove}>
              Remove
            </ConfirmButton>
          </div>
        )}
        {showHistory && <History leadId={lead.id} load={api.listFollowUps} nameOf={nameOf} version={historyVersion} />}
      </div>
    </li>
  );
}

const DUE_FILTERS: { id: Due | 'all'; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'overdue', label: 'Overdue' },
  { id: 'today', label: 'Due today' },
  { id: 'upcoming', label: 'Upcoming' },
];
const DUE_RANK: Record<Due, number> = { overdue: 0, today: 1, upcoming: 2, none: 3 };

export default function ExpoLeads({ api, me, isAdmin }: { api: ExpoLeadsApi; me: { id: string; name: string }; isAdmin: boolean }) {
  const [leads, setLeads] = useState<ExpoLead[] | null>(null);
  const [team, setTeam] = useState<TeamMember[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loadAgain, setLoadAgain] = useState(0);
  const [expos, setExpos] = useState<Expo[]>([]);
  const [expoFilter, setExpoFilter] = useState('');
  const [draft, setDraft] = useState<ExpoLeadInput>(() => emptyInput());
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [who, setWho] = useState<string>(isAdmin ? 'all' : 'mine');
  const [segment, setSegment] = useState<Segment | ''>('');
  const [status, setStatus] = useState<Status | 'open' | 'handed' | ''>('');
  const [due, setDue] = useState<Due | 'all'>('all');
  const [sort, setSort] = useState<'newest' | 'follow_up'>('follow_up');
  const [tab, setTabState] = useState<Tab>(() => loadTab(isAdmin));
  const [moreFilters, setMoreFilters] = useState(false);
  const setTab = (v: Tab) => {
    setTabState(v);
    saveTab(v);
    window.scrollTo?.({ top: 0 });
  };
  const [ticked, setTicked] = useState<Set<string>>(new Set());
  const [assignTo, setAssignTo] = useState('');
  const [assigning, setAssigning] = useState(false);
  const [assignNote, setAssignNote] = useState<string | null>(null);
  const [assignError, setAssignError] = useState<string | null>(null);
  const [salespeople, setSalespeople] = useState<{ user_id: string; name: string }[]>([]);
  const [progress, setProgress] = useState<Record<string, SalesProgress>>({});
  const [handNote, setHandNote] = useState<string | null>(null);
  const today = dayFromToday(0);

  useEffect(() => {
    let cancelled = false;
    setLoadError(null);
    (async () => {
      try {
        const [list, people, sellers, moves, expoList] = await Promise.all([
          readWithRetry(() => api.listLeads(), errorText),
          api.listTeam().catch(() => [] as TeamMember[]),
          isAdmin ? api.listSalespeople().catch(() => []) : Promise.resolve([]),
          api.listSalesProgress().catch(() => [] as SalesProgress[]),
          readWithRetry(() => api.listExpos(), errorText),
        ]);
        if (cancelled) return;
        setLeads(list);
        setExpos(expoList);
        // KAN-235: the expo kept from the last lead, if it is still open
        const kept = loadKept();
        const start = rememberedExpo(expoList, kept.id, kept.name);
        if (start) setDraft((d) => (d.expo_id ? d : { ...d, expo_id: start.id, event_name: start.name }));
        setTeam(people);
        setSalespeople(sellers);
        setProgress(Object.fromEntries(moves.map((m) => [m.expo_lead_id, m])));
      } catch (e) {
        if (!cancelled) setLoadError(loadErrorText(errorText(e)));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [api, isAdmin, loadAgain]);

  // After a failed load: load again by itself when the phone is back online or the app is opened again.
  useEffect(() => {
    if (!loadError) return;
    const again = () => {
      if (document.visibilityState === 'visible') setLoadAgain((n) => n + 1);
    };
    window.addEventListener('online', again);
    document.addEventListener('visibilitychange', again);
    return () => {
      window.removeEventListener('online', again);
      document.removeEventListener('visibilitychange', again);
    };
  }, [loadError]);

  const save = async () => {
    const problem = expoLeadProblem(draft);
    if (problem) return setError(problem);
    setSaving(true);
    setError(null);
    setSaved(null);
    try {
      const lead = await api.addLead(cleanExpoLead(draft));
      setLeads((l) => [lead, ...(l ?? [])]);
      keepExpo(lead.expo_id ?? '', lead.event_name);
      setDraft(emptyInput(lead.expo_id ?? '', lead.event_name));
      setSaved(`${lead.name} saved.`);
    } catch (e) {
      setError(saveErrorText(errorText(e)));
    } finally {
      setSaving(false);
    }
  };

  const names = useMemo(() => Object.fromEntries(team.map((m) => [m.user_id, m.name])), [team]);
  const ownerName = (id: string) => (id === me.id ? `${me.name || 'You'} (you)` : names[id] ?? 'Team member');
  const nameOf = (id: string | null) => (id ? ownerName(id) : 'Someone');
  const saveExpo = async (id: string | null, row: ExpoRow | { active: boolean }) => {
    const e = await api.saveExpo(id, row);
    setExpos((all) => (id ? all.map((x) => (x.id === e.id ? e : x)) : [e, ...all]));
    if (!e.active && draft.expo_id === e.id) setDraft((d) => ({ ...d, expo_id: '', event_name: '' }));
    return e;
  };
  const mine = (l: ExpoLead) => who === 'all' || (who === 'mine' ? l.owner_id === me.id : l.owner_id === who);
  const base = useMemo(
    () => (leads ?? []).filter((l) => mine(l) && (!expoFilter || l.expo_id === expoFilter) && (!segment || l.segment === segment) && (!status || (status === 'open' ? !['not_interested', 'converted'].includes(l.status) : status === 'handed' ? Boolean(l.handed_over_at) : l.status === status)) && matchesExpoLead(l, query)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [leads, who, segment, status, query, me.id, expoFilter]
  );
  const dueCount = (d: Due) => base.filter((l) => dueOf(l, today) === d).length;
  const shown = useMemo(() => {
    const list = base.filter((l) => due === 'all' || dueOf(l, today) === due);
    if (sort === 'follow_up')
      return [...list].sort((a, b) => DUE_RANK[dueOf(a, today)] - DUE_RANK[dueOf(b, today)] || (a.follow_up_on ?? '').localeCompare(b.follow_up_on ?? '') || b.created_at.localeCompare(a.created_at));
    return list;
  }, [base, due, sort, today]);
  const mineToday = (leads ?? []).filter((l) => l.owner_id === me.id && recordedToday(l)).length;
  const members = team.filter((m) => m.is_member);

  const download = async () => {
    const XLSX = await import('xlsx');
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(exportRows(shown, ownerName)), 'Expo leads');
    XLSX.writeFile(book, `expo_leads_${new Date().toISOString().slice(0, 10)}.xlsx`);
  };

  const assign = async () => {
    if (!assignTo || !ticked.size) return;
    setAssigning(true);
    setAssignError(null);
    setAssignNote(null);
    try {
      const ids = [...ticked];
      const moved = await api.assignLeads(ids, assignTo);
      // KAN-257: a member who gives own leads no longer sees them; the admin still does
      setLeads((all) =>
        isAdmin
          ? (all ?? []).map((l) => (ticked.has(l.id) ? { ...l, owner_id: assignTo, assigned_by: me.id, assigned_at: new Date().toISOString() } : l))
          : (all ?? []).filter((l) => !ticked.has(l.id)),
      );
      setTicked(new Set());
      setAssignNote(`${moved} lead${moved === 1 ? '' : 's'} given to ${ownerName(assignTo)}.`);
    } catch (e) {
      setAssignError(saveErrorText(errorText(e)));
    } finally {
      setAssigning(false);
    }
  };

  const merge = async (keep: ExpoLead, drop: ExpoLead) => {
    const kept = await api.mergeLeads(keep.id, drop.id);
    setLeads((all) => (all ?? []).filter((l) => l.id !== drop.id).map((l) => (l.id === kept.id ? kept : l)));
  };

  const mineOrAll = (leads ?? []).filter((l) => (isAdmin ? true : l.owner_id === me.id));
  const dueNow = mineOrAll.filter((l) => ['overdue', 'today'].includes(dueOf(l, today))).length;
  const dupGroups = isAdmin && leads ? duplicateGroups(leads) : [];
  const filtersOn = [expoFilter, status, segment, sort !== 'follow_up' ? sort : '', isAdmin && who !== 'all' ? who : ''].filter(Boolean).length;
  const TABS: { id: Tab; label: string }[] = [
    { id: 'record', label: 'Record' },
    { id: 'leads', label: dueNow ? `Leads · ${dueNow} due` : leads ? `Leads (${mineOrAll.length})` : 'Leads' },
    ...(isAdmin ? [{ id: 'team' as Tab, label: dupGroups.length ? `Team · ${dupGroups.length} same` : 'Team' }] : []),
  ];

  return (
    <div className="flex flex-col gap-4">
      <div role="tablist" aria-label="Expo leads" className={`grid gap-2 ${isAdmin ? 'grid-cols-3' : 'grid-cols-2'} md:max-w-xl`}>
        {TABS.map((x) => (
          <button
            key={x.id}
            type="button"
            role="tab"
            aria-selected={tab === x.id}
            className={`${tab === x.id ? 'genie-choice-selected' : 'genie-choice'} w-full min-w-0 px-2 ${x.id === 'leads' && dueNow ? 'text-genie-danger-fg' : ''}`}
            onClick={() => setTab(x.id)}
          >
            {x.label}
          </button>
        ))}
      </div>

      {loadError && (
        <div role="alert" className="flex flex-col gap-3">
          <ErrorBox message={loadError} />
          <div>
            <button type="button" className="genie-btn-secondary" onClick={() => setLoadAgain((n) => n + 1)}>
              Try again
            </button>
          </div>
        </div>
      )}

      {leads === null && !loadError && tab !== 'leads' && <p className="text-sm text-genie-text-secondary">Loading…</p>}

      {tab === 'record' && leads && (
      <section className="genie-card">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="genie-card-title">Record a lead</h3>
          <span className="text-sm text-genie-text-secondary">You recorded {mineToday} today</span>
        </div>
        <LeadForm draft={draft} setDraft={setDraft} idPrefix="new" expos={expos} isAdmin={isAdmin} />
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
      )}

      {tab === 'team' && isAdmin && leads && (
        <>
          <ExposCard expos={expos} leadCount={(id) => leads.filter((l) => l.expo_id === id).length} onSave={saveExpo} />
          <DueByMemberCard rows={dueByMember(leads, today, dayFromToday(7))} nameOf={ownerName} />
          {dupGroups.length ? (
            <DuplicatesCard groups={dupGroups} nameOf={ownerName} onMerge={merge} />
          ) : (
            <p className="text-sm text-genie-text-secondary">No visitor was recorded twice.</p>
          )}
        </>
      )}

      {tab === 'leads' && (
      <section className="genie-card">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="genie-card-title">{isAdmin && who !== 'mine' ? 'Expo leads' : 'My expo leads'}</h3>
          {isAdmin && shown.length > 0 && (
            <button type="button" className="genie-btn-secondary" onClick={download}>
              Download Excel
            </button>
          )}
        </div>
        <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Follow-up due">
          {DUE_FILTERS.map((d) => {
            const on = due === d.id;
            const n = d.id === 'all' ? base.length : dueCount(d.id);
            return (
              <button key={d.id} type="button" role="radio" aria-checked={on} className={`${on ? 'genie-choice-selected' : 'genie-choice'} min-w-0 px-4 ${d.id === 'overdue' && n ? 'text-genie-danger-fg' : ''}`} onClick={() => setDue(d.id)}>
                {d.label}
                {leads && ` (${n})`}
              </button>
            );
          })}
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <Field label="Search" className="basis-64 grow">
            <input className={field} value={query} type="search" placeholder="Name, mobile, notes or expo" onChange={(e) => setQuery(e.target.value)} />
          </Field>
          <button type="button" className="genie-btn-secondary" aria-expanded={moreFilters} onClick={() => setMoreFilters((o) => !o)}>
            {moreFilters ? 'Fewer filters' : filtersOn ? `More filters (${filtersOn} on)` : 'More filters'}
          </button>
        </div>
        {moreFilters && (
        <div className="flex flex-wrap items-end gap-3">
          <Field label="Status" className="basis-40">
            <select className={field} value={status} onChange={(e) => setStatus(e.target.value as Status | 'open' | 'handed' | '')}>
              <option value="">All statuses</option>
              <option value="open">Still open</option>
              <option value="handed">Handed to Sales</option>
              {STATUSES.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
            </select>
          </Field>
          {expos.length > 1 && (
            <Field label="Expo" className="basis-40">
              <select className={field} value={expoFilter} onChange={(e) => setExpoFilter(e.target.value)}>
                <option value="">All expos</option>
                {pickableExpos(expos.map((x) => ({ ...x, active: true }))).map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.name}
                  </option>
                ))}
              </select>
            </Field>
          )}
          <Field label="Segment" className="basis-40">
            <select className={field} value={segment} onChange={(e) => setSegment(e.target.value as Segment | '')}>
              <option value="">All segments</option>
              {SEGMENTS.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Order" className="basis-40">
            <select className={field} value={sort} onChange={(e) => setSort(e.target.value as 'newest' | 'follow_up')}>
              <option value="newest">Newest first</option>
              <option value="follow_up">Follow-up date</option>
            </select>
          </Field>
          {isAdmin && (
            <Field label="Recorded by" className="basis-40">
              <select className={field} value={who} onChange={(e) => setWho(e.target.value)}>
                <option value="all">Everyone</option>
                <option value="mine">Me</option>
                {team
                  .filter((m) => m.user_id !== me.id)
                  .map((m) => (
                    <option key={m.user_id} value={m.user_id}>
                      {m.name}
                    </option>
                  ))}
              </select>
            </Field>
          )}
        </div>
        )}
        {ticked.size > 0 && (
          <div className="flex flex-wrap items-end gap-3 rounded-genie-md bg-genie-muted p-3">
            <p className="basis-full text-sm font-semibold text-genie-text">{ticked.size} ticked</p>
            <Field label="Give to" className="basis-56">
              <select className={field} value={assignTo} onChange={(e) => setAssignTo(e.target.value)}>
                <option value="">Pick a member</option>
                {members.filter((m) => isAdmin || m.user_id !== me.id).map((m) => (
                  <option key={m.user_id} value={m.user_id}>
                    {m.user_id === me.id ? `${m.name} (you)` : m.name}
                  </option>
                ))}
              </select>
            </Field>
            <ConfirmButton
              disabled={!assignTo || assigning}
              question={`Give ${ticked.size} lead${ticked.size === 1 ? '' : 's'} to ${assignTo ? ownerName(assignTo) : ''}?${isAdmin ? '' : ' They leave your list.'}`}
              confirmLabel="Give"
              onConfirm={assign}
            >
              {assigning ? 'Giving…' : 'Give ticked leads'}
            </ConfirmButton>
            <button type="button" className="genie-btn-secondary" disabled={assigning} onClick={() => setTicked(new Set())}>
              Untick all
            </button>
          </div>
        )}
        {handNote && (
          <div role="status" className="rounded-genie-md border border-genie-success-border bg-genie-success-bg px-4 py-3 text-sm text-genie-success-fg">
            {handNote}
          </div>
        )}
        <ErrorBox message={assignError} />
        {assignNote && (
          <div role="status" className="rounded-genie-md border border-genie-success-border bg-genie-success-bg px-4 py-3 text-sm text-genie-success-fg">
            {assignNote}
          </div>
        )}
        {leads === null ? (
          <p className="text-sm text-genie-text-secondary">{loadError ? 'Your leads are not loaded yet.' : 'Loading leads…'}</p>
        ) : shown.length === 0 ? (
          <p className="text-sm text-genie-text-secondary">{leads.length ? 'No leads match.' : 'No leads yet. The leads you save show here.'}</p>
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
                  expos={expos}
                  isAdmin={isAdmin}
                  api={api}
                  today={today}
                  nameOf={nameOf}
                  ownerName={isAdmin ? ownerName(l.owner_id) : null}
                  ticked={ticked.has(l.id)}
                  onTick={
                    isAdmin || l.owner_id === me.id
                      ? (on) =>
                          setTicked((s) => {
                            const n = new Set(s);
                            if (on) n.add(l.id);
                            else n.delete(l.id);
                            return n;
                          })
                      : undefined
                  }
                  progress={progress[l.id]}
                  salespeople={isAdmin ? salespeople : undefined}
                  onHandedOver={(n) => {
                    const seller = salespeople.find((s) => s.user_id === n.handed_over_to)?.name ?? 'the salesperson';
                    setProgress((p) => ({ ...p, [n.id]: { expo_lead_id: n.id, salesperson: seller, stage: 'lead', stage_changed_at: new Date().toISOString() } }));
                    setHandNote(`${n.name} handed to ${seller}. They have a call for today in Sales.`);
                  }}
                  onSaved={(n) => setLeads((all) => (all ?? []).map((x) => (x.id === n.id ? n : x)))}
                  onRemoved={(id) => setLeads((all) => (all ?? []).filter((x) => x.id !== id))}
                />
              ))}
            </ul>
          </>
        )}
      </section>
      )}
    </div>
  );
}
