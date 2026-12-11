import React, { useCallback, useEffect, useMemo, useState } from 'react';
import type { DeliveredCard, ProblemType, ServiceType, ShopCalendar, Technician, VehicleServiceApi, WaitingReason } from '../../lib/vehicleService/index.ts';
import { PHASES, PHASE_LABEL, calendarFor, cardMeasure, formatMinutes, formatShare, measuresByWeek, summarizeMeasures, waitingByReason, firstTimeRight, ftrByProblem, comebackRate } from '../../lib/vehicleService/index.ts';
import { ErrorBox, Field, errorText, field, formatDateTime } from './ui.tsx';

export interface CustomerMeasuresProps {
  api: VehicleServiceApi;
}

const isoDate = (d: Date) => d.toISOString().slice(0, 10);
const optMinutes = (m: number | null) => (m === null ? '—' : formatMinutes(m));
/** "2 h late" / "30 min early" / "on time". */
const vsText = (m: number | null) => (m === null ? '—' : Math.abs(m) < 1 ? 'on time' : m > 0 ? `${formatMinutes(m)} late` : `${formatMinutes(-m)} early`);

/**
 * Customer measures (KAN-98, TPS): for job cards delivered in the period — on-time delivery against
 * the firm promise, customer lead time, and how much of it was work versus waiting.
 */
export default function CustomerMeasures({ api }: CustomerMeasuresProps) {
  const [from, setFrom] = useState(() => isoDate(new Date(Date.now() - 30 * 86400000)));
  const [to, setTo] = useState(() => isoDate(new Date()));
  const [serviceTypeId, setServiceTypeId] = useState('');
  const [serviceTypes, setServiceTypes] = useState<ServiceType[]>([]);
  const [rows, setRows] = useState<DeliveredCard[]>([]);
  const [calendars, setCalendars] = useState<ShopCalendar[]>([]);
  /** Lead time, waiting and phase time in clock time or shop working hours (KAN-100). */
  const [basis, setBasis] = useState<'clock' | 'working'>('clock');
  const [truncated, setTruncated] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [waitingReasons, setWaitingReasons] = useState<WaitingReason[]>([]);
  const [technicians, setTechnicians] = useState<Technician[]>([]);
  const [problemTypes, setProblemTypes] = useState<ProblemType[]>([]);

  useEffect(() => {
    api.listServiceTypes(true).then(setServiceTypes).catch((e) => setError(errorText(e)));
    api.listShopCalendars().then(setCalendars).catch((e) => setError(errorText(e)));
    api.listWaitingReasons(true).then(setWaitingReasons).catch(() => setWaitingReasons([]));
    api.listTechnicians(true).then(setTechnicians).catch(() => setTechnicians([]));
    api.listProblemTypes(true).then(setProblemTypes).catch(() => setProblemTypes([]));
  }, [api]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const rows = await api.listDelivered({ from: from || undefined, to: to || undefined, serviceTypeId: serviceTypeId || undefined });
      setTruncated(rows.length >= 1000);
      setRows(rows);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setLoading(false);
    }
  }, [api, from, to, serviceTypeId]);

  useEffect(() => {
    load();
  }, [load]);

  const measures = useMemo(() => rows.map((r) => cardMeasure({ ...r, calendar: calendarFor(calendars, r.card.branch_id) })), [rows, calendars]);
  const summary = useMemo(() => summarizeMeasures(measures), [measures]);
  const weeks = useMemo(() => measuresByWeek(measures), [measures]);
  const ftr = useMemo(() => {
    const firsts = rows.map((r) => firstTimeRight(r.qualityChecks ?? [])).filter((x): x is boolean => x !== null);
    const checks = rows.flatMap((r) => r.qualityChecks ?? []);
    const problems = rows.flatMap((r) => r.problems ?? []);
    return {
      checked: firsts.length,
      right: firsts.filter(Boolean).length,
      byTechnician: ftrByProblem(checks, problems, 'technician_id'),
      byType: ftrByProblem(checks, problems, 'problem_type_id'),
    };
  }, [rows]);
  const comebacks = useMemo(() => {
    const problems = rows.flatMap((r) => (r.problems ?? []).map((p) => ({ ...p, approval: p.approval ?? 'approved' })));
    const back = new Set(rows.flatMap((r) => r.cameBack ?? []));
    const delivered = problems.filter((p) => p.approval === 'approved').length;
    return {
      delivered,
      back: problems.filter((p) => back.has(p.id)).length,
      byTechnician: comebackRate(problems, back, 'technician_id'),
      byType: comebackRate(problems, back, 'problem_type_id'),
    };
  }, [rows]);
  const waitRows = useMemo(() => waitingByReason(rows.flatMap((r) => r.waits ?? []), waitingReasons), [rows, waitingReasons]);
  const typeName = (id: string) => serviceTypes.find((t) => t.id === id)?.name ?? '—';
  const working = basis === 'working';
  const phaseAvg = working ? summary.avgWorkingPhaseMinutes : summary.avgPhaseMinutes;
  const maxPhase = Math.max(1, ...PHASES.map((p) => phaseAvg[p]));
  const workShare = working ? summary.workingWorkShare : summary.workShare;
  const workPct = workShare === null ? 0 : Math.round(workShare * 100);
  const avgWaiting = working ? summary.avgWorkingWaitingMinutes : summary.avgWaitingMinutes;
  const unit = working ? ' (working hours)' : '';

  return (
    <div className="flex flex-col gap-6">
      <section className="genie-card">
        <h3 className="genie-card-title">Customer measures</h3>
        <p className="text-xs text-genie-text-secondary">
          Job cards delivered in the period. Lead time runs from receiving the vehicle to handing it back; work is time any stage was running (overlapping stages
          counted once); waiting is the rest. On time is measured against the firm promise confirmed with the quotation (the intake promise for cards that never had one). "Customer told in time" counts late or
          moved deliveries where the customer was reached before the firm promise passed. Lead time, waiting and phase time can be shown in clock time or in shop
          working hours (Service set-up → Shop calendar); on time is always against the promised clock time.
        </p>
        <div className="flex flex-wrap items-end gap-4">
          <Field label="Delivered from" className="basis-40">
            <input className={field} type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
          </Field>
          <Field label="To" className="basis-40">
            <input className={field} type="date" value={to} onChange={(e) => setTo(e.target.value)} />
          </Field>
          <Field label="Count time in" className="basis-48">
            <select className={field} value={basis} onChange={(e) => setBasis(e.target.value as 'clock' | 'working')}>
              <option value="clock">Clock time</option>
              <option value="working">Shop working hours</option>
            </select>
          </Field>
          <Field label="Service type" className="basis-48">
            <select className={field} value={serviceTypeId} onChange={(e) => setServiceTypeId(e.target.value)}>
              <option value="">All</option>
              {serviceTypes.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </Field>
        </div>
        {truncated && <p className="text-xs text-genie-warning-fg">Only the latest 1000 deliveries are included; shorten the period for exact figures.</p>}
        <ErrorBox message={error} />
      </section>

      {summary.delivered === 0 ? (
        <section className="genie-card">
          <p className="text-sm text-genie-text-secondary">{loading ? 'Loading…' : 'No deliveries in this period.'}</p>
        </section>
      ) : (
        <>
          <section className="grid grid-cols-2 gap-4 md:grid-cols-4 xl:grid-cols-7">
            <Stat label="On time (firm promise)" value={formatShare(summary.onTimeOriginal)} note={`of ${summary.withPromise} with a promise`} hero />
            <Stat label="On time (latest promise)" value={formatShare(summary.onTimeLatest)} note="after any revisions" />
            <Stat label="Promises moved later" value={formatShare(summary.moved)} note="revised to a later time" />
            <Stat
              label={`Median lead time${unit}`}
              value={optMinutes(working ? summary.medianWorkingLeadMinutes : summary.medianLeadMinutes)}
              note={`average ${optMinutes(working ? summary.avgWorkingLeadMinutes : summary.avgLeadMinutes)}`}
            />
            <Stat label={`Work share of lead time${unit}`} value={formatShare(workShare)} note={`${optMinutes(summary.avgWorkMinutes)} work per vehicle`} />
            <Stat label="Customer told in time" value={formatShare(summary.informedInTime)} note={`of ${summary.slipped} late or moved`} />
            <Stat label="Vehicles delivered" value={String(summary.delivered)} note={`${from || '…'} to ${to || '…'}`} />
          </section>

          <section className="genie-card">
            <h4 className="font-semibold text-genie-text">Work and waiting, average per vehicle{unit}</h4>
            <div
              className="flex h-6 w-full overflow-hidden rounded-genie-md bg-genie-muted"
              role="img"
              aria-label={`Work ${optMinutes(summary.avgWorkMinutes)}, waiting ${optMinutes(avgWaiting)}`}
            >
              <div className="h-full bg-genie-primary" style={{ width: `${workPct}%` }} title={`Work ${optMinutes(summary.avgWorkMinutes)}`} />
            </div>
            <div className="flex flex-wrap justify-between gap-2 text-sm text-genie-text">
              <span>
                <span className="mr-1 inline-block h-3 w-3 rounded-sm bg-genie-primary align-middle" />
                Work {optMinutes(summary.avgWorkMinutes)} ({workPct}%)
              </span>
              <span>
                <span className="mr-1 inline-block h-3 w-3 rounded-sm border border-genie-border bg-genie-muted align-middle" />
                Waiting {optMinutes(avgWaiting)} ({100 - workPct}%)
              </span>
            </div>
            <p className="text-xs text-genie-text-secondary">
              {working
                ? 'Waiting covers the shop’s open hours that were not stage work: queues, approvals, spares. Nights, closed days, holidays and breaks are left out.'
                : 'Waiting covers everything that is not stage work: queues, approvals, spares, nights and closed hours.'}
            </p>
          </section>

          <section className="genie-card">
            <h4 className="font-semibold text-genie-text">Average time per phase{unit}</h4>
            <ul className="flex flex-col gap-2">
              {PHASES.map((p) => (
                <li key={p} className="grid grid-cols-[9rem_1fr_5rem] items-center gap-3 text-sm">
                  <span className="text-genie-text">{PHASE_LABEL[p]}</span>
                  <span className="h-3 w-full rounded-full bg-genie-muted">
                    <span className="block h-3 rounded-full bg-genie-primary" style={{ width: `${(phaseAvg[p] / maxPhase) * 100}%` }} />
                  </span>
                  <span className="text-right tabular-nums text-genie-text">{formatMinutes(phaseAvg[p])}</span>
                </li>
              ))}
            </ul>
            <p className="text-xs text-genie-text-secondary">From the phase history (recorded since time tracking started). Phases a card skipped count as zero.</p>
          </section>

          <section className="genie-card">
            <h4 className="font-semibold text-genie-text">First time right</h4>
            {ftr.checked === 0 ? (
              <p className="text-sm text-genie-text-secondary">None of these job cards had a final quality check (started with KAN-101).</p>
            ) : (
              <>
                <p className="text-sm text-genie-text">
                  <span className="text-2xl font-semibold tabular-nums">{formatShare(ftr.right / ftr.checked)}</span> of {ftr.checked} checked job card{ftr.checked === 1 ? '' : 's'}{' '}
                  passed their first quality check.
                </p>
                <div className="grid gap-4 md:grid-cols-2">
                  {(
                    [
                      ['By technician (assigned)', ftr.byTechnician, (id: string) => technicians.find((t) => t.id === id)?.name ?? 'Not assigned'],
                      ['By problem type', ftr.byType, (id: string) => problemTypes.find((t) => t.id === id)?.name ?? 'No type'],
                    ] as const
                  ).map(([title, list, label]) => (
                    <div className="w-full overflow-x-auto">
                      <table key={title} className="w-full text-left text-sm">
                        <thead>
                          <tr className="text-genie-text-secondary">
                            <th className="py-1 pr-4 font-medium">{title}</th>
                            <th className="py-1 pr-4 text-right font-medium">Problems</th>
                            <th className="py-1 pr-4 text-right font-medium">Right first time</th>
                          </tr>
                        </thead>
                        <tbody>
                          {list.map((r) => (
                            <tr key={r.key} className="border-t border-genie-border">
                              <td className="py-1 pr-4">{label(r.key)}</td>
                              <td className="py-1 pr-4 text-right tabular-nums">{r.checked}</td>
                              <td className="py-1 pr-4 text-right tabular-nums">{formatShare(r.right / r.checked)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ))}
                </div>
              </>
            )}
            <p className="text-xs text-genie-text-secondary">A job card is right first time when its first final quality check passed; a problem, when the first check that covered it passed it.</p>
          </section>

          <section className="genie-card">
            <h4 className="font-semibold text-genie-text">Comebacks</h4>
            {comebacks.delivered === 0 ? (
              <p className="text-sm text-genie-text-secondary">No approved problems on these job cards.</p>
            ) : (
              <>
                <p className="text-sm text-genie-text">
                  <span className="text-2xl font-semibold tabular-nums">{formatShare(comebacks.back / comebacks.delivered)}</span> of {comebacks.delivered} problems delivered came back
                  ({comebacks.back} confirmed comeback{comebacks.back === 1 ? '' : 's'}).
                </p>
                <div className="grid gap-4 md:grid-cols-2">
                  {(
                    [
                      ['By technician (assigned)', comebacks.byTechnician, (id: string) => technicians.find((t) => t.id === id)?.name ?? 'Not assigned'],
                      ['By problem type', comebacks.byType, (id: string) => problemTypes.find((t) => t.id === id)?.name ?? 'No type'],
                    ] as const
                  ).map(([title, list, label]) => (
                    <div className="w-full overflow-x-auto">
                      <table key={title} className="w-full text-left text-sm">
                        <thead>
                          <tr className="text-genie-text-secondary">
                            <th className="py-1 pr-4 font-medium">{title}</th>
                            <th className="py-1 pr-4 text-right font-medium">Problems</th>
                            <th className="py-1 pr-4 text-right font-medium">Came back</th>
                          </tr>
                        </thead>
                        <tbody>
                          {list.map((r) => (
                            <tr key={r.key} className="border-t border-genie-border">
                              <td className="py-1 pr-4">{label(r.key)}</td>
                              <td className="py-1 pr-4 text-right tabular-nums">{r.delivered}</td>
                              <td className={`py-1 pr-4 text-right tabular-nums ${r.comebacks ? 'text-genie-danger-fg' : ''}`}>
                                {r.comebacks} ({formatShare(r.comebacks / r.delivered)})
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ))}
                </div>
              </>
            )}
            <p className="text-xs text-genie-text-secondary">
              Problems delivered in the period that later came back as a confirmed comeback (same vehicle or unit and problem type, within the service type&apos;s comeback window). Counted
              against the earlier problem&apos;s technician and type. Recent deliveries can still come back.
            </p>
          </section>

          <section className="genie-card">
            <h4 className="font-semibold text-genie-text">Recorded waiting by reason</h4>
            {waitRows.length === 0 ? (
              <p className="text-sm text-genie-text-secondary">No waiting recorded on these job cards.</p>
            ) : (
              <div className="w-full overflow-x-auto">
                <table className="w-full max-w-2xl text-left text-sm">
                  <thead>
                    <tr className="text-genie-text-secondary">
                      <th className="py-1 pr-4 font-medium">Reason</th>
                      <th className="py-1 pr-4 text-right font-medium">Times</th>
                      <th className="py-1 pr-4 text-right font-medium">Total (clock)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {waitRows.map((w) => (
                      <tr key={w.name} className="border-t border-genie-border">
                        <td className="py-1 pr-4">{w.name}</td>
                        <td className="py-1 pr-4 text-right tabular-nums">{w.count}</td>
                        <td className="py-1 pr-4 text-right tabular-nums">{formatMinutes(Math.round(w.minutes))}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <p className="text-xs text-genie-text-secondary">
              Waiting the advisor recorded on the delivered job cards (from KAN-92). Waiting for spares, the vendor or the customer&apos;s decision shows on the Priority board.
            </p>
          </section>

          <section className="genie-card">
            <h4 className="font-semibold text-genie-text">Week by week</h4>
            <div className="w-full overflow-x-auto">
              <table className="w-full max-w-3xl text-left text-sm">
                <thead>
                  <tr className="text-genie-text-secondary">
                    {['Week of', 'Delivered', 'On time (firm)', 'On time (latest)', 'Median lead time', 'Work share'].map((h, i) => (
                      <th key={h} className={`py-1 pr-4 font-medium ${i ? 'text-right' : ''}`}>
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {weeks.map(({ week, summary: s }) => (
                    <tr key={week} className="border-t border-genie-border">
                      <td className="py-1 pr-4">{week}</td>
                      <td className="py-1 pr-4 text-right tabular-nums">{s.delivered}</td>
                      <td className="py-1 pr-4 text-right tabular-nums">{formatShare(s.onTimeOriginal)}</td>
                      <td className="py-1 pr-4 text-right tabular-nums">{formatShare(s.onTimeLatest)}</td>
                      <td className="py-1 pr-4 text-right tabular-nums">{optMinutes(working ? s.medianWorkingLeadMinutes : s.medianLeadMinutes)}</td>
                      <td className="py-1 pr-4 text-right tabular-nums">{formatShare(working ? s.workingWorkShare : s.workShare)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="genie-card">
            <h4 className="font-semibold text-genie-text">Job cards ({measures.length})</h4>
            <div className="w-full overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="text-genie-text-secondary">
                    {['Job card', 'Delivered', 'Lead time', 'Work', 'Waiting', 'vs firm promise', 'vs latest promise'].map((h, i) => (
                      <th key={h} className={`py-1 pr-4 font-medium ${i > 1 ? 'text-right' : ''}`}>
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {measures.map((m) => (
                    <tr key={m.card.id} className="border-t border-genie-border align-top">
                      <td className="py-1 pr-4">
                        <span className="font-mono">{m.card.job_card_no}</span>
                        <span className="block text-xs text-genie-text-secondary">
                          {typeName(m.card.service_type_id)} · {m.card.customer_name}
                        </span>
                      </td>
                      <td className="whitespace-nowrap py-1 pr-4">{formatDateTime(m.card.delivered_at)}</td>
                      <td className="py-1 pr-4 text-right tabular-nums">{formatMinutes(working ? m.workingLeadMinutes : m.leadMinutes)}</td>
                      <td className="py-1 pr-4 text-right tabular-nums">{formatMinutes(m.workMinutes)}</td>
                      <td className="py-1 pr-4 text-right tabular-nums">{formatMinutes(working ? m.workingWaitingMinutes : m.waitingMinutes)}</td>
                      <td className={`whitespace-nowrap py-1 pr-4 text-right ${m.onTimeOriginal === false ? 'text-genie-danger-fg' : ''}`}>{vsText(m.vsOriginal)}</td>
                      <td className={`whitespace-nowrap py-1 pr-4 text-right ${m.onTimeLatest === false ? 'text-genie-danger-fg' : ''}`}>
                        {vsText(m.vsLatest)}
                        {m.moved && <span className="block text-xs text-genie-text-secondary">promise moved</span>}
                        {m.slipped && (
                          <span className={`block text-xs ${m.informedInTime ? 'text-genie-success-fg' : 'text-genie-danger-fg'}`}>
                            {m.informedInTime ? 'customer told in time' : 'customer not told in time'}
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </div>
  );
}

function Stat({ label, value, note, hero }: { label: string; value: string; note?: string; hero?: boolean }) {
  return (
    <div className="genie-card gap-1">
      <span className="text-xs text-genie-text-secondary">{label}</span>
      <span className={`font-semibold tabular-nums text-genie-text ${hero ? 'text-5xl' : 'text-3xl'}`}>{value}</span>
      {note && <span className="text-xs text-genie-text-secondary">{note}</span>}
    </div>
  );
}
