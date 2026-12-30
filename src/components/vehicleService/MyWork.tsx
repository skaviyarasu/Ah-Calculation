import React, { useCallback, useEffect, useMemo, useState } from 'react';
import type { AddMySpareResult, BoardItem, ComponentSpare, DeviationReason, HiddenRunning, MyJob, MyPendingAction, NextAction, ServiceStage, ServiceType, ShopCalendar, Spare, Technician, VehicleServiceAccess, VehicleServiceApi } from '../../lib/vehicleService/index.ts';
import { VISIT_KIND_LABEL, calendarFor, fieldVisitOpen, formatMinutes, inspectionStage, myHiddenRunning, myInspections, myJobs, nextAction, plannedStartOf, priceListFor, remainingMinutes, technicianStages, unitLabel } from '../../lib/vehicleService/index.ts';
import { loadErrorText, readWithRetry, unsavedText } from '../../lib/connection.ts';
import { MySpares } from './MySpares.tsx';
import { InspectionTile, PendingActionsTile } from './MyInspection.tsx';
import { FieldVisitTile } from './FieldVisit.tsx';
import mascot from '../../assets/genie/mascot.png';
import mascotMask from '../../assets/genie/mascot-bust-mask.svg';
import { ErrorBox, KindNotice, KindNoticeButton, errorText } from './ui.tsx';
import { MySkills } from './TechnicianSkills.tsx';
import { MyTime } from './MyTime.tsx';

export interface MyWorkProps {
  api: VehicleServiceApi;
  access: VehicleServiceAccess;
}

const REFRESH_MS = 60_000;
const STRIP_MS = 4_000;
const time = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '');
const vehicleText = (job: MyJob) => job.card.vehicle?.reg_no ?? job.card.vehicle?.chassis_no ?? (job.card.unit ? unitLabel(job.card.unit) : null);

/**
 * My work (KAN-106): the technician's jobs for today on their phone, with one next action each
 * (TPS standard work) and a call for help (andon). Phone first, per the Figma phone standard.
 */
export default function MyWork({ api, access }: MyWorkProps) {
  const [me, setMe] = useState<Technician | null | undefined>(undefined);
  const [items, setItems] = useState<BoardItem[]>([]);
  const [stages, setStages] = useState<ServiceStage[]>([]);
  const [calendars, setCalendars] = useState<ShopCalendar[]>([]);
  const [reasons, setReasons] = useState<DeviationReason[]>([]);
  const [now, setNow] = useState(() => Date.now());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [strip, setStrip] = useState<string | null>(null);
  const [doneToday, setDoneToday] = useState<string[]>([]);
  // KAN-123: spares picked at repair (service types with spares_at_repair).
  const [serviceTypes, setServiceTypes] = useState<ServiceType[]>([]);
  const [priceList, setPriceList] = useState<ComponentSpare[]>([]);
  const [spares, setSpares] = useState<Spare[]>([]);
  // KAN-125: check actions I started and have not finished (e.g. a battery on charge).
  const [pendingActions, setPendingActions] = useState<MyPendingAction[]>([]);

  // The profile could not be read: not the same as "not linked" (me === null).
  const [loadFailed, setLoadFailed] = useState(false);
  const [loadAgain, setLoadAgain] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setLoadFailed(false);
    setError(null);
    readWithRetry(() => Promise.all([api.myTechnicianId(), api.listTechnicians(false), api.listStages(false), api.listShopCalendars(), api.listDeviationReasons(false)]), errorText)
      .then(([id, techs, st, sc, dr]) => {
        if (cancelled) return;
        setMe(id ? (techs.find((t) => t.id === id) ?? null) : null);
        setStages(st);
        setCalendars(sc);
        setReasons(dr);
      })
      .catch((e) => {
        if (cancelled) return;
        setLoadFailed(true);
        setError(loadErrorText(errorText(e)));
      });
    return () => {
      cancelled = true;
    };
  }, [api, loadAgain]);

  // After a failed load: load again by itself when the phone is back online or the app is opened again.
  useEffect(() => {
    if (!loadFailed) return undefined;
    const again = () => {
      if (document.visibilityState === 'visible') setLoadAgain((n) => n + 1);
    };
    window.addEventListener('online', again);
    document.addEventListener('visibilitychange', again);
    return () => {
      window.removeEventListener('online', again);
      document.removeEventListener('visibilitychange', again);
    };
  }, [loadFailed]);

  const load = useCallback(async () => {
    try {
      const board = await readWithRetry(() => api.listMyBoard(), errorText); // KAN-121: only my job cards, no customer details
      setItems(board);
      // KAN-123: spares on my job cards, for the spares fitted and the customer's limit.
      setSpares(board.length ? await api.listMySpares(board.map((b) => b.card.id)) : []);
      setPendingActions(me ? await api.listMyPendingActions(me.id) : []);
      setNow(Date.now());
      setError(null);
    } catch (e) {
      setError(loadErrorText(errorText(e)));
    }
  }, [api, me]);

  // KAN-123: which service types let technicians fit spares, and their price list.
  useEffect(() => {
    if (!me) return;
    Promise.all([api.listServiceTypes(false), api.listComponentSpares(false)])
      .then(([st, pl]) => {
        setServiceTypes(st);
        setPriceList(pl);
      })
      .catch((e) => setError(loadErrorText(errorText(e))));
  }, [api, me]);

  useEffect(() => {
    if (!me) return undefined;
    load();
    const timer = window.setInterval(load, REFRESH_MS);
    return () => window.clearInterval(timer);
  }, [load, me]);

  useEffect(() => {
    if (!strip) return undefined;
    const timer = window.setTimeout(() => setStrip(null), STRIP_MS);
    return () => window.clearTimeout(timer);
  }, [strip]);

  const jobs = useMemo(() => (me ? myJobs(items, me.id, calendars, now) : []), [items, me, calendars, now]);
  const inspections = useMemo(() => (me ? myInspections(items, me.id, calendars, stages, now) : []), [items, me, calendars, stages, now]);
  /** Actions on a card whose inspection is still mine to do are answered in the inspection tile. */
  const actionsAfterInspection = useMemo(() => pendingActions.filter((a) => !inspections.some((i) => i.card.id === a.card.id)), [pendingActions, inspections]);
  /** KAN-127: my field visits still on (not picked up): where to go, the carry list and the pick-up. */
  const fieldVisits = useMemo(() => items.filter((b) => fieldVisitOpen(b.card)), [items]);
  const runningJob = jobs.find((j) => j.running) ?? null;
  const runningInspection = inspections.find((i) => i.running) ?? null;
  /** KAN-230: running stages no tile shows (e.g. started from the job card on a problem not assigned to me). */
  const hiddenRunning = useMemo(() => {
    if (!me) return [];
    const shown = new Set<string>([...jobs, ...inspections].flatMap((x) => (x.running ? [x.running.id] : [])));
    return myHiddenRunning(items, me.id, shown, calendars, now);
  }, [items, me, jobs, inspections, calendars, now]);
  const hiddenCard = hiddenRunning[0]?.card ?? null;
  /** Jobs and inspections in one order (KAN-110): running first, then by planned start. */
  const work = useMemo(
    () =>
      [...jobs.map((job) => ({ key: job.problem.id, job, inspection: null })), ...inspections.map((inspection) => ({ key: `insp-${inspection.card.id}`, job: null, inspection }))].sort(
        (a, b) =>
          Number(Boolean((b.job ?? b.inspection)?.running)) - Number(Boolean((a.job ?? a.inspection)?.running)) ||
          plannedStartOf((a.job ?? a.inspection)!) - plannedStartOf((b.job ?? b.inspection)!),
      ),
    [jobs, inspections],
  );

  const act = async (action: () => Promise<unknown>, done?: string) => {
    setBusy(true);
    try {
      await action();
      if (done) setStrip(done);
      await load();
      return true;
    } catch (e) {
      setError(unsavedText(errorText(e)));
      return false;
    } finally {
      setBusy(false);
    }
  };

  /** KAN-123: fits a spare; a refusal over the limit is shown in the tile, not as an error. */
  const addSpare = async (job: MyJob, priceItemId: string, quantity: number): Promise<AddMySpareResult | null> => {
    setBusy(true);
    try {
      const result = await api.addMySpare(job.problem.id, priceItemId, quantity);
      if (result.added) setStrip(`Spare added · ${job.card.job_card_no}`);
      await load();
      return result;
    } catch (e) {
      setError(unsavedText(errorText(e)));
      return null;
    } finally {
      setBusy(false);
    }
  };
  const sparesAtRepair = (job: MyJob) =>
    serviceTypes.some((s) => s.id === job.card.service_type_id && s.spares_at_repair) &&
    job.problem.approval === 'approved' &&
    job.problem.status === 'open' &&
    job.card.phase !== 'inspection' &&
    job.card.phase !== 'quotation';

  if (me === undefined && loadFailed)
    return (
      <div role="alert" className="mx-auto flex max-w-md flex-col gap-4">
        <ErrorBox message={error} />
        <p className="text-sm text-genie-text-secondary">Your work is not loaded yet.</p>
        <div>
          <button type="button" className="genie-btn-secondary" onClick={() => setLoadAgain((n) => n + 1)}>
            Try again
          </button>
        </div>
      </div>
    );

  if (me === undefined) return <p className="text-sm text-genie-text-secondary">Loading your work…</p>;

  if (me === null)
    return (
      <div className="mx-auto flex max-w-md flex-col gap-4">
        <ErrorBox message={error} />
        <KindNotice title="Your login is not linked to a technician yet" next="Next: ask the admin to link your login in Service set-up → Technicians.">
          My work shows the jobs planned for you once your login is linked.
        </KindNotice>
      </div>
    );

  return (
    <div className="mx-auto flex w-full max-w-md flex-col gap-4">
      <div>
        <p className="text-xs font-semibold uppercase leading-[1.4] text-genie-text-secondary">My work · {new Date(now).toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'short' })}</p>
        <h3 className="text-[22px] font-semibold leading-[1.4] text-genie-text">Hello, {me.name}</h3>
        <p className="text-sm leading-[1.4] text-genie-text-secondary">
          {work.length === 0 ? 'Nothing left for you today.' : `${work.length} job${work.length === 1 ? '' : 's'} to do, in this order.`}
        </p>
      </div>

      {strip && (
        // Figma "Job done strip" (378:75): needs no tap, fades after a few seconds.
        <div role="status" className="flex items-center gap-2 rounded-[12px] bg-genie-success-bg px-4 py-3 font-semibold leading-[1.4] text-genie-success-fg">
          <span className="text-base">✓</span>
          <span className="min-w-0 flex-1 text-sm">{strip}</span>
        </div>
      )}
      <ErrorBox message={error} />

      {hiddenRunning.map((h) => (
        <RunningTile
          key={h.log.id}
          hidden={h}
          stage={stages.find((s) => s.id === h.log.stage_id) ?? null}
          now={now}
          busy={busy}
          canAct={access.canRecordOwnWork}
          onStop={() => act(() => api.finishMyStage(h.log.id), `${stages.find((s) => s.id === h.log.stage_id)?.name ?? 'Stage'} stopped · ${h.card.job_card_no}`)}
        />
      ))}

      <PendingActionsTile actions={access.canRecordOwnWork ? actionsAfterInspection : []} busy={busy} act={act} api={api} />

      {fieldVisits.map((b) => (
        <FieldVisitTile key={`field-${b.card.id}`} card={b.card} carryItems={b.carryItems ?? []} canAct={access.canRecordOwnWork} busy={busy} act={act} api={api} />
      ))}

      {work.length === 0 ? (
        <DoneMoment name={me.name} doneToday={doneToday} />
      ) : (
        work.map(({ key, job, inspection }, i) =>
          inspection ? (
            <InspectionTile
              key={key}
              inspection={inspection}
              stage={inspectionStage(stages, inspection.card.service_type_id)}
              main={i === 0}
              otherRunning={runningJob ? runningJob.card.job_card_no : runningInspection && runningInspection !== inspection ? runningInspection.card.job_card_no : hiddenCard?.job_card_no ?? null}
              now={now}
              busy={busy}
              canAct={access.canRecordOwnWork}
              api={api}
              act={act}
            />
          ) : job && (
          <JobTile
            key={key}
            job={job}
            action={nextAction(job, stages)}
            stages={technicianStages(stages, job.card.service_type_id)}
            main={i === 0}
            otherRunning={runningJob && runningJob !== job ? runningJob : runningInspection ? { card: runningInspection.card } : hiddenCard ? { card: hiddenCard } : null}
            reasons={reasons.filter((r) => r.active)}
            item={items.find((x) => x.card.id === job.card.id) ?? null}
            now={now}
            busy={busy}
            canAct={access.canRecordOwnWork}
            onStart={(stage) => act(() => api.startMyStage(job.problem.id, stage.id), `${stage.name} started · ${job.card.job_card_no}`)}
            onFinish={(stage, logId) => act(() => api.finishMyStage(logId), `${stage?.name ?? 'Stage'} finished · ${job.card.job_card_no}`)}
            onFixed={(status) =>
              act(
                () => api.setMyProblemStatus(job.problem.id, status),
                status === 'fixed' ? `${job.problem.description} fixed · ${job.card.job_card_no}` : `${job.problem.description} marked not fixed · ${job.card.job_card_no}`,
              ).then((ok) => ok && setDoneToday((d) => [...d, job.problem.description]))
            }
            onHelp={(reasonId) => act(() => api.raiseAndon(job.card.id, job.problem.id, reasonId, null), `Help called for ${job.card.job_card_no} · your advisor sees it on the andon board`)}
            spares={
              access.canRecordOwnWork && sparesAtRepair(job) ? (
                <MySpares
                  problemId={job.problem.id}
                  limit={job.card.spares_limit ?? null}
                  priceList={priceListFor(priceList, job.card.service_type_id, job.card.unit?.kind)}
                  cardSpares={spares.filter((s) => s.job_card_id === job.card.id)}
                  busy={busy}
                  onAdd={(itemId, quantity) => addSpare(job, itemId, quantity)}
                  onRemove={(id) => act(() => api.removeMySpare(id), `Spare removed · ${job.card.job_card_no}`)}
                />
              ) : null
            }
          />
          ),
        )
      )}

      <MyTime
        api={api}
        technicianId={me.id}
        calendar={calendarFor(calendars, me.branch_id)}
        runningJob={runningJob?.card.job_card_no ?? runningInspection?.card.job_card_no ?? hiddenCard?.job_card_no ?? null}
        now={now}
        busy={busy}
        canAct={access.canRecordOwnWork}
        act={act}
      />
      <MySkills api={api} technicianId={me.id} />
    </div>
  );
}

function JobTile({
  job,
  action,
  stages,
  main,
  otherRunning,
  reasons,
  item,
  now,
  busy,
  canAct,
  onStart,
  onFinish,
  onFixed,
  onHelp,
  spares,
}: {
  job: MyJob;
  action: NextAction;
  stages: ServiceStage[];
  main: boolean;
  /** Other running work (a job or an inspection), by its job card. */
  otherRunning: Pick<MyJob, 'card'> | null;
  reasons: DeviationReason[];
  item: BoardItem | null;
  now: number;
  busy: boolean;
  canAct: boolean;
  onStart: (stage: ServiceStage) => void;
  onFinish: (stage: ServiceStage | null, logId: string) => void;
  onFixed: (status: 'fixed' | 'not_fixed') => void;
  onHelp: (reasonId: string) => void;
  /** KAN-123: the spares panel, when the technician fits spares on this job. */
  spares: React.ReactNode;
}) {
  const [helping, setHelping] = useState(false);
  const [notFixing, setNotFixing] = useState(false);
  const { card, problem, logs } = job;
  const vehicle = vehicleText(job);
  const left = remainingMinutes(problem, logs, now);
  const finished = new Set(logs.filter((l) => l.ended_at).map((l) => l.stage_id));
  const openCall = item?.openCalls.find((c) => c.problem_id === problem.id || c.problem_id === null) ?? null;
  // One main (navy) button on the screen: the first job's. The rest are secondary (Figma rule 1).
  const button = main ? 'genie-btn-tap-primary' : 'genie-btn-tap-secondary';

  return (
    <section className="flex flex-col gap-3 rounded-[16px] border border-genie-border bg-genie-surface p-4">
      <div className="flex flex-col gap-1 leading-[1.4]">
        <p className="text-xs font-semibold text-genie-text-secondary">
          {card.job_card_no}
          {vehicle && ` · ${vehicle}`}
          {card.vehicle?.make_model && ` · ${card.vehicle.make_model}`}
          {card.visit_kind && ` · ${VISIT_KIND_LABEL[card.visit_kind]}`}
        </p>
        <p className="text-lg font-semibold text-genie-text">{problem.description}</p>
        <p className="text-sm text-genie-text-secondary">
          {problem.planned_start_at && `Planned ${time(problem.planned_start_at)}–${time(problem.planned_end_at)}`}
          {problem.estimated_hours ? (left > 0 ? ` · ${formatMinutes(left)} left of the estimate` : ' · estimate used up') : ''}
        </p>
        <div className="flex flex-wrap gap-2 pt-1">
          {job.carriedOver && <span className="genie-pill border-genie-warning-border bg-genie-warning-bg text-genie-warning-fg">From an earlier day</span>}
          {openCall && <span className="genie-pill border-genie-info-border bg-genie-info-bg text-genie-info-fg">Help called · {openCall.acknowledged_at ? 'someone is coming' : 'waiting'}</span>}
        </div>
      </div>

      {stages.length > 0 && (
        <ol className="flex flex-wrap gap-2 text-xs leading-[1.4]" aria-label="Stages">
          {stages.map((s) => {
            const running = job.running?.stage_id === s.id;
            const done = finished.has(s.id) && !running;
            return (
              <li
                key={s.id}
                className={`genie-pill ${
                  running
                    ? 'border-genie-info-border bg-genie-info-bg text-genie-info-fg'
                    : done
                      ? 'border-genie-success-border bg-genie-success-bg text-genie-success-fg'
                      : 'border-genie-border text-genie-text-secondary'
                }`}
              >
                {done ? '✓ ' : ''}
                {s.name}
                {running ? ' · now' : ''}
              </li>
            );
          })}
        </ol>
      )}

      {action.kind === 'blocked' && (
        <KindNotice title={action.reason} next="Next: your service advisor sorts this out; call for help if it holds you up.">
          This job can’t start yet.
        </KindNotice>
      )}
      {action.kind === 'no_stages' && (
        <KindNotice title="No technician stages set up" next="Next: ask the admin to mark the work stages as technician stages in Service set-up.">
          Stages record how long the work takes.
        </KindNotice>
      )}

      {canAct && action.kind === 'finish' && (
        <>
          <p className="text-sm text-genie-info-fg">
            {action.stage?.name ?? 'Stage'} running since {time(action.log.started_at)} ({formatMinutes(Math.max(0, Math.round((now - Date.parse(action.log.started_at)) / 60000)))})
          </p>
          <button type="button" className={button} disabled={busy} onClick={() => onFinish(action.stage, action.log.id)}>
            Finish {action.stage?.name ?? 'stage'}
          </button>
        </>
      )}
      {canAct && action.kind === 'start' && (
        <>
          {otherRunning && <p className="text-xs text-genie-text-secondary">Finish {otherRunning.card.job_card_no} first: one job at a time.</p>}
          <button type="button" className={button} disabled={busy || Boolean(otherRunning)} onClick={() => onStart(action.stage)}>
            Start {action.stage.name}
          </button>
        </>
      )}
      {spares}

      {canAct && action.kind === 'fix' && !notFixing && (
        <>
          <button type="button" className="genie-btn-tap-success" disabled={busy} onClick={() => onFixed('fixed')}>
            ✓ Mark fixed
          </button>
          <button type="button" className="genie-btn-tap-secondary" disabled={busy} onClick={() => setNotFixing(true)}>
            Could not fix
          </button>
        </>
      )}
      {notFixing && (
        <KindNotice
          title="Mark as not fixed?"
          next="Next: your service advisor tells the customer and plans what to do."
          actions={
            <>
              <KindNoticeButton disabled={busy} onClick={() => onFixed('not_fixed')}>
                Not fixed
              </KindNoticeButton>
              <KindNoticeButton disabled={busy} onClick={() => setNotFixing(false)}>
                Back
              </KindNoticeButton>
            </>
          }
        >
          Use this when the work could not be done.
        </KindNotice>
      )}

      {!helping ? (
        <button type="button" className="self-start py-2 text-sm font-semibold text-genie-primary underline-offset-2 hover:underline disabled:opacity-40" disabled={busy} onClick={() => setHelping(true)}>
          Call for help
        </button>
      ) : (
        <div className="flex flex-col gap-2 rounded-genie-md border border-genie-border bg-genie-muted p-3">
          <p className="text-sm font-semibold text-genie-text">What do you need help with?</p>
          {reasons.length === 0 ? (
            <p className="text-xs text-genie-text-secondary">No reasons set up yet; tell your service advisor.</p>
          ) : (
            <div className="grid grid-cols-2 gap-2">
              {reasons.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  className="genie-choice"
                  disabled={busy}
                  onClick={() => {
                    setHelping(false);
                    onHelp(r.id);
                  }}
                >
                  {r.name}
                </button>
              ))}
            </div>
          )}
          <button type="button" className="self-start py-2 text-sm text-genie-text-secondary underline-offset-2 hover:underline" onClick={() => setHelping(false)}>
            Cancel
          </button>
        </div>
      )}
    </section>
  );
}

/** Figma "Done moment" (373:84): thanks by name and what was done. Mascot bust: success and empty states. */
/** KAN-230: a running stage of mine that no job tile shows, so it can always be stopped. */
function RunningTile({ hidden, stage, now, busy, canAct, onStop }: { hidden: HiddenRunning; stage: ServiceStage | null; now: number; busy: boolean; canAct: boolean; onStop: () => void }) {
  const { card, log, problem, fromEarlierDay } = hidden;
  const minutes = Math.max(0, Math.round((now - Date.parse(log.started_at)) / 60000));
  const started = new Date(log.started_at).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  const open = card.status === 'open';
  return (
    <section className="flex flex-col gap-3 rounded-[16px] border-2 border-genie-info-border bg-genie-surface p-4">
      <p className="text-xs font-semibold uppercase leading-[1.4] text-genie-info-fg">Running · {card.job_card_no}</p>
      <p className="text-lg font-semibold leading-[1.4] text-genie-text">
        {stage?.name ?? 'Stage'}
        {problem ? ` · ${problem.description}` : ''}
      </p>
      <p className="text-sm leading-[1.4] text-genie-text-secondary">
        Started {started} · {formatMinutes(minutes)}
      </p>
      {fromEarlierDay ? (
        <KindNotice title="Started on an earlier day" next="Next: if the work ended earlier, ask your supervisor to set the real end time on the job card's time log. Stop it here only if you are still working on it now.">
          Stopping now records all the time since {started}.
        </KindNotice>
      ) : null}
      {open ? (
        <button type="button" className="genie-btn-secondary w-full" disabled={busy || !canAct} onClick={onStop}>
          Stop {stage?.name ?? 'stage'}
        </button>
      ) : (
        <p className="text-sm text-genie-text">The job card is no longer open: ask your supervisor to stop it on the job card&apos;s time log.</p>
      )}
      <p className="text-xs leading-[1.4] text-genie-text-secondary">Only one job runs at a time: stop this one before starting another.</p>
    </section>
  );
}

function DoneMoment({ name, doneToday }: { name: string; doneToday: string[] }) {
  return (
    <section className="flex flex-col items-center gap-3 rounded-[16px] border border-genie-success-border bg-genie-success-bg p-6 text-center leading-[1.4]">
      <div
        className="relative h-[70.8px] w-[96px] shrink-0 overflow-hidden"
        style={{ maskImage: `url("${mascotMask}")`, WebkitMaskImage: `url("${mascotMask}")`, maskSize: '96px 70.8px', WebkitMaskSize: '96px 70.8px', maskRepeat: 'no-repeat' }}
        aria-hidden="true"
      >
        <img alt="" src={mascot} className="absolute left-0 top-0 h-[250%] w-full max-w-none" />
      </div>
      {doneToday.length > 0 ? (
        <>
          <p className="text-[22px] font-semibold text-genie-text">Well done, {name}</p>
          <p className="text-sm text-genie-text">{doneToday.join(' · ')}</p>
          <p className="text-base font-semibold text-genie-success-fg">All your jobs for today are done</p>
        </>
      ) : (
        <>
          <p className="text-[22px] font-semibold text-genie-text">Nothing planned for you right now</p>
          <p className="text-sm text-genie-text">Ask your service advisor for the next job.</p>
        </>
      )}
    </section>
  );
}
