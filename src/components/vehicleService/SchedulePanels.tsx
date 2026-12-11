import React, { useEffect, useState } from 'react';
import type { JobCard, Problem, ServiceStage, ShopCalendar, StageLog, Technician, VehicleServiceApi } from '../../lib/vehicleService/index.ts';
import { PLAN_WARNING_LABEL, earliestStart, formatMinutes, missingEstimate, nextFreeSlot, plannedEnd, planWarnings, remainingMinutes, scheduleBlocker } from '../../lib/vehicleService/index.ts';
import { ErrorBox, Field, KindNotice, LinkButton, errorText, field, formatDateTime, fromLocalInput, toLocalInput } from './ui.tsx';

type Run = (action: () => Promise<unknown>) => Promise<boolean>;

const SCHEDULE_PHASES = ['planning', 'scheduled', 'in_service'];

/**
 * Schedule a problem (KAN-93): technician + planned start; the end follows from the remaining
 * estimate in shop working time. Scheduling every approved problem moves the job card to Scheduled.
 */
export function SchedulePanel({
  problem,
  card,
  stageLogs,
  technicians,
  calendar,
  editable,
  busy,
  run,
  api,
}: {
  problem: Problem;
  card: JobCard;
  stageLogs: StageLog[];
  technicians: Technician[];
  calendar: ShopCalendar | null;
  editable: boolean;
  busy: boolean;
  run: Run;
  api: VehicleServiceApi;
}) {
  const [editing, setEditing] = useState(false);
  const [technician, setTechnician] = useState(problem.technician_id ?? '');
  const [start, setStart] = useState(toLocalInput(problem.planned_start_at));
  const [error, setError] = useState<string | null>(null);
  const [finding, setFinding] = useState(false);
  useEffect(() => {
    setTechnician(problem.technician_id ?? '');
    setStart(toLocalInput(problem.planned_start_at));
  }, [problem.technician_id, problem.planned_start_at]);

  if (problem.approval !== 'approved' || problem.status !== 'open' || card.status !== 'open' || !SCHEDULE_PHASES.includes(card.phase)) return null;

  const now = Date.now();
  const remaining = remainingMinutes(problem, stageLogs, now);
  const earliest = earliestStart(problem);
  const startMs = start ? Date.parse(fromLocalInput(start) ?? '') : NaN;
  const endMs = Number.isNaN(startMs) ? null : plannedEnd(calendar, startMs, remaining);
  const techName = (id: string | null | undefined) => technicians.find((t) => t.id === id)?.name ?? 'Not assigned';
  const blocker = scheduleBlocker(problem);
  const scheduled = Boolean(problem.planned_start_at);

  const findSlot = async () => {
    if (!technician) return setError('Pick the technician first.');
    setFinding(true);
    try {
      const plans = await api.listTechnicianPlans(technician);
      const slot = nextFreeSlot(calendar, plans, problem.id, earliest, Date.now());
      if (slot === null) setError('No working time found in the shop calendar.');
      else {
        setStart(toLocalInput(new Date(slot).toISOString()));
        setError(null);
      }
    } catch (e) {
      setError(errorText(e));
    } finally {
      setFinding(false);
    }
  };

  const save = async () => {
    const iso = fromLocalInput(start);
    if (!technician || !iso || endMs === null) return setError('Pick the technician and the planned start.');
    if (earliest !== null && Date.parse(iso) < earliest) return setError(`This work can start from ${formatDateTime(new Date(earliest).toISOString())} (spares or vendor date).`);
    setError(null);
    const ok = await run(() => api.scheduleProblem(problem.id, technician, iso, new Date(endMs).toISOString()));
    if (ok) setEditing(false);
  };

  const warnings = scheduled ? planWarnings({ problem, card }, []) : [];
  const box = 'flex flex-col gap-2 rounded-md border border-genie-border p-3 text-sm';

  if (scheduled && !editing) {
    return (
      <div className={box}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span>
            <span className="font-medium">Scheduled:</span> {techName(problem.technician_id)} · {formatDateTime(problem.planned_start_at)} → {formatDateTime(problem.planned_end_at)}
          </span>
          {editable && (
            <span className="flex gap-3">
              <LinkButton onClick={() => setEditing(true)} disabled={busy}>
                Change
              </LinkButton>
              <LinkButton onClick={() => run(() => api.unscheduleProblem(problem.id))} disabled={busy}>
                Unschedule
              </LinkButton>
            </span>
          )}
        </div>
        {warnings.map((w) => (
          <span key={w} className="text-genie-danger-fg">
            ⚠ {PLAN_WARNING_LABEL[w]}
          </span>
        ))}
      </div>
    );
  }

  if (!editable) return scheduled ? null : <p className="text-xs text-genie-text-secondary">Not scheduled yet.</p>;
  if (blocker) return <p className="text-xs text-genie-text-secondary">Not ready to schedule: {blocker}</p>;
  if (!scheduled && !editing)
    return (
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <span className="text-genie-warning-fg">Not scheduled yet</span>
        <LinkButton onClick={() => setEditing(true)} disabled={busy}>
          Schedule
        </LinkButton>
      </div>
    );

  return (
    <div className={box}>
      <div className="flex flex-wrap items-end gap-3">
        <Field label="Technician">
          <select className={field} value={technician} onChange={(e) => setTechnician(e.target.value)} disabled={busy}>
            <option value="">Pick…</option>
            {technicians.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Planned start">
          <input className={field} type="datetime-local" value={start} onChange={(e) => setStart(e.target.value)} disabled={busy} />
        </Field>
        <LinkButton onClick={findSlot} disabled={busy || finding}>
          {finding ? 'Looking…' : 'Next free slot'}
        </LinkButton>
        <button type="button" className="genie-btn-primary" disabled={busy || !technician || !start} onClick={save}>
          Schedule
        </button>
        <LinkButton onClick={() => setEditing(false)} disabled={busy}>
          Cancel
        </LinkButton>
      </div>
      {missingEstimate(problem) && (
        // KAN-104: without an estimate the slot has no length and the day board can't show the load.
        <KindNotice title="No estimate on this problem" next="Next: set the estimated hours on the job card’s Problems tab, then schedule.">
          The slot would be 0 min long, so the technician’s day would look free.
        </KindNotice>
      )}
      <p className="text-xs text-genie-text-secondary">
        {formatMinutes(remaining)} remaining of the estimate{problem.estimated_hours ? '' : ' (no estimate set)'}
        {endMs !== null && ` · ends ${formatDateTime(new Date(endMs).toISOString())}`}
        {calendar ? ' in shop working hours' : ''}
        {earliest !== null && ` · not before ${formatDateTime(new Date(earliest).toISOString())} (spares or vendor)`}
      </p>
      <ErrorBox message={error} />
    </div>
  );
}

/**
 * The inspection of a job card (KAN-110): who does it and when. The end follows from the inspection
 * stage's standard time in shop working hours; the technician runs it on My work.
 */
export function InspectionAssignPanel({
  card,
  stage,
  technicians,
  calendar,
  editable,
  busy,
  run,
  api,
}: {
  card: JobCard;
  stage: ServiceStage | null;
  technicians: Technician[];
  calendar: ShopCalendar | null;
  editable: boolean;
  busy: boolean;
  run: Run;
  api: VehicleServiceApi;
}) {
  const [editing, setEditing] = useState(false);
  const [technician, setTechnician] = useState(card.inspection_technician_id ?? '');
  const [start, setStart] = useState(toLocalInput(card.inspection_planned_start_at));
  const [error, setError] = useState<string | null>(null);
  const [finding, setFinding] = useState(false);
  useEffect(() => {
    setTechnician(card.inspection_technician_id ?? '');
    setStart(toLocalInput(card.inspection_planned_start_at));
  }, [card.inspection_technician_id, card.inspection_planned_start_at]);

  const techName = (id: string | null | undefined) => technicians.find((t) => t.id === id)?.name ?? 'a technician';
  const box = 'flex flex-col gap-2 rounded-genie-md border border-genie-border p-3 text-sm leading-[1.4]';
  const minutes = Number(stage?.standard_minutes ?? 0);
  const startMs = start ? Date.parse(fromLocalInput(start) ?? '') : NaN;
  const endMs = Number.isNaN(startMs) ? null : plannedEnd(calendar, startMs, minutes);

  if (card.inspection_done_at)
    return (
      <div className={box}>
        <span>
          <span className="font-semibold">Inspected by {techName(card.inspection_technician_id)}</span> · finished {formatDateTime(card.inspection_done_at)}
        </span>
      </div>
    );
  const canAssign = editable && card.status === 'open' && card.phase === 'inspection';
  if (!canAssign)
    return card.inspection_technician_id ? (
      <div className={box}>
        <span>
          Inspection assigned to {techName(card.inspection_technician_id)}
          {card.phase !== 'inspection' ? ' · not finished on My work before the job card moved on' : ''}
        </span>
      </div>
    ) : null;

  const findSlot = async () => {
    if (!technician) return setError('Choose the technician first.');
    setFinding(true);
    try {
      const plans = await api.listTechnicianPlans(technician);
      const slot = nextFreeSlot(calendar, plans, card.id, null, Date.now());
      if (slot === null) setError('No working time found in the shop calendar.');
      else {
        setStart(toLocalInput(new Date(slot).toISOString()));
        setError(null);
      }
    } catch (e) {
      setError(errorText(e));
    } finally {
      setFinding(false);
    }
  };
  const save = async () => {
    if (!technician) return setError('Choose the technician.');
    const iso = start ? fromLocalInput(start) : null;
    setError(null);
    const ok = await run(() => api.assignInspection(card.id, technician, iso, iso && endMs !== null ? new Date(endMs).toISOString() : null));
    if (ok) setEditing(false);
  };

  if (card.inspection_technician_id && !editing)
    return (
      <div className={box}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span>
            <span className="font-semibold">Inspection: {techName(card.inspection_technician_id)}</span>
            {card.inspection_planned_start_at
              ? ` · ${formatDateTime(card.inspection_planned_start_at)} → ${formatDateTime(card.inspection_planned_end_at)}`
              : ' · not planned (shows on My work today)'}
          </span>
          <span className="flex gap-3">
            <LinkButton onClick={() => setEditing(true)} disabled={busy}>
              Change
            </LinkButton>
            <LinkButton onClick={() => run(() => api.assignInspection(card.id, null, null, null))} disabled={busy}>
              Clear
            </LinkButton>
          </span>
        </div>
        <span className="text-xs text-genie-text-secondary">The technician does the checks on My work and finishes the inspection there.</span>
      </div>
    );

  if (!editing)
    return (
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <span className="text-genie-text-secondary">No technician for the inspection yet.</span>
        <LinkButton onClick={() => setEditing(true)} disabled={busy}>
          Assign a technician
        </LinkButton>
      </div>
    );

  return (
    <div className={box}>
      <div className="flex flex-wrap items-end gap-3">
        <Field label="Choose the technician">
          <select className={field} value={technician} onChange={(e) => setTechnician(e.target.value)} disabled={busy}>
            <option value="">Choose…</option>
            {technicians.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Set the planned start (if any)">
          <input className={field} type="datetime-local" value={start} onChange={(e) => setStart(e.target.value)} disabled={busy} />
        </Field>
        <LinkButton onClick={findSlot} disabled={busy || finding}>
          {finding ? 'Looking…' : 'Next free slot'}
        </LinkButton>
        <button type="button" className="genie-btn-secondary" disabled={busy || !technician} onClick={save}>
          Assign
        </button>
        <LinkButton onClick={() => setEditing(false)} disabled={busy}>
          Cancel
        </LinkButton>
      </div>
      {!stage && (
        <KindNotice title="No inspection stage set up" next="Next: mark the inspection stage of this service type in Service set-up → Stages.">
          The technician can’t start the inspection on My work without it.
        </KindNotice>
      )}
      {stage && !minutes && (
        <KindNotice title="The inspection stage has no standard time" next="Next: set its standard minutes in Service set-up → Stages.">
          A planned slot would be 0 min long, so the technician’s day would look free.
        </KindNotice>
      )}
      <p className="text-xs text-genie-text-secondary">
        {minutes ? `Usually ${formatMinutes(minutes)}` : 'No standard time'}
        {endMs !== null && ` · ends ${formatDateTime(new Date(endMs).toISOString())}`}
        {calendar ? ' in shop working hours' : ''}
        {' · without a planned start it shows on My work today.'}
      </p>
      <ErrorBox message={error} />
    </div>
  );
}
