import React, { useCallback, useEffect, useMemo, useState } from 'react';
import type { BoardItem, ProblemType, ServiceStage, ServiceType, ShopCalendar, Technician, VehicleServiceAccess, VehicleServiceApi } from '../../lib/vehicleService/index.ts';
import {
  PLAN_WARNING_LABEL,
  calendarFor,
  dayLoad,
  formatMinutes,
  inspectionPlan,
  inspectionStage,
  inspectionToPlan,
  missingEstimate,
  onDay,
  planWarnings,
  projectCard,
  rankPriority,
  scheduleBlocker,
  zonedDate,
} from '../../lib/vehicleService/index.ts';
import type { PlannedItem } from '../../lib/vehicleService/index.ts';
import JobCardDetail from './JobCardDetail.tsx';
import { PriorityPill } from './ReadinessPanels.tsx';
import { InspectionAssignPanel, SchedulePanel } from './SchedulePanels.tsx';
import { ErrorBox, Field, errorText, field } from './ui.tsx';
import { useDetailHistory } from '../../hooks/useDetailHistory.ts';

export interface TechnicianDayProps {
  api: VehicleServiceApi;
  access: VehicleServiceAccess;
}

const REFRESH_MS = 60_000;
const SCHEDULE_PHASES = ['planning', 'scheduled', 'in_service'];
const time = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '');
const dayText = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleDateString([], { day: 'numeric', month: 'short' }) : '');

/**
 * Technician day board (KAN-93, TPS: level the work). One lane per technician with the problems
 * planned on the day, hours booked against the working day, and warnings; work still to schedule
 * on the side, in priority order.
 */
export default function TechnicianDay({ api, access }: TechnicianDayProps) {
  const [items, setItems] = useState<BoardItem[]>([]);
  const [technicians, setTechnicians] = useState<Technician[]>([]);
  const [serviceTypes, setServiceTypes] = useState<ServiceType[]>([]);
  const [problemTypes, setProblemTypes] = useState<ProblemType[]>([]);
  const [calendars, setCalendars] = useState<ShopCalendar[]>([]);
  const [stages, setStages] = useState<ServiceStage[]>([]);
  const [date, setDate] = useState(() => new Date().toLocaleDateString('en-CA'));
  const [now, setNow] = useState(() => Date.now());
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useDetailHistory();
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    Promise.all([api.listTechnicians(false), api.listServiceTypes(true), api.listProblemTypes(true), api.listShopCalendars(), api.listStages(false)])
      .then(([t, st, pt, sc, stg]) => {
        setStages(stg);
        setTechnicians(t);
        setServiceTypes(st);
        setProblemTypes(pt);
        setCalendars(sc);
        const cal = calendarFor(sc, null);
        if (cal) setDate(zonedDate(Date.now(), cal.time_zone));
      })
      .catch((e) => setError(errorText(e)));
  }, [api]);

  const load = useCallback(async () => {
    try {
      setItems(await api.listBoard());
      setNow(Date.now());
      setError(null);
    } catch (e) {
      setError(errorText(e));
    }
  }, [api]);

  /** KAN-104: schedule straight from the board; reload so the lanes show the new plan. */
  const run = useCallback(
    async (action: () => Promise<unknown>) => {
      setBusy(true);
      try {
        await action();
        await load();
        return true;
      } catch (e) {
        setError(errorText(e));
        return false;
      } finally {
        setBusy(false);
      }
    },
    [load],
  );

  useEffect(() => {
    if (selected) return undefined;
    load();
    const timer = window.setInterval(load, REFRESH_MS);
    return () => window.clearInterval(timer);
  }, [load, selected]);

  const open = useMemo(() => items.filter((i) => i.card.status === 'open' && SCHEDULE_PHASES.includes(i.card.phase)), [items]);

  const planned: PlannedItem[] = useMemo(
    () => [
      ...open.flatMap((i) => i.problems.filter((p) => p.status === 'open' && p.approval === 'approved' && p.planned_start_at).map((problem) => ({ problem, card: i.card }))),
      // KAN-110: planned inspections book the technician's time too.
      ...items
        .filter((i) => i.card.status === 'open' && i.card.phase === 'inspection' && !i.card.inspection_done_at && i.card.inspection_planned_start_at)
        .map((i) => inspectionPlan(i.card)),
    ],
    [open, items],
  );
  const inspectionsToPlan = useMemo(() => items.filter((i) => inspectionToPlan(i.card)), [items]);

  const lanes = useMemo(
    () =>
      technicians.map((t) => {
        const calendar = calendarFor(calendars, t.branch_id);
        const mine = planned.filter((x) => x.problem.technician_id === t.id);
        const today = mine.filter((x) => onDay(calendar, date, x.problem)).sort((a, b) => Date.parse(a.problem.planned_start_at as string) - Date.parse(b.problem.planned_start_at as string));
        const running = items.flatMap((i) => i.stageLogs.filter((l) => l.technician_id === t.id && !l.ended_at).map((l) => ({ log: l, card: i.card })));
        return { technician: t, today, load: dayLoad(calendar, date, today.map((x) => x.problem)), mine, running };
      }),
    [technicians, calendars, planned, date, items],
  );

  const toSchedule = useMemo(() => {
    const rows = open
      .map((item) => {
        const type = serviceTypes.find((t) => t.id === item.card.service_type_id);
        const projection = projectCard(item.card, item.problems, item.stageLogs, {
          now,
          calendar: calendarFor(calendars, item.card.branch_id),
          problemTypes,
          bufferHours: Number(type?.at_risk_buffer_hours ?? 4),
        });
        const waiting = item.problems.filter((p) => p.approval === 'approved' && p.status === 'open' && !p.planned_start_at);
        return { item, projection, received_at: item.card.received_at, waiting };
      })
      .filter((r) => r.waiting.length > 0);
    return rankPriority(rows);
  }, [open, serviceTypes, calendars, problemTypes, now]);

  if (selected) return <JobCardDetail api={api} access={access} jobCardId={selected} onBack={() => setSelected(null)} />;

  const hours = (m: number) => formatMinutes(m);
  const techName = (id: string | null) => technicians.find((t) => t.id === id)?.name ?? 'Not assigned';
  return (
    <div className="flex flex-col gap-4">
      <section className="genie-card">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h3 className="genie-card-title">Technician day</h3>
            <p className="text-xs text-genie-text-secondary">
              Planned work per technician on the day, against their working hours. Schedule a problem under To schedule (or in its job card’s Planning phase). One running stage per technician at a time.
            </p>
          </div>
          <Field label="Day" className="basis-44">
            <input className={field} type="date" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} />
          </Field>
        </div>
      </section>
      <ErrorBox message={error} />

      <div className="grid gap-4 lg:grid-cols-[2fr_1fr]">
        <div className="flex flex-col gap-4">
          {lanes.length === 0 && <p className="genie-card text-sm text-genie-text-secondary">No active technicians. Add them in Service set-up.</p>}
          {lanes.map(({ technician, today, load, mine, running }) => (
            <section key={technician.id} className="genie-card">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h4 className="font-semibold text-genie-text">{technician.name}</h4>
                <span className={`text-sm tabular-nums ${load.overbooked ? 'font-semibold text-genie-danger-fg' : 'text-genie-text-secondary'}`}>
                  {load.overbooked && '⚠ Overbooked: '}
                  {hours(load.bookedMinutes)} booked
                  {load.availableMinutes !== null && ` of ${hours(load.availableMinutes)}`}
                  {load.availableMinutes === 0 && ' (not a working day)'}
                </span>
              </div>
              {running.length > 0 && (
                <p className="text-xs text-genie-success-fg">
                  Working now on {running.map((r) => r.card.job_card_no).join(', ')}
                </p>
              )}
              {today.length === 0 ? (
                <p className="text-sm text-genie-text-secondary">Nothing planned.</p>
              ) : (
                <ul className="flex flex-col divide-y divide-genie-border">
                  {today.map((x) => {
                    const warnings = planWarnings(x, mine);
                    const crossesDay = dayText(x.problem.planned_start_at) !== dayText(x.problem.planned_end_at);
                    return (
                      <li key={x.problem.id} className="flex flex-col gap-1 py-2 text-sm">
                        <button type="button" className="flex flex-wrap gap-x-3 text-left hover:underline" onClick={() => setSelected(x.card.id)}>
                          <span className="tabular-nums text-genie-text-secondary">
                            {crossesDay ? `${dayText(x.problem.planned_start_at)} ${time(x.problem.planned_start_at)} → ${dayText(x.problem.planned_end_at)} ${time(x.problem.planned_end_at)}` : `${time(x.problem.planned_start_at)}–${time(x.problem.planned_end_at)}`}
                          </span>
                          <span className="font-medium">{x.card.job_card_no}</span>
                          <span>{x.problem.description}</span>
                          <span className="text-genie-text-secondary">{x.card.customer_name}</span>
                        </button>
                        {warnings.map((w) => (
                          <span key={w} className="text-xs text-genie-danger-fg">
                            ⚠ {PLAN_WARNING_LABEL[w]}
                          </span>
                        ))}
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          ))}
        </div>

        <section className="genie-card h-fit">
          <h4 className="font-semibold text-genie-text">To schedule</h4>
          <p className="text-xs text-genie-text-secondary">Inspections without a planned time, then approved problems with no plan yet, most urgent job card first.</p>
          {inspectionsToPlan.length > 0 && (
            <ul className="flex flex-col divide-y divide-genie-border" aria-label="Inspections to plan">
              {inspectionsToPlan.map(({ card }) => (
                <li key={card.id} className="flex flex-col gap-1 py-2 text-sm">
                  <button type="button" className="flex flex-wrap items-center gap-2 text-left hover:underline" onClick={() => setSelected(card.id)}>
                    <span className="font-medium">{card.job_card_no}</span>
                    <span className="text-genie-text-secondary">{card.customer_name}</span>
                    <span className="text-xs">Inspection</span>
                  </button>
                  <InspectionAssignPanel
                    card={card}
                    stage={inspectionStage(stages, card.service_type_id)}
                    technicians={technicians.filter((t) => t.service_type_ids.includes(card.service_type_id))}
                    calendar={calendarFor(calendars, card.branch_id)}
                    editable={access.canManageJobCards}
                    busy={busy}
                    run={run}
                    api={api}
                  />
                </li>
              ))}
            </ul>
          )}
          {toSchedule.length === 0 ? (
            <p className="text-sm text-genie-text-secondary">{inspectionsToPlan.length ? 'Every approved problem is scheduled.' : 'Everything approved is scheduled.'}</p>
          ) : (
            <ul className="flex flex-col divide-y divide-genie-border">
              {toSchedule.map(({ item, projection, waiting }) => (
                <li key={item.card.id} className="flex flex-col gap-1 py-2 text-sm">
                  <button type="button" className="flex flex-wrap items-center gap-2 text-left hover:underline" onClick={() => setSelected(item.card.id)}>
                    <span className="font-medium">{item.card.job_card_no}</span>
                    <span className="text-genie-text-secondary">{item.card.customer_name}</span>
                    <PriorityPill status={projection.status} />
                  </button>
                  {waiting.map((p) => {
                    const blocker = scheduleBlocker(p);
                    const canSchedule = access.canManageJobCards && !blocker;
                    return (
                      <div key={p.id} className="flex flex-col gap-1">
                        <span className="text-xs">
                          {p.description}
                          {missingEstimate(p) ? <span className="text-genie-warning-fg"> · no estimate</span> : ` · ${p.estimated_hours} h`}
                          {p.technician_id && ` · ${techName(p.technician_id)}`}
                          {blocker && <span className="text-genie-warning-fg"> · {blocker} Open the job card to do it.</span>}
                        </span>
                        {canSchedule && (
                          <SchedulePanel
                            problem={p}
                            card={item.card}
                            stageLogs={item.stageLogs}
                            technicians={technicians.filter((t) => t.service_type_ids.includes(item.card.service_type_id))}
                            calendar={calendarFor(calendars, item.card.branch_id)}
                            editable
                            busy={busy}
                            run={run}
                            api={api}
                          />
                        )}
                      </div>
                    );
                  })}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
