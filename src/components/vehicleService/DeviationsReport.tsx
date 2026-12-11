import React, { useCallback, useEffect, useState } from 'react';
import type { AndonCallRow, Kaizen, VehicleServiceAccess, DeviationFilters, DeviationKind, DeviationReason, DeviationRow, ServiceType, VehicleServiceApi } from '../../lib/vehicleService/index.ts';
import { DEVIATION_KIND_LABEL, PHASE_LABEL, deviationFigures, andonStats, countByReason, formatMinutes, kaizenRef } from '../../lib/vehicleService/index.ts';
import { ErrorBox, Field, field, formatDateTime } from './ui.tsx';

export interface DeviationsReportProps {
  api: VehicleServiceApi;
  /** Service advisor / Accounts may link deviations to problem-solving records (KAN-97). */
  access?: VehicleServiceAccess;
}

const isoDate = (d: Date) => d.toISOString().slice(0, 10);

/** Times job cards went past their plan (KAN-95): filter by date, service type, kind and reason; counts per reason. */
export default function DeviationsReport({ api, access }: DeviationsReportProps) {
  const [filters, setFilters] = useState<DeviationFilters>(() => ({ from: isoDate(new Date(Date.now() - 30 * 86400000)), to: isoDate(new Date()), kind: '' }));
  const [rows, setRows] = useState<DeviationRow[]>([]);
  const [calls, setCalls] = useState<AndonCallRow[]>([]);
  const [kaizens, setKaizens] = useState<Kaizen[]>([]);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [target, setTarget] = useState('');
  const [newTitle, setNewTitle] = useState('');
  const [linkMessage, setLinkMessage] = useState<string | null>(null);
  const canLink = !!access && (access.canManageJobCards || access.canRecordCharges);
  const [serviceTypes, setServiceTypes] = useState<ServiceType[]>([]);
  const [reasons, setReasons] = useState<DeviationReason[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    Promise.all([api.listServiceTypes(true), api.listDeviationReasons(true)])
      .then(([st, dr]) => {
        setServiceTypes(st);
        setReasons(dr);
      })
      .catch((e) => setError(e instanceof Error ? e.message : String(e)));
  }, [api]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [deviations, andon, ks] = await Promise.all([
        api.listDeviations(filters),
        api.listAndonCalls({ from: filters.from, to: filters.to, serviceTypeId: filters.serviceTypeId }),
        api.listKaizens(),
      ]);
      setRows(deviations);
      setCalls(andon);
      setKaizens(ks);
      setPicked(new Set());
    } catch (e) {
      setError(e instanceof Error ? e.message : String((e as { message?: unknown })?.message ?? e));
    } finally {
      setLoading(false);
    }
  }, [api, filters]);

  useEffect(() => {
    load();
  }, [load]);

  const set = (changes: Partial<DeviationFilters>) => setFilters((f) => ({ ...f, ...changes }));
  const reasonName = (id: string | null) => (id === null ? null : reasons.find((r) => r.id === id)?.name ?? '—');
  const typeName = (id: string | null) => serviceTypes.find((t) => t.id === id)?.name ?? '—';
  const counts = countByReason(rows, reasons);
  const andon = andonStats(calls, reasons);
  const optMinutes = (m: number | null) => (m === null ? '—' : formatMinutes(m));
  const analysed = (reasonId: string | null) => rows.filter((r) => r.reason_id === reasonId && r.kaizen_ids.length > 0).length;
  const kaizenLabel = (id: string) => {
    const k = kaizens.find((x) => x.id === id);
    return k ? kaizenRef(k) : '';
  };
  const openKaizens = kaizens.filter((k) => !k.closed_at);
  const togglePick = (id: string) =>
    setPicked((p) => {
      const n = new Set(p);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const linkPicked = async () => {
    setError(null);
    try {
      const id = target === 'new' ? await api.saveKaizen({ title: newTitle.trim() }) : target;
      await api.linkToKaizen(id, { deviationIds: [...picked] });
      const ref = target === 'new' ? 'a new record' : kaizenLabel(id);
      setLinkMessage(`Linked ${picked.size} deviation${picked.size === 1 ? '' : 's'} to ${ref}. Open Service → Problem solving to work on it.`);
      setTarget('');
      setNewTitle('');
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : String((e as { message?: unknown })?.message ?? e));
    }
  };
  const subject = (r: DeviationRow) =>
    r.kind === 'stage'
      ? [r.stage_name, r.problem_description].filter(Boolean).join(' · ')
      : r.kind === 'problem' || r.kind === 'analysis' || r.kind === 'quote'
        ? r.problem_description ?? '—'
        : r.kind === 'phase'
          ? r.phase ? PHASE_LABEL[r.phase] : '—'
          : 'Delivery promise';

  return (
    <div className="flex flex-col gap-6">
      <section className="genie-card">
        <h3 className="genie-card-title">Deviations</h3>
        <p className="text-xs text-genie-text-secondary">
          Each time a job card's stage, problem or phase ran over its target (beyond the service type's tolerance), or a delivery was later than promised. Dates are
          when the deviation was found.
        </p>
        <div className="flex flex-wrap items-end gap-4">
          <Field label="From" className="basis-40">
            <input className={field} type="date" value={filters.from ?? ''} onChange={(e) => set({ from: e.target.value || undefined })} />
          </Field>
          <Field label="To" className="basis-40">
            <input className={field} type="date" value={filters.to ?? ''} onChange={(e) => set({ to: e.target.value || undefined })} />
          </Field>
          <Field label="Service type" className="basis-48">
            <select className={field} value={filters.serviceTypeId ?? ''} onChange={(e) => set({ serviceTypeId: e.target.value || undefined })}>
              <option value="">All</option>
              {serviceTypes.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Kind" className="basis-36">
            <select className={field} value={filters.kind ?? ''} onChange={(e) => set({ kind: e.target.value as DeviationKind | '' })}>
              <option value="">All</option>
              {(Object.keys(DEVIATION_KIND_LABEL) as DeviationKind[]).map((k) => (
                <option key={k} value={k}>
                  {DEVIATION_KIND_LABEL[k]}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Reason" className="basis-52">
            <select className={field} value={filters.reasonId ?? ''} onChange={(e) => set({ reasonId: e.target.value || undefined })}>
              <option value="">All</option>
              <option value="none">No reason yet</option>
              {reasons.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </select>
          </Field>
        </div>
        <ErrorBox message={error} />
      </section>

      <section className="genie-card">
        <h3 className="genie-card-title">By reason</h3>
        {counts.length === 0 ? (
          <p className="text-sm text-genie-text-secondary">{loading ? 'Loading…' : 'No deviations in this period.'}</p>
        ) : (
          <div className="w-full overflow-x-auto">
            <table className="w-full max-w-xl text-left text-sm">
              <thead>
                <tr className="text-genie-text-secondary">
                  <th className="py-1 pr-4 font-medium">Reason</th>
                  <th className="py-1 pr-4 text-right font-medium">Deviations</th>
                  <th className="py-1 pr-4 text-right font-medium">Time over plan</th>
                  <th className="py-1 text-right font-medium">In problem solving</th>
                </tr>
              </thead>
              <tbody>
                {counts.map((c) => (
                  <tr key={c.reasonId ?? 'none'} className="border-t border-genie-border">
                    <td className={`py-1 pr-4 ${c.reasonId === null ? 'text-genie-warning-fg' : ''}`}>{c.name}</td>
                    <td className="py-1 pr-4 text-right tabular-nums">{c.count}</td>
                    <td className="py-1 pr-4 text-right tabular-nums">{formatMinutes(c.overMinutes)}</td>
                    <td className="py-1 text-right tabular-nums">
                      {analysed(c.reasonId)} of {c.count}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="genie-card">
        <h3 className="genie-card-title">
          Andon calls <span className="text-sm font-normal text-genie-text-secondary">({calls.length})</span>
        </h3>
        <p className="text-xs text-genie-text-secondary">Calls for help raised in the period (by date raised; kind and reason filters above do not apply). Times are averages from raising the call.</p>
        {andon.length === 0 ? (
          <p className="text-sm text-genie-text-secondary">{loading ? 'Loading…' : 'No andon calls in this period.'}</p>
        ) : (
          <div className="w-full overflow-x-auto">
            <table className="w-full max-w-2xl text-left text-sm">
              <thead>
                <tr className="text-genie-text-secondary">
                  <th className="py-1 pr-4 font-medium">Reason</th>
                  <th className="py-1 pr-4 text-right font-medium">Calls</th>
                  <th className="py-1 pr-4 text-right font-medium">Still open</th>
                  <th className="py-1 pr-4 text-right font-medium">Time to respond</th>
                  <th className="py-1 text-right font-medium">Time to resolve</th>
                </tr>
              </thead>
              <tbody>
                {andon.map((a) => (
                  <tr key={a.reasonId} className="border-t border-genie-border">
                    <td className="py-1 pr-4">{a.name}</td>
                    <td className="py-1 pr-4 text-right tabular-nums">{a.calls}</td>
                    <td className={`py-1 pr-4 text-right tabular-nums ${a.open ? 'text-genie-danger-fg' : ''}`}>{a.open}</td>
                    <td className="py-1 pr-4 text-right tabular-nums">{optMinutes(a.avgToAcknowledge)}</td>
                    <td className="py-1 text-right tabular-nums">{optMinutes(a.avgToResolve)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="genie-card">
        <h3 className="genie-card-title">
          All deviations <span className="text-sm font-normal text-genie-text-secondary">({rows.length}{rows.length === 1000 ? ', first 1000' : ''})</span>
        </h3>
        {canLink && rows.length > 0 && (
          <div className="flex flex-wrap items-end gap-3 rounded-genie-md bg-genie-muted px-3 py-2">
            <span className="self-center text-sm text-genie-text">{picked.size ? `${picked.size} selected` : 'Tick deviations to link them to a problem-solving record'}</span>
            <Field label="Link to" className="basis-64">
              <select className={field} value={target} onChange={(e) => setTarget(e.target.value)}>
                <option value="">Pick…</option>
                <option value="new">New record…</option>
                {openKaizens.map((k) => (
                  <option key={k.id} value={k.id}>
                    {kaizenRef(k)} · {k.title}
                  </option>
                ))}
              </select>
            </Field>
            {target === 'new' && (
              <Field label="Problem" className="min-w-56 flex-1">
                <input className={field} value={newTitle} onChange={(e) => setNewTitle(e.target.value)} />
              </Field>
            )}
            <button type="button" className="genie-btn-primary" disabled={!picked.size || !target || (target === 'new' && !newTitle.trim())} onClick={linkPicked}>
              Link
            </button>
          </div>
        )}
        {linkMessage && <p className="text-sm text-genie-success-fg">{linkMessage}</p>}
        {rows.length > 0 && (
          <div className="w-full overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="text-genie-text-secondary">
                  {canLink && <th className="py-1 pr-2" />}
                  <th className="py-1 pr-4 font-medium">Found</th>
                  <th className="py-1 pr-4 font-medium">Job card</th>
                  <th className="py-1 pr-4 font-medium">Kind</th>
                  <th className="py-1 pr-4 font-medium">What</th>
                  <th className="py-1 pr-4 text-right font-medium">Planned</th>
                  <th className="py-1 pr-4 text-right font-medium">Actual</th>
                  <th className="py-1 pr-4 text-right font-medium">Over</th>
                  <th className="py-1 pr-4 font-medium">Reason</th>
                  <th className="py-1 font-medium">Problem solving</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} className="border-t border-genie-border align-top">
                    {canLink && (
                      <td className="py-1 pr-2">
                        <label className="flex items-center">
                          <input type="checkbox" aria-label="Select" checked={picked.has(r.id)} onChange={() => togglePick(r.id)} />
                        </label>
                      </td>
                    )}
                    <td className="whitespace-nowrap py-1 pr-4">{formatDateTime(r.detected_at)}</td>
                    <td className="py-1 pr-4">
                      <span className="font-mono">{r.job_card_no ?? '—'}</span>
                      <span className="block text-xs text-genie-text-secondary">
                        {typeName(r.service_type_id)} · {r.customer_name}
                      </span>
                    </td>
                    <td className="py-1 pr-4">{DEVIATION_KIND_LABEL[r.kind]}</td>
                    <td className="py-1 pr-4">{subject(r)}</td>
                    <td className="py-1 pr-4 text-right tabular-nums">{deviationFigures(r, formatMinutes).planned}</td>
                    <td className="py-1 pr-4 text-right tabular-nums">{deviationFigures(r, formatMinutes).actual}</td>
                    <td className="py-1 pr-4 text-right tabular-nums text-genie-danger-fg">+{deviationFigures(r, formatMinutes).over}</td>
                    <td className="py-1 pr-4">
                      {r.reason_id === null ? (
                        <span className="text-genie-warning-fg">No reason yet</span>
                      ) : (
                        <>
                          <span className="font-medium">{reasonName(r.reason_id)}</span>
                          {r.note && <span className="block text-xs text-genie-text-secondary">{r.note}</span>}
                        </>
                      )}
                    </td>
                    <td className="whitespace-nowrap py-1 font-mono text-xs">{r.kaizen_ids.map(kaizenLabel).filter(Boolean).join(', ') || <span className="font-sans text-genie-text-secondary">—</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
