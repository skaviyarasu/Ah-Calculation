import React, { useEffect, useMemo, useState } from 'react';
import type { Pack, Rate } from '../../lib/priceCalculator/index.ts';
import type { Lead, LeadInput, LeadRow, SentPriceList, UploadPlan } from '../../lib/salesLeads/index.ts';
import { assignPlan, cleanLead, leadProblem, mapText, mapUrl, matchesLead, parseMap, planUpload } from '../../lib/salesLeads/index.ts';
import type { PriceListsApi } from './priceListParts.tsx';
import { PriceListBuilder, PriceListHistory } from './priceListParts.tsx';
import type { LeadNeedsApi } from './LeadNeeds.tsx';
import type { OrdersApi } from './Orders.tsx';
import { LeadOrdersCard } from './Orders.tsx';
import type { LeadActivitiesApi } from './Activities.tsx';
import { LeadActivitiesCard, LeadChallengesCard } from './Activities.tsx';
import { LeadStatusCard, NeedsCard, StageChancesCard, StagePill } from './LeadNeeds.tsx';
import type { Chances, LeadType, Stage } from '../../lib/salesLeads/needs.ts';
import { DEFAULT_CHANCES, LEAD_TYPES, STAGES, chanceMap, leadTotals, weighted } from '../../lib/salesLeads/needs.ts';
import { kwhText, sumKwh } from '../../lib/energy/index.ts';
import { ConfirmButton, ErrorBox, Field, KindNotice, LinkButton, errorText, field, formatDateTime } from '../vehicleService/ui.tsx';
import VoiceInput from '../VoiceInput.tsx';
import type { Goal, GoalInput, GoalPlan as GoalPlanRow, GoalRow } from '../../lib/salesGoals/index.ts';
import { PLAN_STATUS_LABELS, canAddGoals, canChangeGoal, canEditGoals, cleanGoal, goalPreview, goalProblem, suggestGoal, toGoalInput } from '../../lib/salesGoals/index.ts';
import { AddedPill, GoalFields, GoalSummary, PlanStatusPill } from './GoalPlan.tsx';
import { useWarranties } from './Orders.tsx';
import { addMonths, monthName, thisMonth } from '../../lib/salesTargets/index.ts';
import type { Activity } from '../../lib/salesActivities/index.ts';
import type { Attention } from '../../lib/salesActivities/meeting.ts';
import { ATTENTION, hasAttention, leadGaps } from '../../lib/salesActivities/meeting.ts';
import { inr } from '../../lib/priceCalculator/index.ts';
import { dateText } from './Orders.tsx';
import type { Enquiry } from '../../lib/salesLeads/enquiry.ts';
import { ENQUIRIES, ENQUIRY_NOTE_MAX, countByEnquiry, enquiriesOf, enquiryText, toggleEnquiry } from '../../lib/salesLeads/enquiry.ts';


export interface LeadsApi extends PriceListsApi, LeadNeedsApi, OrdersApi, LeadActivitiesApi {
  listPacks(): Promise<Pack[]>;
  listRates(): Promise<Rate[]>;
  listLeads(): Promise<Lead[]>;
  addLead(lead: LeadRow): Promise<Lead>;
  addLeads(leads: LeadRow[]): Promise<number>;
  updateLead(id: string, lead: LeadRow): Promise<Lead>;
  deleteLead(id: string): Promise<void>;
  addLeadPack(leadId: string, packId: string): Promise<void>;
  removeLeadPack(leadId: string, packId: string): Promise<void>;
  /** Admin: owner id → name. */
  listOwnerNames(): Promise<Record<string, string>>;
  /** Admin: who leads can be assigned to. */
  listSalespeople(): Promise<Salesperson[]>;
  /** Admin: give leads to another salesperson; returns how many moved. */
  assignLeads(ids: string[], ownerId: string): Promise<number>;
  /** KAN-260 / KAN-270: this and next month's goal on the lead page (same goals and plans as Plan my month). */
  listPlans(month: string): Promise<GoalPlanRow[]>;
  ensurePlan(month: string): Promise<GoalPlanRow>;
  addGoal(row: GoalRow): Promise<Goal>;
  updateGoal(id: string, change: Omit<GoalRow, 'month' | 'lead_id'>): Promise<Goal>;
  /** KAN-266: leads without a goal or a next activity (list filter). */
  listGoals(month: string): Promise<Goal[]>;
  listPlannedActivities(): Promise<Activity[]>;
}

type Salesperson = { user_id: string; name: string };

const EMPTY: LeadInput = { name: '', phone: '', location: '', company: '', map: '', enquiry_for: [], enquiry_note: '' };

/** The lead's own details as the form holds them. */
const toInput = (l: Lead): LeadInput => ({ name: l.name, phone: l.phone, location: l.location ?? '', company: l.company ?? '', map: mapText(l), enquiry_for: enquiriesOf(l), enquiry_note: l.enquiry_note ?? '' });

/**
 * Name, company (optional), phone, location (required), map location (optional: this phone's GPS, a pasted
 * map link, or "latitude, longitude") (KAN-142).
 */
function LeadFields({ draft, setDraft, idPrefix }: { draft: LeadInput; setDraft: (d: LeadInput) => void; idPrefix: string }) {
  const [locating, setLocating] = useState(false);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const map = parseMap(draft.map);
  const url = map ? mapUrl(map) : null;
  const useMyLocation = () => {
    if (!('geolocation' in navigator)) {
      setGpsError('This browser cannot give the location. Paste a map link instead.');
      return;
    }
    setLocating(true);
    setGpsError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        setDraft({ ...draft, map: `${pos.coords.latitude.toFixed(6)}, ${pos.coords.longitude.toFixed(6)}` });
      },
      (err) => {
        setLocating(false);
        setGpsError(err.code === err.PERMISSION_DENIED ? 'Location is blocked for this app. Allow it in the browser settings, or paste a map link.' : 'Could not get the location. Try again outside, or paste a map link.');
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 }
    );
  };
  return (
    <div className="flex flex-col gap-3">
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-sm font-medium text-genie-text">Enquiry for (tick one or more)</legend>
        <div className="flex flex-wrap gap-2">
          {ENQUIRIES.map((e) => {
            const on = draft.enquiry_for.includes(e.id);
            return (
              <button key={e.id} type="button" aria-pressed={on} className={on ? 'genie-choice-selected' : 'genie-choice'} onClick={() => setDraft({ ...draft, enquiry_for: toggleEnquiry(draft.enquiry_for, e.id) })}>
                {e.label}
              </button>
            );
          })}
        </div>
      </fieldset>
      <Field label="Enquiry note (optional)" className="w-full">
        <VoiceInput voiceLabel="Enquiry note" value={draft.enquiry_note ?? ''} maxLength={ENQUIRY_NOTE_MAX} autoComplete="off" placeholder="Vehicle model, year, what they want" onValueChange={(v) => setDraft({ ...draft, enquiry_note: v })} />
      </Field>
      <div className="flex flex-wrap items-end gap-3">
        <Field label="Name" className="basis-56 grow">
          <VoiceInput voiceLabel="Name" english id={`${idPrefix}-name`} value={draft.name} maxLength={120} autoComplete="off" onValueChange={(v) => setDraft({ ...draft, name: v })} />
        </Field>
        <Field label="Company (optional)" className="basis-56 grow">
          <VoiceInput voiceLabel="Company" english value={draft.company ?? ''} maxLength={120} autoComplete="off" onValueChange={(v) => setDraft({ ...draft, company: v })} />
        </Field>
        <Field label="Phone" className="basis-44 grow">
          <input className={field} value={draft.phone} type="tel" inputMode="tel" autoComplete="off" onChange={(e) => setDraft({ ...draft, phone: e.target.value })} />
        </Field>
        <Field label="Location" className="basis-44 grow">
          <VoiceInput voiceLabel="Location" english value={draft.location} maxLength={200} autoComplete="off" placeholder="Town or area" onValueChange={(v) => setDraft({ ...draft, location: v })} />
        </Field>
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <Field label="Map location (optional)" className="basis-72 grow">
          <input
            className={field}
            value={draft.map ?? ''}
            maxLength={500}
            autoComplete="off"
            placeholder="Paste a Google Maps link, or 9.9252, 78.1198"
            onChange={(e) => setDraft({ ...draft, map: e.target.value })}
          />
        </Field>
        <button type="button" className="genie-btn-secondary" disabled={locating} onClick={useMyLocation}>
          {locating ? 'Finding…' : 'Use my location'}
        </button>
        {url && (
          <a className="genie-btn-secondary" href={url} target="_blank" rel="noopener noreferrer">
            Open map
          </a>
        )}
      </div>
      {gpsError && <KindNotice title="No location from the phone" next={gpsError} />}
    </div>
  );
}

/**
 * KAN-141: a salesperson's own leads (name, phone, location), the battery models each lead wants, and a
 * price list PDF with the lead's name to share or download. Other salespeople's leads are never shown
 * (database row-level security); the admin sees everyone's, with the salesperson's name.
 */
export default function Leads({
  api,
  me,
  isAdmin,
  initial,
  onMakeJobCard,
  onSetGoal,
  onReviewPlan,
}: {
  api: LeadsApi;
  me: { id: string; name: string };
  isAdmin: boolean;
  /** UI audit: open this lead. */
  initial?: { openLeadId?: string };
  /** KAN-258: open New job card for a vehicle service lead; only when this person may create job cards. */
  onMakeJobCard?: (customer: { name: string; phone: string }) => void;
  /** KAN-259: open Plan my month with this lead chosen in "Add a goal". */
  onSetGoal?: (leadId: string, month: string) => void;
  /** KAN-260 (admin): open a salesperson's plan for review. */
  onReviewPlan?: (ownerId: string, month: string) => void;
}) {
  const [packs, setPacks] = useState<Pack[]>([]);
  const [rates, setRates] = useState<Rate[]>([]);
  const [leads, setLeads] = useState<Lead[]>([]);
  const [owners, setOwners] = useState<Record<string, string>>({});
  const [salespeople, setSalespeople] = useState<Salesperson[]>([]);
  const [sent, setSent] = useState<SentPriceList[]>([]);
  const [chances, setChances] = useState<Chances>(DEFAULT_CHANCES);
  const [monthGoals, setMonthGoals] = useState<Goal[]>([]);
  const [planned, setPlanned] = useState<Activity[]>([]);
  const [openId, setOpenId] = useState<string | null>(initial?.openLeadId ?? null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [p, r, l, o, sp, pl, ch, gs, ac] = await Promise.all([
          api.listPacks(),
          api.listRates(),
          api.listLeads(),
          isAdmin ? api.listOwnerNames() : Promise.resolve({}),
          isAdmin ? api.listSalespeople() : Promise.resolve([] as Salesperson[]),
          api.listPriceLists(),
          api.listStageChances(),
          api.listGoals(thisMonth()).catch(() => [] as Goal[]),
          api.listPlannedActivities().catch(() => [] as Activity[]),
        ]);
        if (cancelled) return;
        setMonthGoals(gs);
        setPlanned(ac);
        setChances(chanceMap(ch));
        setSent(pl);
        setSalespeople(sp);
        setPacks(p);
        setRates(r);
        setLeads(l);
        setOwners(o);
      } catch (e) {
        if (!cancelled) setError(errorText(e));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [api, isAdmin]);

  const reload = async () => setLeads(await api.listLeads());
  // KAN-266: goals and next activities change on the lead page; refresh them when coming back to the list
  useEffect(() => {
    if (openId || loading) return;
    let cancelled = false;
    Promise.all([api.listGoals(thisMonth()), api.listPlannedActivities()])
      .then(([gs, ac]) => {
        if (cancelled) return;
        setMonthGoals(gs);
        setPlanned(ac);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [api, openId, loading]);
  const replace = (lead: Lead) => setLeads((old) => old.map((l) => (l.id === lead.id ? lead : l)));
  const open = leads.find((l) => l.id === openId) ?? null;

  if (loading) return <p className="text-sm text-genie-text-secondary">Loading leads…</p>;

  return (
    <div className="flex flex-col gap-4">
      <ErrorBox message={error} />
      {open ? (
        <LeadPage
          api={api}
          lead={open}
          packs={packs}
          rates={rates}
          preparedBy={isAdmin && open.owner_id !== me.id ? owners[open.owner_id] ?? me.name : me.name}
          ownerName={isAdmin && open.owner_id !== me.id ? owners[open.owner_id] ?? 'another salesperson' : null}
          chances={chances}
          isAdmin={isAdmin}
          meId={me.id}
          onMakeJobCard={onMakeJobCard}
          onSetGoal={open.owner_id === me.id ? onSetGoal : undefined}
          onReviewPlan={isAdmin && open.owner_id !== me.id ? onReviewPlan : undefined}
          history={sent.filter((x) => x.lead_id === open.id)}
          onSent={(row) => setSent((old) => [row, ...old])}
          assign={isAdmin ? <AssignBox api={api} ids={[open.id]} leads={leads} salespeople={salespeople} owners={owners} me={me} onAssigned={reload} onError={setError} /> : null}
          onBack={() => setOpenId(null)}
          onChanged={replace}
          onDeleted={() => {
            setLeads((old) => old.filter((l) => l.id !== open.id));
            setSent((old) => old.filter((x) => x.lead_id !== open.id));
            setOpenId(null);
          }}
          onError={setError}
        />
      ) : (
        <>
        {isAdmin && <StageChancesCard api={api} chances={chances} onSaved={setChances} onError={setError} />}
        <LeadList
          api={api}
          leads={leads}
          packs={packs}
          rates={rates}
          chances={chances}
          me={me}
          isAdmin={isAdmin}
          owners={owners}
          salespeople={salespeople}
          goals={monthGoals}
          planned={planned}
          onAssigned={reload}
          onOpen={(id) => {
            setError(null);
            setOpenId(id);
          }}
          onAdded={(lead) => setLeads((old) => [lead, ...old])}
          onUploaded={reload}
          onError={setError}
        />
        </>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- list, add, upload

function LeadList({
  api,
  leads,
  packs,
  rates,
  chances,
  me,
  isAdmin,
  owners,
  salespeople,
  goals,
  planned,
  onAssigned,
  onOpen,
  onAdded,
  onUploaded,
  onError,
}: {
  api: LeadsApi;
  leads: Lead[];
  packs: Pack[];
  rates: Rate[];
  chances: Chances;
  me: { id: string; name: string };
  isAdmin: boolean;
  owners: Record<string, string>;
  salespeople: Salesperson[];
  goals: Goal[];
  planned: Activity[];
  onAssigned: () => Promise<void>;
  onOpen: (id: string) => void;
  onAdded: (lead: Lead) => void;
  onUploaded: () => Promise<void>;
  onError: (m: string | null) => void;
}) {
  const [draft, setDraft] = useState<LeadInput>(EMPTY);
  const [tried, setTried] = useState(false);
  const [saving, setSaving] = useState(false);
  const [query, setQuery] = useState('');
  const [owner, setOwner] = useState('');
  const [stage, setStage] = useState<'' | 'open' | Stage>('open');
  const [enquiry, setEnquiry] = useState<'' | Enquiry>('');
  const [leadType, setLeadType] = useState<'' | LeadType>('');
  const [attention, setAttention] = useState<'' | Attention>('');
  const [upload, setUpload] = useState<{ file: string; plan: UploadPlan } | null>(null);
  const [uploaded, setUploaded] = useState<string | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());

  const mine = useMemo(() => leads.filter((l) => l.owner_id === me.id), [leads, me.id]);
  const problem = leadProblem(draft);
  const duplicate = !problem && mine.find((l) => l.phone === cleanLead(draft).phone);
  const stageOf = (l: Lead): Stage => l.stage ?? 'lead';
  const inStage = (l: Lead) => !stage || (stage === 'open' ? stageOf(l) !== 'customer' && stageOf(l) !== 'lost' : stageOf(l) === stage);
  // KAN-266: dealer / end customer, and leads without a goal this month or a next activity
  const gapsOf = useMemo(() => new Map(leads.map((l) => [l.id, leadGaps(l, goals, planned)])), [leads, goals, planned]);
  const typeOf = (l: Lead): LeadType => l.lead_type ?? 'end_customer';
  const beforeAttention = leads.filter((l) => (!owner || l.owner_id === owner) && inStage(l) && (!enquiry || enquiriesOf(l).includes(enquiry)) && (!leadType || typeOf(l) === leadType) && matchesLead(l, query));
  const shown = beforeAttention.filter((l) => !attention || hasAttention(gapsOf.get(l.id) ?? null, attention));
  const attentionCount = (a: Attention) => beforeAttention.filter((l) => hasAttention(gapsOf.get(l.id) ?? null, a)).length;
  const typeCount = (t: LeadType) => leads.filter((l) => (!owner || l.owner_id === owner) && inStage(l) && typeOf(l) === t).length;
  // KAN-258: how many leads ask for each kind, before the enquiry filter
  const enquiryCounts = countByEnquiry(leads.filter((l) => (!owner || l.owner_id === owner) && inStage(l) && matchesLead(l, query))).filter((c) => c.count > 0);
  const kwhOf = useMemo(() => new Map(leads.map((l) => [l.id, leadTotals(l.needs ?? [], packs, rates).kwh])), [leads, packs, rates]);
  const shownKwh = sumKwh(shown.map((l) => kwhOf.get(l.id) ?? 0));
  const shownWeighted = sumKwh(shown.map((l) => weighted(kwhOf.get(l.id) ?? 0, stageOf(l), chances)));
  const ownerIds = [...new Set(leads.map((l) => l.owner_id))];
  const ownerName = (id: string) => (id === me.id ? 'You' : owners[id] ?? 'Another salesperson');
  const pickedShown = shown.filter((l) => picked.has(l.id));
  const allShownPicked = shown.length > 0 && pickedShown.length === shown.length;
  const togglePick = (id: string) =>
    setPicked((old) => {
      const next = new Set(old);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const add = async () => {
    setTried(true);
    if (problem || duplicate) return;
    setSaving(true);
    onError(null);
    try {
      onAdded(await api.addLead(cleanLead(draft)));
      setDraft(EMPTY);
      setTried(false);
      setUploaded(null);
    } catch (e) {
      onError(errorText(e));
    } finally {
      setSaving(false);
    }
  };

  const readFile = async (file: File) => {
    onError(null);
    setUploaded(null);
    try {
      const XLSX = await import('xlsx');
      const book = XLSX.read(await file.arrayBuffer(), { type: 'array' });
      const sheet = book.Sheets[book.SheetNames[0]];
      const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, raw: true, defval: '' });
      setUpload({ file: file.name, plan: planUpload(rows, mine.map((l) => l.phone)) });
    } catch (e) {
      onError(`Could not read ${file.name}: ${errorText(e)}. Save it as .xlsx or .csv and try again.`);
    }
  };

  const addUploaded = async () => {
    if (!upload) return;
    setSaving(true);
    onError(null);
    try {
      const n = await api.addLeads(upload.plan.add.map(({ row: _row, ...lead }) => lead));
      await onUploaded();
      setUploaded(`${n} ${n === 1 ? 'lead' : 'leads'} added from ${upload.file}.`);
      setUpload(null);
    } catch (e) {
      onError(errorText(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <section className="genie-card">
        <div>
          <h3 className="genie-card-title">Add a lead</h3>
          <p className="text-xs text-genie-text-secondary">Your leads are yours: other salespeople cannot see them{isAdmin ? '' : ' (the admin can)'}.</p>
        </div>
        <LeadFields draft={draft} setDraft={setDraft} idPrefix="new-lead" />
        <div>
          <button type="button" className="genie-btn-primary" disabled={saving} onClick={add}>
            Add lead
          </button>
        </div>
        {tried && problem && <KindNotice title="Not added yet" next={problem} />}
        {duplicate && (
          <KindNotice title={`${duplicate.phone} is already your lead ${duplicate.name}`} actions={<LinkButton onClick={() => onOpen(duplicate.id)}>Open {duplicate.name}</LinkButton>} />
        )}
      </section>

      <section className="genie-card">
        <div>
          <h3 className="genie-card-title">Upload leads</h3>
          <p className="text-xs text-genie-text-secondary">Excel (.xlsx, .xls) or .csv with a first row of headings: Name, Phone, Location; Company, Map and Enquiry for (Battery, XL, Scooter, Bike, New vehicle, Service) are optional (Mobile, City, Place also work). Without Enquiry for, a lead is a battery lead.</p>
        </div>
        {!upload && (
          <label className="genie-btn-secondary w-fit cursor-pointer">
            Choose file
            <input
              type="file"
              accept=".xlsx,.xls,.csv"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                if (f) readFile(f);
              }}
            />
          </label>
        )}
        {uploaded && <p className="text-sm text-genie-success-fg">{uploaded}</p>}
        {upload && <UploadPreview upload={upload} saving={saving} onAdd={addUploaded} onCancel={() => setUpload(null)} />}
      </section>

      <section className="genie-card">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="genie-card-title">{isAdmin ? 'All leads' : 'My leads'} ({leads.length})</h3>
        </div>
        {leads.length > 0 && (
          <div className="flex flex-wrap items-end gap-3">
            <Field label="Search name, company, phone or place" className="basis-64 grow">
              <input className={field} value={query} type="search" onChange={(e) => setQuery(e.target.value)} />
            </Field>
            <Field label="Stage" className="basis-44">
              <select className={field} value={stage} onChange={(e) => setStage(e.target.value as '' | 'open' | Stage)}>
                <option value="open">Open</option>
                <option value="">All stages</option>
                {STAGES.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.label}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Lead type" className="basis-44">
              <select className={field} value={leadType} onChange={(e) => setLeadType(e.target.value as '' | LeadType)}>
                <option value="">All types</option>
                {LEAD_TYPES.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.label === 'Dealer' ? 'Dealers' : 'End customers'} ({typeCount(x.id)})
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Needs attention" className="basis-56">
              <select className={field} value={attention} onChange={(e) => setAttention(e.target.value as '' | Attention)}>
                <option value="">Everything</option>
                {ATTENTION.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.label} ({attentionCount(x.id)})
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Enquiry for" className="basis-48">
              <select className={field} value={enquiry} onChange={(e) => setEnquiry(e.target.value as '' | Enquiry)}>
                <option value="">Everything</option>
                {ENQUIRIES.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.label}
                  </option>
                ))}
              </select>
            </Field>
            {isAdmin && ownerIds.length > 1 && (
              <Field label="Salesperson" className="basis-48">
                <select className={field} value={owner} onChange={(e) => setOwner(e.target.value)}>
                  <option value="">Everyone</option>
                  {ownerIds.map((id) => (
                    <option key={id} value={id}>
                      {ownerName(id)}
                    </option>
                  ))}
                </select>
              </Field>
            )}
          </div>
        )}
        {enquiryCounts.length > 0 && (
          <p className="text-sm text-genie-text-secondary">{enquiryCounts.map((c) => `${c.label} ${c.count}`).join(' · ')}</p>
        )}
        {shown.length > 0 && (
          <p className="text-sm text-genie-text-secondary">
            {shown.length} {shown.length === 1 ? 'lead' : 'leads'} shown · need <span className="font-semibold text-genie-text">{kwhText(shownKwh)}</span> · weighted by chance of closing{' '}
            <span className="font-semibold text-genie-text">{kwhText(shownWeighted)}</span>
          </p>
        )}
        {isAdmin && leads.length > 0 && (
          <div className="flex flex-col gap-2 rounded-genie-md border border-genie-border p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="flex min-h-12 cursor-pointer items-center gap-3 text-sm">
                <input
                  type="checkbox"
                  className="h-5 w-5 accent-genie-primary"
                  checked={allShownPicked}
                  onChange={() => setPicked(allShownPicked ? new Set() : new Set(shown.map((l) => l.id)))}
                />
                {allShownPicked ? 'Untick all' : `Tick all ${shown.length} shown`}
              </label>
              <span className="text-sm text-genie-text-secondary">{pickedShown.length} ticked</span>
            </div>
            <AssignBox
              api={api}
              ids={pickedShown.map((l) => l.id)}
              leads={leads}
              salespeople={salespeople}
              owners={owners}
              me={me}
              onAssigned={async () => {
                setPicked(new Set());
                await onAssigned();
              }}
              onError={onError}
            />
          </div>
        )}
        {leads.length === 0 ? (
          <p className="text-sm text-genie-text-secondary">No leads yet. Add one above or upload a file.</p>
        ) : shown.length === 0 ? (
          <p className="text-sm text-genie-text-secondary">No lead matches “{query}”.</p>
        ) : (
          <ul className="flex flex-col divide-y divide-genie-border">
            {shown.map((l) => (
              <li key={l.id} className="flex items-center gap-3">
                {isAdmin && (
                  <label className="flex h-12 w-8 shrink-0 cursor-pointer items-center justify-center">
                    <input type="checkbox" aria-label={`Tick ${l.name}`} className="h-5 w-5 accent-genie-primary" checked={picked.has(l.id)} onChange={() => togglePick(l.id)} />
                  </label>
                )}
                <button type="button" className="flex min-h-12 min-w-0 flex-1 flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2 text-left hover:bg-genie-muted" onClick={() => onOpen(l.id)}>
                  <span className="min-w-0">
                    <span className="block font-medium text-genie-text">
                      {l.name}
                      {l.company ? <span className="font-normal text-genie-text-secondary"> · {l.company}</span> : null}
                    </span>
                    <span className="block text-sm text-genie-text-secondary">
                      {l.phone}
                      {` · ${l.location}`}
                      {l.source === 'expo' ? ' · from the expo' : ''}
                      {` · ${enquiryText(enquiriesOf(l))}`}
                      {isAdmin ? ` · ${ownerName(l.owner_id)}` : ''}
                    </span>
                  </span>
                  <span className="flex flex-wrap items-center gap-2 text-sm text-genie-text-secondary">
                    <StagePill stage={stageOf(l)} />
                    {gapsOf.get(l.id)?.noGoal && <span className="rounded-full bg-genie-warning-bg px-2 py-0.5 text-xs font-medium text-genie-warning-fg">no goal</span>}
                    {gapsOf.get(l.id)?.noActivity && <span className="rounded-full bg-genie-warning-bg px-2 py-0.5 text-xs font-medium text-genie-warning-fg">no next activity</span>}
                    {!enquiriesOf(l).includes('battery') ? null : (kwhOf.get(l.id) ?? 0) > 0 ? (
                      <span className="font-medium text-genie-text">
                        {kwhText(kwhOf.get(l.id) ?? 0)}
                        {l.lead_type === 'dealer' ? ' / month' : ''}
                      </span>
                    ) : (
                      'no need yet'
                    )}
                    {enquiriesOf(l).includes('battery') ? ` · ${l.pack_ids.length === 0 ? 'no models' : `${l.pack_ids.length} ${l.pack_ids.length === 1 ? 'model' : 'models'}`} ›` : ' ›'}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}

function UploadPreview({ upload, saving, onAdd, onCancel }: { upload: { file: string; plan: UploadPlan }; saving: boolean; onAdd: () => void; onCancel: () => void }) {
  const { plan, file } = upload;
  if (plan.missingColumns.length)
    return (
      <KindNotice title={`${file}: no ${plan.missingColumns.join(' or ')} column`} next="Next: put headings in the first row (Name, Phone, Location; Company and Map if you have them) and choose the file again." actions={<LinkButton onClick={onCancel}>Choose another file</LinkButton>} />
    );
  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm">
        <span className="font-medium">{file}</span>: {plan.add.length} new {plan.add.length === 1 ? 'lead' : 'leads'}
        {plan.already.length > 0 && ` · ${plan.already.length} already in your leads (not added)`}
        {plan.problems.length > 0 && ` · ${plan.problems.length} ${plan.problems.length === 1 ? 'row' : 'rows'} with a problem`}
      </p>
      {plan.add.length > 0 && (
        <ul className="max-h-48 overflow-auto rounded-genie-md border border-genie-border px-3 py-1 text-sm">
          {plan.add.map((r) => (
            <li key={r.row} className="py-1">
              {r.name}
              {r.company ? ` (${r.company})` : ''} · {r.phone} · {r.location}
              {r.latitude != null || r.map_link ? ' · map' : ''}
            </li>
          ))}
        </ul>
      )}
      {plan.problems.length > 0 && (
        <KindNotice title="Rows not added">
          <ul className="list-disc pl-5">
            {plan.problems.slice(0, 20).map((p) => (
              <li key={p.row}>
                Row {p.row}: {p.text}
              </li>
            ))}
            {plan.problems.length > 20 && <li>…and {plan.problems.length - 20} more</li>}
          </ul>
        </KindNotice>
      )}
      <div className="flex flex-wrap gap-2">
        <button type="button" className="genie-btn-secondary" disabled={saving || plan.add.length === 0} onClick={onAdd}>
          {plan.add.length === 0 ? 'Nothing to add' : `Add ${plan.add.length} ${plan.add.length === 1 ? 'lead' : 'leads'}`}
        </button>
        <button type="button" className="genie-btn-secondary" disabled={saving} onClick={onCancel}>
          Cancel
        </button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- one lead: details, models, price list

function LeadPage({
  api,
  lead,
  chances,
  isAdmin,
  meId,
  packs,
  rates,
  preparedBy,
  ownerName,
  assign,
  history,
  onSent,
  onBack,
  onChanged,
  onDeleted,
  onError,
  onMakeJobCard,
  onSetGoal,
  onReviewPlan,
}: {
  onMakeJobCard?: (customer: { name: string; phone: string }) => void;
  onSetGoal?: (leadId: string, month: string) => void;
  onReviewPlan?: (ownerId: string, month: string) => void;
  api: LeadsApi;
  lead: Lead;
  packs: Pack[];
  rates: Rate[];
  preparedBy: string;
  ownerName: string | null;
  /** Admin: assign to another salesperson. */
  assign: React.ReactNode;
  /** Price lists sent for this lead, newest first (KAN-143). */
  history: SentPriceList[];
  chances: Chances;
  isAdmin: boolean;
  meId: string;
  onSent: (row: SentPriceList) => void;
  onBack: () => void;
  onChanged: (lead: Lead) => void;
  onDeleted: () => void;
  onError: (m: string | null) => void;
}) {
  const [draft, setDraft] = useState<LeadInput>(toInput(lead));
  const [busy, setBusy] = useState(false);
  const [orderCount, setOrderCount] = useState<number | null>(null);
  const problem = leadProblem(draft);
  const saved = JSON.stringify(cleanLead(toInput(lead)));
  const changed = problem ? JSON.stringify(draft) !== JSON.stringify(toInput(lead)) : JSON.stringify(cleanLead(draft)) !== saved;

  const run = async (f: () => Promise<void>) => {
    setBusy(true);
    onError(null);
    try {
      await f();
    } catch (e) {
      onError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  const save = () => run(async () => onChanged(await api.updateLead(lead.id, cleanLead(draft))));
  // KAN-233: an order placed here or from a price list makes the lead a customer and reloads the orders
  const [ordersKey, setOrdersKey] = useState(0);
  // KAN-258: battery models, need and price lists only for leads asking for a battery (or already having them)
  const battery = enquiriesOf(lead).includes('battery');
  const markCustomer = () => onChanged({ ...lead, stage: 'customer', lost_reason: null, stage_changed_at: lead.stage === 'customer' ? lead.stage_changed_at : new Date().toISOString(), updated_at: new Date().toISOString() });
  return (
    <>
      <div>
        <LinkButton onClick={onBack}>‹ All leads</LinkButton>
      </div>

      <section className="genie-card">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h3 className="genie-card-title">
              {lead.name}
              {lead.company ? <span className="font-normal text-genie-text-secondary"> · {lead.company}</span> : null}
            </h3>
            <p className="text-xs text-genie-text-secondary">
              {ownerName ? `${ownerName}'s lead · ` : ''}added {formatDateTime(lead.created_at)}
              {lead.assigned_at ? ` · ${assign ? 'assigned' : 'assigned to you'} ${formatDateTime(lead.assigned_at)}` : ''}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <a className="genie-btn-secondary" href={`tel:${lead.phone}`}>
              Call {lead.phone}
            </a>
          </div>
        </div>
        {lead.source_note && (
          <div className="rounded-genie-md border border-genie-info-border bg-genie-info-bg px-4 py-3">
            <p className="text-sm font-semibold text-genie-info-fg">From Marketing{lead.source === 'expo' ? ' (expo)' : ''}</p>
            <p className="whitespace-pre-wrap text-sm leading-[1.4] text-genie-text">{lead.source_note}</p>
          </div>
        )}
        {enquiriesOf(lead).includes('vehicle_service') && (
          <KindNotice
            title="Vehicle service goes to the service team"
            next={onMakeJobCard ? undefined : `Next: give ${lead.name} (${lead.phone}) to the service advisor; they make the job card.`}
            actions={
              onMakeJobCard ? (
                <button type="button" className="genie-btn-secondary" onClick={() => onMakeJobCard({ name: lead.name, phone: lead.phone })}>
                  Make job card
                </button>
              ) : undefined
            }
          />
        )}
        <LeadFields draft={draft} setDraft={setDraft} idPrefix="lead" />
        <div>
          <button type="button" className="genie-btn-secondary" disabled={busy || !changed || !!problem} onClick={save}>
            Save changes
          </button>
        </div>
        {changed && problem && <KindNotice title="Not saved yet" next={problem} />}
        {assign}
        <div>
          {orderCount ? (
            <p className="text-sm text-genie-text-secondary">A lead with orders cannot be deleted.</p>
          ) : (
            <ConfirmButton link danger question={`Delete ${lead.name}, its activities, challenges, chosen batteries and price list history?`} confirmLabel="Delete lead" disabled={busy || orderCount === null} onConfirm={() => run(async () => { await api.deleteLead(lead.id); onDeleted(); })}>
            Delete lead
          </ConfirmButton>
          )}
        </div>
      </section>

      <LeadStatusCard key={`${lead.id}-${lead.updated_at}`} api={api} lead={lead} chances={chances} onChanged={onChanged} onError={onError} />
      <LeadActivitiesCard key={`act-${lead.id}-${lead.stage}`} api={api} lead={lead} ownerName={isAdmin && lead.owner_id !== meId ? ownerName : null} onError={onError} />
      <LeadChallengesCard api={api} lead={lead} isAdmin={isAdmin} me={meId} onError={onError} />
      {(battery || (lead.needs ?? []).length > 0) && <NeedsCard api={api} lead={lead} packs={packs} rates={rates} chances={chances} onChanged={onChanged} onError={onError} />}
      {battery && lead.stage !== 'lost' && (
        <LeadGoalCard api={api} lead={lead} meId={meId} ownerName={ownerName} packs={packs} rates={rates} onOpenPlan={onSetGoal} onReviewPlan={onReviewPlan} onError={onError} />
      )}
      <LeadOrdersCard
        key={`orders-${ordersKey}`}
        api={api}
        lead={lead}
        packs={packs}
        rates={rates}
        isAdmin={isAdmin}
        onOrdersChanged={setOrderCount}
        onPlaced={markCustomer}
        onError={onError}
      />
      {(battery || lead.pack_ids.length > 0) && <PriceListBuilder api={api} lead={lead} packs={packs} preparedBy={preparedBy} onChanged={onChanged} onSent={onSent} onError={onError} />}
      {(battery || history.length > 0) && <PriceListHistory
        api={api}
        lists={history}
        preparedBy={preparedBy}
        title={`Price lists sent to ${lead.name}`}
        onSent={onSent}
        onOrderPlaced={() => {
          setOrdersKey((k) => k + 1);
          markCustomer();
        }}
        onError={onError}
      />}
    </>
  );
}

// ---------------------------------------------------------------- KAN-259 / KAN-260: the goal on the lead

/**
 * The need says what the customer asks for; the goal is the salesperson's plan to close it in the month. The lead's
 * own salesperson adds or changes the goal here while the month's plan can change (draft or sent back); it is
 * the same goal as in Plan my month. The admin sees it and opens the salesperson's plan to review it.
 * KAN-270: this month or next month; each month has its own goal and its own plan.
 */
export function LeadGoalCard({
  api,
  lead,
  meId,
  ownerName,
  packs,
  rates,
  onOpenPlan,
  onReviewPlan,
  onError,
  initial,
}: {
  api: LeadsApi;
  lead: Lead;
  meId: string;
  /** The salesperson's name when the lead is not mine (admin). */
  ownerName: string | null;
  packs: Pack[];
  rates: Rate[];
  onOpenPlan?: (leadId: string, month: string) => void;
  onReviewPlan?: (ownerId: string, month: string) => void;
  onError: (m: string | null) => void;
  /** UI audit: open on next month. */
  initial?: { nextMonth?: boolean };
}) {
  const [current] = useState(() => thisMonth());
  const months = [current, addMonths(current, 1)];
  const [month, setMonth] = useState(initial?.nextMonth ? months[1] : current);
  const mine = lead.owner_id === meId;
  const [byMonth, setByMonth] = useState<Record<string, { goal: Goal | null; plan: GoalPlanRow | null }> | null>(null);
  const [draft, setDraft] = useState<GoalInput | null>(null);
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const warranties = useWarranties(api, onError);
  useEffect(() => {
    let cancelled = false;
    Promise.all(
      [current, addMonths(current, 1)].map(async (m) => {
        const [goals, plans] = await Promise.all([api.listGoals(m), api.listPlans(m)]);
        return [m, { goal: goals.find((g) => g.lead_id === lead.id && g.owner_id === lead.owner_id) ?? null, plan: plans.find((p) => p.owner_id === lead.owner_id) ?? null }] as const;
      })
    )
      .then((rows) => !cancelled && setByMonth(Object.fromEntries(rows)))
      .catch(() => !cancelled && setByMonth({}));
    return () => {
      cancelled = true;
    };
  }, [api, lead.id, lead.owner_id, current]);
  if (byMonth === null || warranties === null) return null;

  const { goal, plan } = byMonth[month] ?? { goal: null, plan: null };
  const patch = (p: Partial<{ goal: Goal; plan: GoalPlanRow }>) => setByMonth((d) => ({ ...d, [month]: { ...(d?.[month] ?? { goal: null, plan: null }), ...p } }));

  // KAN-273: a goal can be added to an approved plan; the admin approves that goal
  const editable = mine && (goal ? canChangeGoal(plan, goal) : canAddGoals(plan));
  const preview = draft ? goalPreview(draft, packs, warranties, rates) : null;
  const problem = draft && preview ? goalProblem(draft, month, preview) : null;
  const save = async () => {
    if (!draft || !preview) return;
    setTried(true);
    if (problem) return;
    setBusy(true);
    onError(null);
    try {
      if (goal) {
        const { month: _m, lead_id: _l, ...change } = cleanGoal(month, draft, preview, packs);
        patch({ goal: await api.updateGoal(goal.id, change) });
      } else {
        patch({ plan: await api.ensurePlan(month) });
        patch({ goal: await api.addGoal(cleanGoal(month, draft, preview, packs)) });
      }
      setDraft(null);
      setTried(false);
    } catch (e) {
      onError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  const status = plan?.status ?? null;
  const planText = status ? `${mine ? 'Your' : `${ownerName ?? 'The salesperson'}'s`} ${monthName(month)} plan: ${PLAN_STATUS_LABELS[status].toLowerCase()}.` : '';

  return (
    <section className="genie-card">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="genie-card-title">Goal for {monthName(month)}</h3>
          <p className="text-xs text-genie-text-secondary">
            The need above is what the customer asks for. The goal is what {mine ? 'you plan' : `${ownerName ?? 'the salesperson'} plans`} to close in the month; it counts in the month's plan once the admin approves it.
          </p>
        </div>
        {status && <PlanStatusPill status={status} />}
      </div>

      {!draft && (
        <div className="grid grid-cols-2 gap-2" role="tablist" aria-label="Month of the goal">
          {months.map((m) => (
            <button key={m} type="button" role="tab" aria-selected={m === month} className={m === month ? 'genie-choice-selected' : 'genie-choice'} onClick={() => setMonth(m)}>
              <span className="flex flex-col items-center">
                <span>{m === current ? 'This month' : 'Next month'}</span>
                <span className="text-xs font-normal">{byMonth[m]?.goal ? `Goal ${kwhText(byMonth[m].goal.goal_kwh)}` : 'No goal yet'}</span>
              </span>
            </button>
          ))}
        </div>
      )}

      {goal && !draft && (
        <div>
          {goal.added_status && <AddedPill status={goal.added_status} />}
          <GoalSummary goal={goal} />
          {goal.added_status === 'declined' && goal.added_comment && <KindNotice title="Why the admin declined it" next={goal.added_comment} />}
          {goal.note && <p className="text-sm text-genie-text-secondary">Note: {goal.note}</p>}
        </div>
      )}
      {!goal && !draft && <p className="text-sm text-genie-text-secondary">No goal for {monthName(month)} yet.</p>}

      {draft && preview && (
        <div className="flex flex-col gap-3">
          <GoalFields draft={draft} setDraft={setDraft} month={month} packs={packs} warranties={warranties} preview={preview} />
          <div className="flex flex-wrap items-center gap-3">
            <button type="button" className="genie-btn-secondary" disabled={busy} onClick={save}>
              {goal ? 'Save goal' : 'Add goal'}
            </button>
            <LinkButton onClick={() => { setDraft(null); setTried(false); }}>Cancel</LinkButton>
          </div>
          {tried && problem && <KindNotice title="Goal not saved yet" next={problem} />}
        </div>
      )}

      {mine && !draft && editable && status === 'approved' && !goal && (
        <p className="text-sm text-genie-text-secondary">Your plan is approved already: a goal you add now counts once it is approved. Your approved goals keep counting.</p>
      )}
      {mine && !draft && editable && (
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" className="genie-btn-secondary" onClick={() => setDraft(goal ? toGoalInput(goal, lead) : suggestGoal(lead, month))}>
            {goal ? 'Change goal' : `Set a goal for ${monthName(month)}`}
          </button>
          {goal && canEditGoals(plan) && onOpenPlan && <LinkButton onClick={() => onOpenPlan(lead.id, month)}>Submit in Plan my month</LinkButton>}
        </div>
      )}
      {mine && !draft && !editable && (
        <>
          <p className="text-sm text-genie-text-secondary">
            {planText} Goals are locked while it is {status === 'approved' ? 'approved' : 'waiting for approval'}; reopen the plan to {goal ? 'change' : 'add'} one.
          </p>
          {onOpenPlan && (
            <div>
              <button type="button" className="genie-btn-secondary" onClick={() => onOpenPlan(lead.id, month)}>
                Open Plan my month
              </button>
            </div>
          )}
        </>
      )}
      {!mine && (
        <>
          <p className="text-sm text-genie-text-secondary">
            {ownerName ?? 'The salesperson'} sets the goals for this lead. {planText || `${ownerName ?? 'The salesperson'} has no plan for ${monthName(month)} yet.`}
          </p>
          {onReviewPlan && (
            <div>
              <button type="button" className="genie-btn-secondary" onClick={() => onReviewPlan(lead.owner_id, month)}>
                Open {ownerName ?? 'the salesperson'}'s plan
              </button>
            </div>
          )}
        </>
      )}
    </section>
  );
}

// ---------------------------------------------------------------- admin: assign leads to a salesperson

function AssignBox({
  api,
  ids,
  leads,
  salespeople,
  owners,
  me,
  onAssigned,
  onError,
}: {
  api: LeadsApi;
  ids: string[];
  leads: Lead[];
  salespeople: Salesperson[];
  owners: Record<string, string>;
  me: { id: string; name: string };
  onAssigned: () => Promise<void>;
  onError: (m: string | null) => void;
}) {
  const [to, setTo] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const single = ids.length === 1 && leads.find((l) => l.id === ids[0]);
  const plan = to ? assignPlan(ids, to, leads) : null;
  const toName = (id: string) => (id === me.id ? 'you' : salespeople.find((p) => p.user_id === id)?.name ?? owners[id] ?? 'them');
  const choices = single ? salespeople.filter((p) => p.user_id !== single.owner_id) : salespeople;

  const assign = async () => {
    if (!plan || plan.move.length === 0) return;
    setBusy(true);
    onError(null);
    try {
      const n = await api.assignLeads(plan.move, to);
      await onAssigned();
      setDone(`${n} ${n === 1 ? 'lead' : 'leads'} assigned to ${toName(to)}.`);
      setTo('');
    } catch (e) {
      onError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  if (salespeople.length === 0)
    return <KindNotice title="No salespeople to assign to" next="Next: give the Sales role to the salespeople in User management." />;
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-end gap-3">
        <Field label={single ? 'Assign to another salesperson' : 'Assign ticked leads to'} className="basis-56 grow sm:grow-0">
          <select
            className={field}
            value={to}
            onChange={(e) => {
              setTo(e.target.value);
              setDone(null);
            }}
          >
            <option value="">Choose…</option>
            {choices.map((p) => (
              <option key={p.user_id} value={p.user_id}>
                {p.user_id === me.id ? `${p.name} (you)` : p.name}
              </option>
            ))}
          </select>
        </Field>
        <button type="button" className="genie-btn-secondary" disabled={busy || !plan || plan.move.length === 0} onClick={assign}>
          {ids.length === 0 ? 'Tick leads first' : plan && plan.move.length > 0 ? `Assign ${plan.move.length} ${plan.move.length === 1 ? 'lead' : 'leads'}` : 'Assign'}
        </button>
      </div>
      {plan && (plan.clash.length > 0 || plan.already > 0) && (
        <KindNotice title="Some leads stay where they are">
          {plan.already > 0 && <span className="block">{plan.already} already belong to {toName(to)}.</span>}
          {plan.clash.length > 0 && (
            <span className="block">
              {toName(to)} already has a lead with the phone of: {plan.clash.slice(0, 10).join(', ')}
              {plan.clash.length > 10 ? ` and ${plan.clash.length - 10} more` : ''}.
            </span>
          )}
        </KindNotice>
      )}
      {done && <p className="text-sm text-genie-success-fg">{done}</p>}
    </div>
  );
}
