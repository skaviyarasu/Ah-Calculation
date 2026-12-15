import React, { useEffect, useMemo, useState } from 'react';
import type { Chemistry, Pack, Rate } from '../../lib/priceCalculator/index.ts';
import { CHEMISTRIES, gstOn, inr, packLabel, packPrice, packWh, rateMap, sortPacks, whText } from '../../lib/priceCalculator/index.ts';
import type { Lead, LeadInput, LeadRow, UploadPlan } from '../../lib/salesLeads/index.ts';
import { assignPlan, cleanLead, leadProblem, mapText, mapUrl, matchesLead, parseMap, planUpload, priceList, priceListFileName } from '../../lib/salesLeads/index.ts';
import { ConfirmButton, ErrorBox, Field, KindNotice, LinkButton, errorText, field, formatDateTime } from '../vehicleService/ui.tsx';


export interface LeadsApi {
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
}

type Salesperson = { user_id: string; name: string };

const EMPTY: LeadInput = { name: '', phone: '', location: '', company: '', map: '' };

/** The lead's own details as the form holds them. */
const toInput = (l: Lead): LeadInput => ({ name: l.name, phone: l.phone, location: l.location ?? '', company: l.company ?? '', map: mapText(l) });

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
      <div className="flex flex-wrap items-end gap-3">
        <Field label="Name" className="basis-56 grow">
          <input id={`${idPrefix}-name`} className={field} value={draft.name} maxLength={120} autoComplete="off" onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
        </Field>
        <Field label="Company (optional)" className="basis-56 grow">
          <input className={field} value={draft.company ?? ''} maxLength={120} autoComplete="off" onChange={(e) => setDraft({ ...draft, company: e.target.value })} />
        </Field>
        <Field label="Phone" className="basis-44 grow">
          <input className={field} value={draft.phone} type="tel" inputMode="tel" autoComplete="off" onChange={(e) => setDraft({ ...draft, phone: e.target.value })} />
        </Field>
        <Field label="Location" className="basis-44 grow">
          <input className={field} value={draft.location} maxLength={200} autoComplete="off" placeholder="Town or area" onChange={(e) => setDraft({ ...draft, location: e.target.value })} />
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
export default function Leads({ api, me, isAdmin, initial }: { api: LeadsApi; me: { id: string; name: string }; isAdmin: boolean; /** UI audit: open this lead. */ initial?: { openLeadId?: string } }) {
  const [packs, setPacks] = useState<Pack[]>([]);
  const [rates, setRates] = useState<Rate[]>([]);
  const [leads, setLeads] = useState<Lead[]>([]);
  const [owners, setOwners] = useState<Record<string, string>>({});
  const [salespeople, setSalespeople] = useState<Salesperson[]>([]);
  const [openId, setOpenId] = useState<string | null>(initial?.openLeadId ?? null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [p, r, l, o, sp] = await Promise.all([
          api.listPacks(),
          api.listRates(),
          api.listLeads(),
          isAdmin ? api.listOwnerNames() : Promise.resolve({}),
          isAdmin ? api.listSalespeople() : Promise.resolve([] as Salesperson[]),
        ]);
        if (cancelled) return;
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
          assign={isAdmin ? <AssignBox api={api} ids={[open.id]} leads={leads} salespeople={salespeople} owners={owners} me={me} onAssigned={reload} onError={setError} /> : null}
          onBack={() => setOpenId(null)}
          onChanged={replace}
          onDeleted={() => {
            setLeads((old) => old.filter((l) => l.id !== open.id));
            setOpenId(null);
          }}
          onError={setError}
        />
      ) : (
        <LeadList
          api={api}
          leads={leads}
          me={me}
          isAdmin={isAdmin}
          owners={owners}
          salespeople={salespeople}
          onAssigned={reload}
          onOpen={(id) => {
            setError(null);
            setOpenId(id);
          }}
          onAdded={(lead) => setLeads((old) => [lead, ...old])}
          onUploaded={reload}
          onError={setError}
        />
      )}
    </div>
  );
}

// ---------------------------------------------------------------- list, add, upload

function LeadList({
  api,
  leads,
  me,
  isAdmin,
  owners,
  salespeople,
  onAssigned,
  onOpen,
  onAdded,
  onUploaded,
  onError,
}: {
  api: LeadsApi;
  leads: Lead[];
  me: { id: string; name: string };
  isAdmin: boolean;
  owners: Record<string, string>;
  salespeople: Salesperson[];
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
  const [upload, setUpload] = useState<{ file: string; plan: UploadPlan } | null>(null);
  const [uploaded, setUploaded] = useState<string | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());

  const mine = useMemo(() => leads.filter((l) => l.owner_id === me.id), [leads, me.id]);
  const problem = leadProblem(draft);
  const duplicate = !problem && mine.find((l) => l.phone === cleanLead(draft).phone);
  const shown = leads.filter((l) => (!owner || l.owner_id === owner) && matchesLead(l, query));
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
          <p className="text-xs text-genie-text-secondary">Excel (.xlsx, .xls) or .csv with a first row of headings: Name, Phone, Location; Company and Map are optional (Mobile, City, Place also work).</p>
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
                      {isAdmin ? ` · ${ownerName(l.owner_id)}` : ''}
                    </span>
                  </span>
                  <span className="text-sm text-genie-text-secondary">
                    {l.pack_ids.length === 0 ? 'no models yet' : `${l.pack_ids.length} ${l.pack_ids.length === 1 ? 'model' : 'models'}`} ›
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
  packs,
  rates,
  preparedBy,
  ownerName,
  assign,
  onBack,
  onChanged,
  onDeleted,
  onError,
}: {
  api: LeadsApi;
  lead: Lead;
  packs: Pack[];
  rates: Rate[];
  preparedBy: string;
  ownerName: string | null;
  /** Admin: assign to another salesperson. */
  assign: React.ReactNode;
  onBack: () => void;
  onChanged: (lead: Lead) => void;
  onDeleted: () => void;
  onError: (m: string | null) => void;
}) {
  const [draft, setDraft] = useState<LeadInput>(toInput(lead));
  const [chemistry, setChemistry] = useState<Chemistry>('LFP');
  const [busy, setBusy] = useState(false);
  const [made, setMade] = useState<string | null>(null);
  const byChemistry = useMemo(() => rateMap(rates), [rates]);
  const list = useMemo(() => priceList(lead.pack_ids, packs, byChemistry), [lead.pack_ids, packs, byChemistry]);
  const offered = sortPacks(packs.filter((p) => p.active && p.chemistry === chemistry));
  const chosen = new Set(lead.pack_ids);
  const problem = leadProblem(draft);
  const saved = JSON.stringify(cleanLead(toInput(lead)));
  const changed = problem ? JSON.stringify(draft) !== JSON.stringify(toInput(lead)) : JSON.stringify(cleanLead(draft)) !== saved;
  const canShareFiles = typeof navigator !== 'undefined' && typeof navigator.canShare === 'function' && navigator.canShare({ files: [new File([''], 'x.pdf', { type: 'application/pdf' })] });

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
  const toggle = (packId: string) =>
    run(async () => {
      if (chosen.has(packId)) await api.removeLeadPack(lead.id, packId);
      else await api.addLeadPack(lead.id, packId);
      onChanged({ ...lead, pack_ids: chosen.has(packId) ? lead.pack_ids.filter((id) => id !== packId) : [...lead.pack_ids, packId] });
      setMade(null);
    });

  const makePdf = async () => {
    const { priceListPdf } = await import('../../lib/salesLeads/pdf.ts');
    const date = new Date();
    const blob = await priceListPdf({ lead, preparedBy, date, lines: list.lines });
    return new File([blob], priceListFileName(lead.name, date), { type: 'application/pdf' });
  };
  const download = () =>
    run(async () => {
      const file = await makePdf();
      const url = URL.createObjectURL(file);
      const a = document.createElement('a');
      a.href = url;
      a.download = file.name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
      setMade(`${file.name} downloaded.`);
    });
  const share = () =>
    run(async () => {
      const file = await makePdf();
      try {
        await navigator.share({ files: [file], title: file.name.replace(/\.pdf$/, '') });
        setMade(`${file.name} shared.`);
      } catch (e) {
        if ((e as { name?: string })?.name !== 'AbortError') throw e;
      }
    });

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
        <LeadFields draft={draft} setDraft={setDraft} idPrefix="lead" />
        <div>
          <button type="button" className="genie-btn-secondary" disabled={busy || !changed || !!problem} onClick={save}>
            Save changes
          </button>
        </div>
        {changed && problem && <KindNotice title="Not saved yet" next={problem} />}
        {assign}
        <div>
          <ConfirmButton link danger question={`Delete ${lead.name} and the chosen models?`} confirmLabel="Delete lead" disabled={busy} onConfirm={() => run(async () => { await api.deleteLead(lead.id); onDeleted(); })}>
            Delete lead
          </ConfirmButton>
        </div>
      </section>

      <section className="genie-card">
        <div>
          <h3 className="genie-card-title">Battery models</h3>
          <p className="text-xs text-genie-text-secondary">Tick the models {lead.name} wants. Price of one pack, from the admin's price per Wh.</p>
        </div>
        <div role="radiogroup" aria-label="Chemistry" className="grid max-w-md grid-cols-2 gap-2">
          {CHEMISTRIES.map((c) => {
            const on = c === chemistry;
            const n = lead.pack_ids.filter((id) => packs.find((p) => p.id === id)?.chemistry === c).length;
            return (
              <button key={c} type="button" role="radio" aria-checked={on} className={`${on ? 'genie-choice-selected' : 'genie-choice'} w-full min-w-0`} onClick={() => setChemistry(c)}>
                {on && <span aria-hidden="true">✓</span>}
                {c}
                {n > 0 ? ` (${n})` : ''}
              </button>
            );
          })}
        </div>
        {!byChemistry.get(chemistry) && <KindNotice title={`No ${chemistry} price yet`} next={`Next: ask the admin to set the ${chemistry} price per Wh.`} />}
        {offered.length === 0 ? (
          <KindNotice title={`No ${chemistry} packs listed`} next="Next: ask the admin to add the packs in Price per Wh." />
        ) : (
          <ul className="grid gap-x-4 sm:grid-cols-2 lg:grid-cols-3">
            {offered.map((p) => {
              const rate = byChemistry.get(p.chemistry);
              const price = rate ? packPrice(p, rate.rate_per_wh) : null;
              return (
                <li key={p.id}>
                  <label className="flex min-h-12 cursor-pointer items-center gap-3 py-1">
                    <input type="checkbox" className="h-5 w-5 shrink-0 accent-genie-primary" checked={chosen.has(p.id)} disabled={busy} onChange={() => toggle(p.id)} />
                    <span className="min-w-0">
                      <span className="block text-sm font-medium">{packLabel(p)}</span>
                      <span className="block text-xs text-genie-text-secondary">
                        {whText(packWh(p))} Wh{price !== null && rate ? ` · ${inr(Math.round((price + gstOn(price, Number(rate.gst_pct))) * 100) / 100)} with GST` : ''}
                      </span>
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section className="genie-card">
        <div>
          <h3 className="genie-card-title">Price list for {lead.name}</h3>
          <p className="text-xs text-genie-text-secondary">PDF with the lead's name, company, phone and location; prepared by {preparedBy || 'you'}.</p>
        </div>
        {list.left.length > 0 && (
          <KindNotice title="Not in the price list">
            {list.left.map((x) => `${packLabel(x.pack)}: ${x.why}`).join(' · ')}
          </KindNotice>
        )}
        {list.lines.length === 0 ? (
          <p className="text-sm text-genie-text-secondary">Tick at least one battery model above.</p>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-genie-border text-left text-genie-text-secondary">
                    <th className="py-2 pr-3 font-medium">Battery</th>
                    <th className="hidden py-2 pr-3 text-right font-medium sm:table-cell">Before GST</th>
                    <th className="hidden py-2 pr-3 text-right font-medium sm:table-cell">GST</th>
                    <th className="py-2 text-right font-medium">With GST</th>
                  </tr>
                </thead>
                <tbody>
                  {list.lines.map((l) => (
                    <tr key={l.pack.id} className="border-b border-genie-border last:border-0">
                      <td className="py-2 pr-3">
                        {packLabel(l.pack)}
                        <span className="block text-xs text-genie-text-secondary sm:hidden">
                          {inr(l.price)} + GST {l.gstPct}% {inr(l.gst)}
                        </span>
                      </td>
                      <td className="hidden py-2 pr-3 text-right sm:table-cell">{inr(l.price)}</td>
                      <td className="hidden py-2 pr-3 text-right sm:table-cell">
                        {inr(l.gst)} <span className="text-xs text-genie-text-secondary">({l.gstPct}%)</span>
                      </td>
                      <td className="py-2 text-right font-medium">{inr(l.withGst)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex flex-wrap gap-2">
              {canShareFiles && (
                <button type="button" className="genie-btn-primary" disabled={busy} onClick={share}>
                  Share price list
                </button>
              )}
              <button type="button" className={canShareFiles ? 'genie-btn-secondary' : 'genie-btn-primary'} disabled={busy} onClick={download}>
                Download PDF
              </button>
            </div>
            {made && <p className="text-sm text-genie-success-fg">{made}</p>}
          </>
        )}
      </section>
    </>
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
