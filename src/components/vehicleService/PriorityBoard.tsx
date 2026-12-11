import React, { useCallback, useEffect, useMemo, useState } from 'react';
import type { BoardItem, ProblemType, ServiceType, ShopCalendar, VehicleServiceAccess, VehicleServiceApi, WaitingReason } from '../../lib/vehicleService/index.ts';
import { READINESS_LABEL, calendarFor, needsAction, projectCard, rankPriority, vehicleNumber, waitingInfo } from '../../lib/vehicleService/index.ts';
import JobCardDetail from './JobCardDetail.tsx';
import { PriorityPill, slackText } from './ReadinessPanels.tsx';
import { ErrorBox, Field, LinkButton, errorText, field, formatDateTime, fromLocalInput } from './ui.tsx';
import { useDetailHistory } from '../../hooks/useDetailHistory.ts';

export interface PriorityBoardProps {
  api: VehicleServiceApi;
  access: VehicleServiceAccess;
}

const REFRESH_MS = 60_000;

/**
 * Priority board (KAN-92, TPS): open job cards past quotation, ranked so the shop works on the
 * right card next — cards needing an action (spares to check or order, work to send out) first,
 * then by smallest slack against the promise, in shop working time.
 */
export default function PriorityBoard({ api, access }: PriorityBoardProps) {
  const [items, setItems] = useState<BoardItem[]>([]);
  const [serviceTypes, setServiceTypes] = useState<ServiceType[]>([]);
  const [problemTypes, setProblemTypes] = useState<ProblemType[]>([]);
  const [calendars, setCalendars] = useState<ShopCalendar[]>([]);
  const [reasons, setReasons] = useState<WaitingReason[]>([]);
  const [serviceTypeId, setServiceTypeId] = useState('');
  const [now, setNow] = useState(() => new Date());
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useDetailHistory();
  const [revising, setRevising] = useState<string | null>(null);
  const [revisedAt, setRevisedAt] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    Promise.all([api.listServiceTypes(true), api.listProblemTypes(true), api.listShopCalendars(), api.listWaitingReasons(true)])
      .then(([st, pt, sc, wr]) => {
        setServiceTypes(st);
        setProblemTypes(pt);
        setCalendars(sc);
        setReasons(wr);
      })
      .catch((e) => setError(errorText(e)));
  }, [api]);

  const load = useCallback(async () => {
    try {
      setItems(await api.listBoard());
      setNow(new Date());
      setError(null);
    } catch (e) {
      setError(errorText(e));
    }
  }, [api]);

  useEffect(() => {
    if (selected) return undefined;
    load();
    const timer = window.setInterval(load, REFRESH_MS);
    return () => window.clearInterval(timer);
  }, [load, selected]);

  const rows = useMemo(() => {
    const list = items
      .filter((i) => i.card.status === 'open' && i.card.phase !== 'inspection' && i.card.phase !== 'quotation')
      .filter((i) => !serviceTypeId || i.card.service_type_id === serviceTypeId)
      .map((item) => {
        const type = serviceTypes.find((t) => t.id === item.card.service_type_id);
        const projection = projectCard(item.card, item.problems, item.stageLogs, {
          now: now.getTime(),
          calendar: calendarFor(calendars, item.card.branch_id),
          problemTypes,
          bufferHours: Number(type?.at_risk_buffer_hours ?? 4),
        });
        return { item, projection, received_at: item.card.received_at, waiting: waitingInfo(item, reasons) };
      });
    return rankPriority(list);
  }, [items, serviceTypeId, serviceTypes, problemTypes, calendars, reasons, now]);

  const revise = async (id: string) => {
    const iso = fromLocalInput(revisedAt);
    if (!iso || !reason.trim()) {
      setError('Enter the new delivery date and the reason.');
      return;
    }
    setBusy(true);
    try {
      await api.reviseDelivery(id, iso, reason.trim());
      setRevising(null);
      setRevisedAt('');
      setReason('');
      await load();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  if (selected) return <JobCardDetail api={api} access={access} jobCardId={selected} onBack={() => setSelected(null)} />;

  const count = (s: string) => rows.filter((r) => r.projection.status === s).length;
  return (
    <div className="flex flex-col gap-4">
      <section className="genie-card">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h3 className="genie-card-title">Priority</h3>
            <p className="text-xs text-genie-text-secondary">
              {rows.length} job cards · <span className="text-genie-danger-fg">{count('action')} need an action</span> ·{' '}
              <span className="text-genie-danger-fg">{count('will_be_late') + count('late')} late or will be late</span> ·{' '}
              <span className="text-genie-warning-fg">{count('at_risk')} at risk</span>
            </p>
          </div>
          <div className="flex flex-wrap items-end gap-3">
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
            <button type="button" className="genie-btn-secondary" onClick={load}>
              Refresh
            </button>
          </div>
        </div>
        <p className="text-xs text-genie-text-secondary">
          Job cards past quotation, worst first: an action needed (check or order spares, send work out, get a decision) comes first even with time to spare, then the
          smallest slack. Projected finish = when spares and outsourced work are back, plus the remaining estimated hours, in shop working time. At risk = slack below the
          service type&apos;s buffer.
        </p>
        <ErrorBox message={error} />
      </section>

      {rows.length === 0 ? (
        <p className="text-sm text-genie-text-secondary">No job cards past quotation.</p>
      ) : (
        <section className="genie-card overflow-x-auto p-0">
          <table className="min-w-full text-sm">
            <thead className="bg-genie-muted text-left text-xs text-genie-text-secondary">
              <tr>
                <th className="px-3 py-2">#</th>
                <th className="px-3 py-2">Job card</th>
                <th className="px-3 py-2">Status</th>
                <th className="px-3 py-2">Waiting / next action</th>
                <th className="px-3 py-2">Projected finish</th>
                <th className="px-3 py-2">Promise</th>
                <th className="px-3 py-2">Slack</th>
                <th className="px-3 py-2">Actions</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ item, projection, waiting }, i) => {
                const { card } = item;
                const subject = card.unit?.tag_no ?? (card.vehicle ? vehicleNumber(card.vehicle) : null);
                const actions = projection.problems
                  .filter((p) => needsAction(p.readiness))
                  .map((p) => `${item.problems.find((x) => x.id === p.problemId)?.description ?? 'Problem'}: ${READINESS_LABEL[p.readiness]}`);
                const late = projection.status === 'late' || projection.status === 'will_be_late' || projection.status === 'at_risk';
                return (
                  <React.Fragment key={card.id}>
                    <tr className="border-t border-genie-border align-top">
                      <td className="px-3 py-2 text-genie-text-secondary">{i + 1}</td>
                      <td className="px-3 py-2">
                        <button type="button" className="font-mono font-semibold text-genie-primary hover:underline" onClick={() => setSelected(card.id)}>
                          {card.job_card_no}
                        </button>
                        <div className="text-xs text-genie-text-secondary">{[subject, card.customer_name].filter(Boolean).join(' · ')}</div>
                      </td>
                      <td className="px-3 py-2">
                        <PriorityPill status={projection.status} />
                      </td>
                      <td className="px-3 py-2 text-xs">
                        {actions.length > 0 ? actions.map((a) => <div key={a}>{a}</div>) : waiting.reason ?? <span className="text-genie-text-secondary">—</span>}
                        {waiting.since && <div className="text-genie-text-secondary">since {formatDateTime(waiting.since)}</div>}
                      </td>
                      <td className="px-3 py-2">{projection.finishAt === null ? <span className="text-genie-text-secondary">unknown</span> : formatDateTime(new Date(projection.finishAt).toISOString())}</td>
                      <td className="px-3 py-2">{projection.promiseAt === null ? '—' : formatDateTime(new Date(projection.promiseAt).toISOString())}</td>
                      <td className={`px-3 py-2 ${projection.slackMinutes !== null && projection.slackMinutes < 0 ? 'text-genie-danger-fg' : ''}`}>{slackText(projection.slackMinutes)}</td>
                      <td className="px-3 py-2">
                        <div className="flex flex-col items-start gap-1">
                          <LinkButton onClick={() => setSelected(card.id)}>{late ? 'Speed up' : 'Open'}</LinkButton>
                          {late && access.canManageJobCards && (
                            <LinkButton onClick={() => setRevising(revising === card.id ? null : card.id)}>Revise date</LinkButton>
                          )}
                        </div>
                      </td>
                    </tr>
                    {revising === card.id && (
                      <tr className="bg-genie-muted">
                        <td />
                        <td colSpan={7} className="px-3 py-3">
                          <div className="flex flex-wrap items-end gap-3">
                            <Field label="New delivery date" className="basis-56">
                              <input className={field} type="datetime-local" value={revisedAt} onChange={(e) => setRevisedAt(e.target.value)} />
                            </Field>
                            <Field label="Reason (for the customer)" className="min-w-[240px] flex-1">
                              <input className={field} value={reason} onChange={(e) => setReason(e.target.value)} />
                            </Field>
                            <button type="button" className="genie-btn-primary" disabled={busy} onClick={() => revise(card.id)}>
                              Save revised date
                            </button>
                            <LinkButton onClick={() => setRevising(null)}>Cancel</LinkButton>
                          </div>
                          <p className="mt-1 text-xs text-genie-text-secondary">Then tell the customer; the job card asks you to log the contact.</p>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>
        </section>
      )}
    </div>
  );
}
