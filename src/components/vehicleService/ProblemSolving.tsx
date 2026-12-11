import React, { useCallback, useEffect, useState } from 'react';
import type {
  Countermeasure,
  DeviationReason,
  JobCardIssues,
  Kaizen,
  KaizenLink,
  KaizenStatus,
  ServiceStage,
  ServiceType,
  VehicleServiceAccess,
  VehicleServiceApi,
} from '../../lib/vehicleService/index.ts';
import { deviationFigures,
  COUNTERMEASURE_STATE_LABEL,
  DEVIATION_KIND_LABEL,
  KAIZEN_STATUS_LABEL,
  PHASE_LABEL,
  attentionCount,
  countermeasureState,
  formatMinutes,
  kaizenCloseBlocker,
  kaizenRef,
  kaizenStatus,
  localDate,
} from '../../lib/vehicleService/index.ts';
import { ConfirmButton, ErrorBox, Field, LinkButton, errorText, field, formatDateTime } from './ui.tsx';

export interface ProblemSolvingProps {
  api: VehicleServiceApi;
  access: VehicleServiceAccess;
}

const STATUS_TONE: Record<KaizenStatus, string> = {
  analysing: 'border-genie-info-border bg-genie-info-bg text-genie-info-fg',
  acting: 'border-genie-warning-border bg-genie-warning-bg text-genie-warning-fg',
  checking: 'border-genie-info-border bg-genie-info-bg text-genie-info-fg',
  closed: 'border-genie-success-border bg-genie-success-bg text-genie-success-fg',
};

export const canEditKaizens = (access: VehicleServiceAccess) => access.canManageJobCards || access.canRecordCharges;

/**
 * Problem solving (KAN-97, TPS kaizen): records that dig into why deviations and andon calls
 * happen — five whys, root cause — and track countermeasures until one is shown to work.
 */
export default function ProblemSolving({ api, access }: ProblemSolvingProps) {
  const [kaizens, setKaizens] = useState<Kaizen[]>([]);
  const [serviceTypes, setServiceTypes] = useState<ServiceType[]>([]);
  const [show, setShow] = useState<'open' | 'all'>('open');
  const [selected, setSelected] = useState<string | null>(null);
  const [newTitle, setNewTitle] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const editable = canEditKaizens(access);
  const today = localDate(new Date());

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setKaizens(await api.listKaizens());
      setError(null);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setLoading(false);
    }
  }, [api]);

  useEffect(() => {
    load();
    api.listServiceTypes(true).then(setServiceTypes).catch((e) => setError(errorText(e)));
  }, [api, load]);

  if (selected) {
    return (
      <KaizenRecord
        api={api}
        id={selected}
        editable={editable}
        serviceTypes={serviceTypes}
        onBack={() => {
          setSelected(null);
          load();
        }}
      />
    );
  }

  const shown = kaizens.filter((k) => show === 'all' || !k.closed_at);
  const create = async () => {
    try {
      const id = await api.saveKaizen({ title: newTitle.trim() });
      setNewTitle('');
      setSelected(id);
    } catch (e) {
      setError(errorText(e));
    }
  };

  return (
    <div className="flex flex-col gap-6">
      <section className="genie-card">
        <h3 className="genie-card-title">Problem solving</h3>
        <p className="text-xs text-genie-text-secondary">
          Dig into why job cards go past their plan or need help: ask why up to five times, name the root cause, and try countermeasures until one is shown to work.
          Link the deviations and andon calls each record covers — from here, or from the Deviations report.
        </p>
        <div className="flex flex-wrap items-end gap-4">
          <Field label="Show" className="basis-40">
            <select className={field} value={show} onChange={(e) => setShow(e.target.value as 'open' | 'all')}>
              <option value="open">Open</option>
              <option value="all">All</option>
            </select>
          </Field>
          {editable && (
            <>
              <Field label="New record – what is the problem?" className="min-w-64 flex-1">
                <input className={field} value={newTitle} onChange={(e) => setNewTitle(e.target.value)} placeholder="e.g. Waiting for brake pads" />
              </Field>
              <button type="button" className="genie-btn-primary" disabled={!newTitle.trim()} onClick={create}>
                Start
              </button>
            </>
          )}
        </div>
        <ErrorBox message={error} />
      </section>

      <section className="genie-card">
        {shown.length === 0 ? (
          <p className="text-sm text-genie-text-secondary">{loading ? 'Loading…' : show === 'open' ? 'No open records.' : 'No records yet.'}</p>
        ) : (
          <div className="w-full overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="text-genie-text-secondary">
                  {['No.', 'Problem', 'Status', 'Root cause', 'Countermeasures', 'Linked', 'Updated'].map((h) => (
                    <th key={h} className="py-1 pr-4 font-medium">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {shown.map((k) => {
                  const status = kaizenStatus(k);
                  const attention = attentionCount(k, today);
                  return (
                    <tr key={k.id} onClick={() => setSelected(k.id)} className="cursor-pointer border-t border-genie-border align-top hover:bg-genie-muted">
                      <td className="whitespace-nowrap py-2 pr-4 font-mono">{kaizenRef(k)}</td>
                      <td className="py-2 pr-4">
                        {k.title}
                        {k.service_type_id && <span className="block text-xs text-genie-text-secondary">{serviceTypes.find((t) => t.id === k.service_type_id)?.name}</span>}
                      </td>
                      <td className="py-2 pr-4">
                        <span className={`genie-pill ${STATUS_TONE[status]}`}>{KAIZEN_STATUS_LABEL[status]}</span>
                      </td>
                      <td className="py-2 pr-4">{k.root_cause || <span className="text-genie-text-secondary">—</span>}</td>
                      <td className="whitespace-nowrap py-2 pr-4">
                        {k.countermeasures.length}
                        {attention.overdue > 0 && <span className="block text-xs font-semibold text-genie-danger-fg">{attention.overdue} overdue</span>}
                        {attention.checkDue > 0 && <span className="block text-xs text-genie-warning-fg">{attention.checkDue} to check</span>}
                      </td>
                      <td className="py-2 pr-4 tabular-nums">{k.linkCount}</td>
                      <td className="whitespace-nowrap py-2 pr-4">{formatDateTime(k.updated_at)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

function KaizenRecord({ api, id, editable, serviceTypes, onBack }: { api: VehicleServiceApi; id: string; editable: boolean; serviceTypes: ServiceType[]; onBack: () => void }) {
  const [kaizen, setKaizen] = useState<Kaizen | null>(null);
  const [links, setLinks] = useState<KaizenLink[]>([]);
  const [draft, setDraft] = useState({ title: '', problem_statement: '', service_type_id: '', whys: ['', '', '', '', ''], root_cause: '' });
  const [dirty, setDirty] = useState(false);
  const [reasons, setReasons] = useState<DeviationReason[]>([]);
  const [stages, setStages] = useState<ServiceStage[]>([]);
  const [closeNote, setCloseNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const today = localDate(new Date());

  const reload = useCallback(async () => {
    try {
      const { kaizen: k, links: l } = await api.getKaizen(id);
      setKaizen(k);
      setLinks(l);
      setDraft({
        title: k.title,
        problem_statement: k.problem_statement ?? '',
        service_type_id: k.service_type_id ?? '',
        whys: [...k.whys, '', '', '', '', ''].slice(0, 5),
        root_cause: k.root_cause ?? '',
      });
      setDirty(false);
    } catch (e) {
      setError(errorText(e));
    }
  }, [api, id]);

  useEffect(() => {
    reload();
    Promise.all([api.listDeviationReasons(true), api.listStages(true)])
      .then(([r, s]) => {
        setReasons(r);
        setStages(s);
      })
      .catch((e) => setError(errorText(e)));
  }, [api, reload]);

  const run = async (action: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await action();
      await reload();
      return true;
    } catch (e) {
      setError(errorText(e));
      return false;
    } finally {
      setBusy(false);
    }
  };

  if (!kaizen) {
    return (
      <section className="genie-card">
        <button type="button" className="genie-btn-secondary self-start" onClick={onBack}>
          ← Problem solving
        </button>
        {error ? <ErrorBox message={error} /> : <p className="text-sm text-genie-text-secondary">Loading…</p>}
      </section>
    );
  }

  const status = kaizenStatus(kaizen);
  const open = !kaizen.closed_at;
  const canChange = editable && open;
  const set = (changes: Partial<typeof draft>) => {
    setDraft((d) => ({ ...d, ...changes }));
    setDirty(true);
  };
  const save = () =>
    run(() =>
      api.saveKaizen({
        id,
        title: draft.title.trim(),
        problem_statement: draft.problem_statement.trim() || null,
        service_type_id: draft.service_type_id || null,
        whys: draft.whys,
        root_cause: draft.root_cause.trim() || null,
      }),
    );
  // Closing rules apply to what is saved.
  const closeWhy = dirty ? 'Save your changes first' : kaizenCloseBlocker(kaizen);
  const reasonName = (rid: string | null) => reasons.find((r) => r.id === rid)?.name ?? null;
  const stageName = (sid: string | null) => stages.find((s) => s.id === sid)?.name ?? 'Stage';

  return (
    <div className="flex flex-col gap-6">
      <section className="genie-card">
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" className="genie-btn-secondary" onClick={onBack}>
            ← Problem solving
          </button>
          <h3 className="genie-card-title">
            {kaizenRef(kaizen)} · {kaizen.title}
          </h3>
          <span className={`genie-pill ${STATUS_TONE[status]}`}>{KAIZEN_STATUS_LABEL[status]}</span>
          {editable && !open && (
            <span className="ml-auto">
              <ConfirmButton disabled={busy} question="Reopen this record?" confirmLabel="Reopen" onConfirm={() => run(() => api.setKaizenClosed(id, false))}>
                Reopen
              </ConfirmButton>
            </span>
          )}
        </div>
        {!open && (
          <p className="text-sm text-genie-success-fg">
            Closed {formatDateTime(kaizen.closed_at)}
            {kaizen.close_note && ` – ${kaizen.close_note}`}
          </p>
        )}
        <ErrorBox message={error} />
      </section>

      <section className="genie-card">
        <h4 className="font-semibold text-genie-text">1. Problem and root cause</h4>
        <div className="flex flex-wrap gap-4">
          <Field label="Problem" className="min-w-64 flex-1">
            <input className={field} value={draft.title} disabled={!canChange} onChange={(e) => set({ title: e.target.value })} />
          </Field>
          <Field label="Service type (optional)" className="basis-48">
            <select className={field} value={draft.service_type_id} disabled={!canChange} onChange={(e) => set({ service_type_id: e.target.value })}>
              <option value="">Any</option>
              {serviceTypes.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </Field>
        </div>
        <Field label="What happened, where, how often (facts)" className="w-full">
          <textarea className={field} rows={2} value={draft.problem_statement} disabled={!canChange} onChange={(e) => set({ problem_statement: e.target.value })} />
        </Field>
        <div className="flex flex-col gap-2">
          {draft.whys.map((w, i) =>
            !canChange && !w ? null : (
              <Field key={i} label={`Why ${i + 1}?`} className="w-full">
                <input
                  className={field}
                  value={w}
                  disabled={!canChange || (i > 0 && !draft.whys[i - 1].trim() && !w)}
                  placeholder={i === 0 ? 'Why did the problem happen?' : 'Why did that happen?'}
                  onChange={(e) => set({ whys: draft.whys.map((x, j) => (j === i ? e.target.value : x)) })}
                />
              </Field>
            ),
          )}
        </div>
        <Field label="Root cause" className="w-full">
          <input className={field} value={draft.root_cause} disabled={!canChange} onChange={(e) => set({ root_cause: e.target.value })} placeholder="The cause that, if removed, stops the problem coming back" />
        </Field>
        {canChange && (
          <button type="button" className="genie-btn-primary self-start" disabled={busy || !dirty || !draft.title.trim()} onClick={save}>
            Save
          </button>
        )}
      </section>

      <Countermeasures kaizenId={id} items={kaizen.countermeasures} canChange={canChange} busy={busy} run={run} api={api} today={today} />

      <Links links={links} kaizenId={id} editable={editable} busy={busy} run={run} api={api} reasonName={reasonName} stageName={stageName} />

      {editable && open && (
        <section className="genie-card">
          <h4 className="font-semibold text-genie-text">4. Close</h4>
          <p className="text-xs text-genie-text-secondary">Close once a countermeasure has been shown to work. {closeWhy && <span className="text-genie-warning-fg">To close: {closeWhy}.</span>}</p>
          <div className="flex flex-wrap items-end gap-3">
            <Field label="Result (optional)" className="min-w-64 flex-1">
              <input className={field} value={closeNote} onChange={(e) => setCloseNote(e.target.value)} placeholder="e.g. No stock-outs for 4 weeks" />
            </Field>
            <button
              type="button"
              className="genie-btn-primary"
              disabled={busy || closeWhy !== null}
              onClick={() => run(() => api.setKaizenClosed(id, true, closeNote.trim() || null))}
            >
              Close record
            </button>
          </div>
        </section>
      )}
    </div>
  );
}

const STATE_TONE: Record<ReturnType<typeof countermeasureState>, string> = {
  open: 'text-genie-text-secondary',
  overdue: 'font-semibold text-genie-danger-fg',
  done: 'text-genie-info-fg',
  check_due: 'text-genie-warning-fg',
  effective: 'text-genie-success-fg',
  not_effective: 'text-genie-danger-fg',
};

function Countermeasures({
  kaizenId,
  items,
  canChange,
  busy,
  run,
  api,
  today,
}: {
  kaizenId: string;
  items: Countermeasure[];
  canChange: boolean;
  busy: boolean;
  run: (action: () => Promise<unknown>) => Promise<boolean>;
  api: VehicleServiceApi;
  today: string;
}) {
  const [add, setAdd] = useState({ action: '', owner: '', due_date: '' });
  const [editing, setEditing] = useState<{ id: string; mode: 'done' | 'check'; note: string; checkOn: string; effective: boolean } | null>(null);

  return (
    <section className="genie-card">
      <h4 className="font-semibold text-genie-text">2. Countermeasures</h4>
      {items.length === 0 && <p className="text-sm text-genie-text-secondary">None yet.</p>}
      {items.length > 0 && (
        <div className="w-full overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="text-genie-text-secondary">
                {['Action', 'Owner', 'Due', 'State', ''].map((h) => (
                  <th key={h} className="py-1 pr-4 font-medium">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {items.map((c) => {
                const state = countermeasureState(c, today);
                return (
                  <React.Fragment key={c.id}>
                    <tr className="border-t border-genie-border align-top">
                      <td className="py-2 pr-4">
                        {c.action}
                        {c.done_note && <span className="block text-xs text-genie-text-secondary">Done: {c.done_note}</span>}
                        {c.check_note && <span className="block text-xs text-genie-text-secondary">Check: {c.check_note}</span>}
                      </td>
                      <td className="py-2 pr-4">{c.owner}</td>
                      <td className="whitespace-nowrap py-2 pr-4">{c.due_date}</td>
                      <td className={`whitespace-nowrap py-2 pr-4 ${STATE_TONE[state]}`}>
                        {COUNTERMEASURE_STATE_LABEL[state]}
                        {state === 'done' && c.check_on && <span className="block text-xs">check on {c.check_on}</span>}
                      </td>
                      <td className="whitespace-nowrap py-2">
                        {canChange && (
                          <div className="flex gap-3">
                            {!c.done_at && <LinkButton onClick={() => setEditing({ id: c.id, mode: 'done', note: '', checkOn: '', effective: true })}>Mark done</LinkButton>}
                            {c.done_at && !c.checked_at && (
                              <LinkButton onClick={() => setEditing({ id: c.id, mode: 'check', note: '', checkOn: '', effective: true })}>Record check</LinkButton>
                            )}
                            {c.done_at && (
                              <LinkButton onClick={() => run(() => api.saveCountermeasure({ id: c.id, kaizen_id: kaizenId, done_at: null, done_note: null, check_on: null, check_note: null }))}>
                                Undo
                              </LinkButton>
                            )}
                            {!c.done_at && (
                              <ConfirmButton link danger question="Delete this countermeasure?" confirmLabel="Delete" onConfirm={() => run(() => api.deleteCountermeasure(c.id))}>
                                Delete
                              </ConfirmButton>
                            )}
                          </div>
                        )}
                      </td>
                    </tr>
                    {editing?.id === c.id && (
                      <tr>
                        <td colSpan={5} className="pb-3">
                          <div className="flex flex-wrap items-end gap-3 rounded-genie-md bg-genie-muted px-3 py-2">
                            {editing.mode === 'done' ? (
                              <>
                                <Field label="What was done" className="min-w-64 flex-1">
                                  <input className={field} value={editing.note} onChange={(e) => setEditing({ ...editing, note: e.target.value })} />
                                </Field>
                                <Field label="Check whether it worked on" className="basis-44">
                                  <input className={field} type="date" value={editing.checkOn} onChange={(e) => setEditing({ ...editing, checkOn: e.target.value })} />
                                </Field>
                              </>
                            ) : (
                              <>
                                <Field label="Did it work?" className="basis-40">
                                  <select className={field} value={editing.effective ? 'yes' : 'no'} onChange={(e) => setEditing({ ...editing, effective: e.target.value === 'yes' })}>
                                    <option value="yes">Effective</option>
                                    <option value="no">Not effective</option>
                                  </select>
                                </Field>
                                <Field label="Evidence" className="min-w-64 flex-1">
                                  <input className={field} value={editing.note} onChange={(e) => setEditing({ ...editing, note: e.target.value })} placeholder="e.g. no repeat in 4 weeks" />
                                </Field>
                              </>
                            )}
                            <button
                              type="button"
                              className="genie-btn-primary"
                              disabled={busy || (editing.mode === 'check' && !editing.note.trim())}
                              onClick={async () => {
                                const now = new Date().toISOString();
                                const ok = await run(() =>
                                  api.saveCountermeasure(
                                    editing.mode === 'done'
                                      ? { id: c.id, kaizen_id: kaizenId, done_at: now, done_note: editing.note.trim() || null, check_on: editing.checkOn || null }
                                      : { id: c.id, kaizen_id: kaizenId, checked_at: now, effective: editing.effective, check_note: editing.note.trim() },
                                  ),
                                );
                                if (ok) setEditing(null);
                              }}
                            >
                              Save
                            </button>
                            <button type="button" className="genie-btn-secondary" onClick={() => setEditing(null)}>
                              Cancel
                            </button>
                          </div>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {canChange && (
        <div className="flex flex-wrap items-end gap-3">
          <Field label="Countermeasure" className="min-w-64 flex-1">
            <input className={field} value={add.action} onChange={(e) => setAdd({ ...add, action: e.target.value })} placeholder="What will remove the root cause?" />
          </Field>
          <Field label="Owner" className="basis-44">
            <input className={field} value={add.owner} onChange={(e) => setAdd({ ...add, owner: e.target.value })} />
          </Field>
          <Field label="Due" className="basis-40">
            <input className={field} type="date" value={add.due_date} onChange={(e) => setAdd({ ...add, due_date: e.target.value })} />
          </Field>
          <button
            type="button"
            className="genie-btn-primary"
            disabled={busy || !add.action.trim() || !add.owner.trim() || !add.due_date}
            onClick={async () => {
              if (await run(() => api.saveCountermeasure({ kaizen_id: kaizenId, action: add.action.trim(), owner: add.owner.trim(), due_date: add.due_date })))
                setAdd({ action: '', owner: '', due_date: '' });
            }}
          >
            Add
          </button>
        </div>
      )}
    </section>
  );
}

function Links({
  links,
  kaizenId,
  editable,
  busy,
  run,
  api,
  reasonName,
  stageName,
}: {
  links: KaizenLink[];
  kaizenId: string;
  editable: boolean;
  busy: boolean;
  run: (action: () => Promise<unknown>) => Promise<boolean>;
  api: VehicleServiceApi;
  reasonName: (id: string | null) => string | null;
  stageName: (id: string | null) => string;
}) {
  const [jobCardNo, setJobCardNo] = useState('');
  const [found, setFound] = useState<JobCardIssues | null | undefined>(undefined);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const linked = new Set(links.flatMap((l) => [l.deviation?.id, l.andonCall?.id]).filter(Boolean) as string[]);

  const what = (d: NonNullable<KaizenLink['deviation']>) =>
    `${DEVIATION_KIND_LABEL[d.kind]}${d.kind === 'stage' ? `: ${stageName(d.stage_id)}` : d.kind === 'phase' && d.phase ? `: ${PHASE_LABEL[d.phase]}` : ''} +${deviationFigures(d, formatMinutes).over}`;

  const search = async () => {
    setPicked(new Set());
    try {
      setFound(await api.findJobCardIssues(jobCardNo));
    } catch {
      setFound(null);
    }
  };
  const toggle = (itemId: string) =>
    setPicked((p) => {
      const n = new Set(p);
      if (n.has(itemId)) n.delete(itemId);
      else n.add(itemId);
      return n;
    });

  return (
    <section className="genie-card">
      <h4 className="font-semibold text-genie-text">3. Linked deviations and andon calls ({links.length})</h4>
      {links.length === 0 ? (
        <p className="text-sm text-genie-text-secondary">Nothing linked yet. Link the occurrences this problem covers, so its size is visible.</p>
      ) : (
        <ul className="flex flex-col gap-1 text-sm">
          {links.map((l) => (
            <li key={l.id} className="flex flex-wrap items-baseline gap-2 border-t border-genie-border py-1">
              {l.deviation && (
                <>
                  <span className="font-mono">{l.deviation.job_card_no}</span>
                  <span>{what(l.deviation)}</span>
                  <span className="text-xs text-genie-text-secondary">
                    {formatDateTime(l.deviation.detected_at)} · {reasonName(l.deviation.reason_id) ?? 'no reason yet'}
                  </span>
                </>
              )}
              {l.andonCall && (
                <>
                  <span className="font-mono">{l.andonCall.job_card_no}</span>
                  <span>🔔 Andon: {reasonName(l.andonCall.reason_id)}</span>
                  <span className="text-xs text-genie-text-secondary">
                    {formatDateTime(l.andonCall.raised_at)}
                    {l.andonCall.note && ` · ${l.andonCall.note}`}
                  </span>
                </>
              )}
              {l.problem && (
                <>
                  <span className="font-mono">{l.problem.job_card_no}</span>
                  <span>↩ Comeback problem: {l.problem.description}</span>
                </>
              )}
              {editable && (
                <span className="ml-auto">
                  <LinkButton disabled={busy} onClick={() => run(() => api.unlinkFromKaizen(l.id))}>
                    Unlink
                  </LinkButton>
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
      {editable && (
        <div className="flex flex-col gap-2 rounded-genie-md bg-genie-muted px-3 py-2">
          <div className="flex flex-wrap items-end gap-3">
            <Field label="Link from job card no." className="basis-56">
              <input className={field} value={jobCardNo} onChange={(e) => setJobCardNo(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && jobCardNo.trim() && search()} />
            </Field>
            <button type="button" className="genie-btn-secondary" disabled={!jobCardNo.trim()} onClick={search}>
              Find
            </button>
          </div>
          {found === null && <p className="text-sm text-genie-text-secondary">No job card with that number.</p>}
          {found && found.deviations.length + found.andonCalls.length === 0 && <p className="text-sm text-genie-text-secondary">{found.card.job_card_no} has no deviations or andon calls.</p>}
          {found && found.deviations.length + found.andonCalls.length > 0 && (
            <>
              <ul className="flex flex-col gap-1 text-sm">
                {found.deviations.map((d) => (
                  <li key={d.id}>
                    <label className="flex items-center gap-2">
                      <input type="checkbox" disabled={linked.has(d.id)} checked={linked.has(d.id) || picked.has(d.id)} onChange={() => toggle(d.id)} />
                      {what({ ...d, job_card_no: null, customer_name: null })}
                      <span className="text-xs text-genie-text-secondary">{reasonName(d.reason_id) ?? 'no reason yet'}</span>
                    </label>
                  </li>
                ))}
                {found.andonCalls.map((a) => (
                  <li key={a.id}>
                    <label className="flex items-center gap-2">
                      <input type="checkbox" disabled={linked.has(a.id)} checked={linked.has(a.id) || picked.has(a.id)} onChange={() => toggle(a.id)} />
                      🔔 Andon: {reasonName(a.reason_id)}
                      <span className="text-xs text-genie-text-secondary">{formatDateTime(a.raised_at)}</span>
                    </label>
                  </li>
                ))}
              </ul>
              <button
                type="button"
                className="genie-btn-primary self-start"
                disabled={busy || picked.size === 0}
                onClick={async () => {
                  const ok = await run(() =>
                    api.linkToKaizen(kaizenId, {
                      deviationIds: found.deviations.filter((d) => picked.has(d.id)).map((d) => d.id),
                      andonCallIds: found.andonCalls.filter((a) => picked.has(a.id)).map((a) => a.id),
                    }),
                  );
                  if (ok) {
                    setPicked(new Set());
                    setFound(undefined);
                    setJobCardNo('');
                  }
                }}
              >
                Link {picked.size || ''} selected
              </button>
            </>
          )}
        </div>
      )}
    </section>
  );
}
