import React, { useCallback, useEffect, useMemo, useState } from 'react';
import type { Pack, Stage, StageStat } from '../../lib/production/index.ts';
import {
  bottleneck,
  fifo,
  formatKwh,
  formatMinutes,
  lineStages,
  lineTime,
  longestQueue,
  modelLabel,
  onTime,
  readySince,
  runningByPack,
  sortWorkOrders,
  stageStats,
  workOrderView,
} from '../../lib/production/index.ts';
import { outputSummary } from '../../lib/production/output.ts';
import { gapText, specTimes } from '../../lib/production/specTimes.ts';
import type { TimePair } from '../../lib/production/specTimes.ts';
import type { PlanningData } from '../../lib/materials/index.ts';
import { calendarFor, workingMinutes } from '../../lib/vehicleService/calendar.ts';
import { ConfirmButton, ErrorBox, Field, KindNotice, errorText, field } from '../vehicleService/ui.tsx';
import type { LineData, ProductionApi } from './productionParts.tsx';
import { ScanPackDialog, Tabs, orderLabel, showDate, timeTone } from './productionParts.tsx';
import WorkOrders from './WorkOrders.tsx';

/**
 * KAN-231: Production line (tactical, PR-MFG-01). The team starts and finishes each pack at each stage, oldest
 * first; the production admin opens work orders with the date promised to the customer. Tabs:
 * Line (the packs at one stage), Work orders (forecast against the promise), Bottleneck (time per stage), Set-up.
 */
export type Tab = 'line' | 'output' | 'orders' | 'flow' | 'times' | 'setup';
const TAB_KEY = 'genie.production.tab';
const STAGE_KEY = 'genie.production.stage';
const DAY = 86400000;

const stored = (key: string) => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};
const store = (key: string, value: string) => {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* private mode: not kept */
  }
};

export default function ProductionLine({
  api,
  isAdmin,
  canRecord = true,
  canManageOrders = isAdmin,
  nowMs,
  initialTab,
}: {
  api: ProductionApi;
  /** production admin: Set-up, time corrections */
  isAdmin: boolean;
  /** start and finish packs (Production team); without it the line is read-only (KAN-255) */
  canRecord?: boolean;
  /** KAN-255: production planner or admin: new, change and cancel work orders */
  canManageOrders?: boolean;
  nowMs?: number;
  initialTab?: Tab;
}) {
  const [data, setData] = useState<LineData | null>(null);
  /** requests and materials, planner only; its own error, so the line still works without it */
  const [planning, setPlanning] = useState<PlanningData | null>(null);
  const [planningError, setPlanningError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [tab, setTabState] = useState<Tab>(() => {
    const t = initialTab ?? (stored(TAB_KEY) as Tab | null);
    return t && ['line', 'output', 'orders', 'flow', 'times', 'setup'].includes(t) && (t !== 'setup' || isAdmin) ? t : canRecord ? 'line' : 'orders';
  });
  const [ticker, setTicker] = useState(() => nowMs ?? Date.now());
  const now = nowMs ?? ticker;
  const setTab = (t: Tab) => {
    setTabState(t);
    store(TAB_KEY, t);
  };

  const reloadPlanning = useCallback(async () => {
    if (!canManageOrders) return;
    try {
      setPlanning(await api.loadPlanning());
      setPlanningError(null);
    } catch (e) {
      setPlanningError(`The requests and materials could not be loaded: ${errorText(e)}`);
    }
  }, [api, canManageOrders]);
  const reload = useCallback(async () => {
    const line = async () => {
      try {
        setData(await api.loadLine());
        setError(null);
      } catch (e) {
        setError(`The production line could not be loaded: ${errorText(e)}`);
      }
    };
    await Promise.all([line(), reloadPlanning()]);
  }, [api, reloadPlanning]);
  useEffect(() => {
    reload();
  }, [reload]);
  useEffect(() => {
    if (nowMs) return undefined;
    const t = setInterval(() => {
      setTicker(Date.now());
      // new requests from sales show without opening the page again
      if (document.visibilityState !== 'hidden') void reloadPlanning();
    }, 60000);
    return () => clearInterval(t);
  }, [nowMs, reloadPlanning]);

  const act = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await fn();
      await reload();
      return true;
    } catch (e) {
      setError(errorText(e));
      return false;
    } finally {
      setBusy(false);
    }
  };

  const calendar = useMemo(() => (data ? calendarFor(data.calendars, null) : null), [data]);
  const stats = useMemo(() => (data ? stageStats(data.stages, data.packs, data.logs, calendar, now, now - 30 * DAY) : []), [data, calendar, now]);
  const views = useMemo(
    () => (data ? sortWorkOrders(data.workOrders.map((o) => workOrderView(o, data.packs, data.logs, stats, calendar, now))) : []),
    [data, stats, calendar, now],
  );
  const late = views.filter((v) => v.outlook === 'late').length;
  const toRelease = planning?.requests.filter((r) => r.status === 'open').length ?? 0;

  if (!data)
    return (
      <div className="flex flex-col gap-4">
        <ErrorBox message={error} />
        {!error && <p className="text-sm text-genie-text-secondary">Loading the production line…</p>}
      </div>
    );

  const tabs: { id: Tab; label: string; alert?: boolean }[] = [
    { id: 'line', label: 'Line' },
    { id: 'output', label: 'Output' },
    { id: 'orders', label: `Work orders${toRelease ? ` (${toRelease} new)` : ''}${late ? ` · ${late} late` : ''}`, alert: late > 0 },
    { id: 'flow', label: 'Bottleneck' },
    { id: 'times', label: 'Times' },
    ...(isAdmin ? [{ id: 'setup' as Tab, label: 'Set-up' }] : []),
  ];

  return (
    <div className="flex flex-col gap-4">
      <Tabs label="Production" tabs={tabs} value={tab} onPick={setTab} />
      <ErrorBox message={error} />
      {tab === 'line' && <LineTab api={api} data={data} stats={stats} now={now} busy={busy} act={act} calendar={calendar} readOnly={!canRecord} />}
      {tab === 'output' && <OutputTab data={data} now={now} calendar={calendar} />}
      {tab === 'orders' && <WorkOrders api={api} data={data} planning={planning} planningError={planningError} views={views} isAdmin={isAdmin} canManage={canManageOrders} busy={busy} act={act} now={now} calendar={calendar} />}
      {tab === 'flow' && <FlowTab data={data} now={now} calendar={calendar} views={views} />}
      {tab === 'times' && <TimesTab data={data} now={now} calendar={calendar} />}
      {tab === 'setup' && isAdmin && <SetupTab api={api} data={data} stats={stats} busy={busy} act={act} />}
    </div>
  );
}

type Act = (fn: () => Promise<unknown>) => Promise<boolean>;
type Calendar = ReturnType<typeof calendarFor>;

// ---------------------------------------------------------------------------------------------
// Line: the packs at one stage, running first, then waiting oldest first.

function LineTab({ api, data, stats, now, busy, act, calendar, readOnly }: { api: ProductionApi; data: LineData; stats: StageStat[]; now: number; busy: boolean; act: Act; calendar: Calendar; readOnly?: boolean }) {
  const stages = useMemo(() => {
    const line = lineStages(data.stages);
    const dismantling = data.stages.find((s) => !s.on_line);
    return dismantling && data.packs.some((p) => p.stage_id === dismantling.id) ? [...line, dismantling] : line;
  }, [data]);
  const [stageId, setStageIdState] = useState<string>(() => {
    const s = stored(STAGE_KEY);
    return s && data.stages.some((x) => x.id === s) ? s : lineStages(data.stages)[0]?.id ?? '';
  });
  const setStageId = (id: string) => {
    setStageIdState(id);
    store(STAGE_KEY, id);
  };
  const [scanning, setScanning] = useState(false);
  const [scanned, setScanned] = useState<string | null>(null);
  const running = runningByPack(data.logs);
  const stage = data.stages.find((s) => s.id === stageId) ?? stages[0];
  const stat = stats.find((s) => s.stage.id === stage?.id);
  const here = data.packs.filter((p) => p.stage_id === stage?.id && (p.status === 'in_line' || p.status === 'dismantling'));
  const working = here.filter((p) => running.has(p.id));
  const waiting = fifo(here.filter((p) => !running.has(p.id)));

  const onPack = useCallback(
    (number: string) => {
      setScanning(false);
      const pack = data.packs.find((p) => p.number === number);
      if (!pack) return setScanned(`Pack ${number} is not on a work order here.`);
      if (!pack.stage_id) return setScanned(`Pack ${number} is ${pack.status === 'done' ? 'packed already' : 'no longer on the line'}.`);
      setScanned(null);
      setStageId(pack.stage_id);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [data.packs],
  );

  if (!stage) return <p className="text-sm text-genie-text-secondary">No stages are set up.</p>;
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <span className="genie-label">Stage</span>
        <div className="grid grid-cols-2 gap-2 md:grid-cols-3 xl:grid-cols-6" role="radiogroup" aria-label="Stage">
          {stages.map((s) => {
            const st = stats.find((x) => x.stage.id === s.id);
            const on = s.id === stage.id;
            return (
              <button key={s.id} type="button" role="radio" aria-checked={on} className={`${on ? 'genie-choice-selected' : 'genie-choice'} flex h-auto min-h-12 w-full min-w-0 flex-col items-start justify-center gap-0.5 px-3 py-2 text-left`} onClick={() => setStageId(s.id)}>
                <span className="break-words leading-snug">{s.name}</span>
                <span className={`text-xs ${st?.overBudget ? 'text-genie-danger-fg' : ''}`}>
                  {st?.waitingPacks ?? 0} waiting · {st?.workingPacks ?? 0} working
                </span>
              </button>
            );
          })}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className="genie-btn-secondary" onClick={() => setScanning(true)}>
          Scan pack label
        </button>
        <span className="text-xs text-genie-text-secondary">
          Stage time {stage.budget_minutes ? formatMinutes(stage.budget_minutes) : 'not set'}
          {stat?.medianWork != null ? ` · usual ${formatMinutes(stat.medianWork)}` : ''}
          {stage.parallel > 1 ? ` · ${stage.parallel} at a time` : ''}
        </span>
      </div>
      {readOnly && <p className="text-sm text-genie-text-secondary">You see the line; the Production team starts and finishes packs.</p>}
      {scanned && <KindNotice title={scanned} next="Check the label, or pick the pack from its stage." />}
      {scanning && <ScanPackDialog onPack={onPack} onClose={() => setScanning(false)} />}

      <section className="genie-card">
        <h3 className="genie-card-title">Working now · {working.length}</h3>
        {working.length === 0 && <p className="text-sm text-genie-text-secondary">No pack is started at this stage.</p>}
        {working.map((p) => (
          <RunningRow key={p.id} api={api} pack={p} stage={stage} data={data} now={now} busy={busy} act={act} calendar={calendar} readOnly={readOnly} />
        ))}
      </section>

      <section className="genie-card">
        <h3 className="genie-card-title">
          {stage.code === 'packing' ? 'In the pack supermarket' : 'Waiting'} · {waiting.length}
          {waiting.length > 0 ? ` · ${formatKwh(waiting.reduce((s, p) => s + p.kwh, 0))}` : ''}
        </h3>
        {waiting.length === 0 && <p className="text-sm text-genie-text-secondary">No pack is waiting here.</p>}
        {waiting.map((p, i) => (
          <PackLine key={p.id} pack={p} data={data}>
            <span className="text-xs text-genie-text-secondary">waiting {formatMinutes(workingMinutes(calendar, readySince(p, data.logs), now))}</span>
            {readOnly ? null : i === 0 ? (
              <button type="button" className="genie-btn-primary" disabled={busy} onClick={() => act(() => api.startStage(p.id))}>
                Start {p.number.slice(-2)}
              </button>
            ) : (
              <ConfirmButton
                question={`Start ${p.number} before ${waiting[0].number}? Oldest first keeps promises.`}
                confirmLabel="Start anyway"
                disabled={busy}
                onConfirm={() => act(() => api.startStage(p.id))}
              >
                Start out of turn
              </ConfirmButton>
            )}
          </PackLine>
        ))}
      </section>
    </div>
  );
}

function PackLine({ pack, data, children }: { pack: Pack; data: LineData; children?: React.ReactNode }) {
  const order = data.workOrders.find((o) => o.id === pack.work_order_id);
  const line = data.lines.find((l) => l.id === pack.line_id);
  return (
    <div className="flex flex-col gap-2 border-t border-genie-border py-3 first:border-t-0 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0">
        <p className="text-sm font-semibold">
          {pack.number}
          {pack.replaces_pack_id ? <span className="ml-2 text-xs font-normal text-genie-warning-fg">replacement</span> : null}
        </p>
        <p className="text-xs text-genie-text-secondary">
          {line ? modelLabel(line) : ''} · {orderLabel(order)} · due {order ? showDate(order.promised_on) : '—'}
          {pack.failed_reason ? ` · failed: ${pack.failed_reason}` : ''}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2">{children}</div>
    </div>
  );
}

function RunningRow({ api, pack, stage, data, now, busy, act, calendar, readOnly }: { api: ProductionApi; pack: Pack; stage: Stage; data: LineData; now: number; busy: boolean; act: Act; calendar: Calendar; readOnly?: boolean }) {
  const log = runningByPack(data.logs).get(pack.id)!;
  const [note, setNote] = useState('');
  const [failing, setFailing] = useState(false);
  const [reason, setReason] = useState('');
  const minutes = workingMinutes(calendar, log.started_at, now);
  return (
    <div className="border-t border-genie-border first:border-t-0">
      <PackLine pack={pack} data={data}>
        <span className={`text-xs ${timeTone(minutes, stage.budget_minutes)}`}>
          {formatMinutes(minutes)}
          {stage.budget_minutes ? ` of ${formatMinutes(stage.budget_minutes)}` : ''} · {data.names[log.started_by ?? ''] ?? 'team'}
        </span>
        {!readOnly && (
          <button type="button" className="genie-btn-secondary" disabled={busy} onClick={() => act(() => api.finishStage(pack.id, note))}>
            Finish
          </button>
        )}
        {!readOnly && stage.code === 'ageing' && !failing && (
          <button type="button" className="genie-btn-secondary text-genie-danger-fg" disabled={busy} onClick={() => setFailing(true)}>
            Failed ageing
          </button>
        )}
      </PackLine>
      {!readOnly && !failing && (
        <Field label="Note (optional)" className="pb-3">
          <input className={field} value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} placeholder="Anything the next stage should know" />
        </Field>
      )}
      {failing && (
        <div className="flex flex-col gap-2 pb-3">
          <Field label="Why did it fail? (Ah measured, % of nominal)">
            <input className={field} value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} placeholder="e.g. 92.5 Ah = 92.5%" />
          </Field>
          <p className="text-xs text-genie-text-secondary">The pack goes to dismantling and the work order gets a replacement pack at assembly.</p>
          <div className="flex flex-wrap gap-2">
            <ConfirmButton
              question={`${pack.number} failed the ageing test?`}
              confirmLabel="Yes, to dismantling"
              disabled={busy || !reason.trim()}
              onConfirm={async () => {
                if (await act(() => api.failAgeing(pack.id, reason.trim()))) setFailing(false);
              }}
            >
              Send to dismantling
            </ConfirmButton>
            <button type="button" className="genie-btn-secondary" onClick={() => setFailing(false)}>
              Back
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------------------------
// Bottleneck: time per stage, the slowest stage, line time and on-time delivery.

function FlowTab({ data, now, calendar, views }: { data: LineData; now: number; calendar: Calendar; views: ReturnType<typeof workOrderView>[] }) {
  const [days, setDays] = useState(7);
  const since = now - days * DAY;
  const stats = useMemo(() => stageStats(data.stages, data.packs, data.logs, calendar, now, since), [data, calendar, now, since]);
  const slow = bottleneck(stats);
  const queue = longestQueue(stats);
  const lt = lineTime(data.packs, data.logs, data.stages, calendar, since);
  const ot = onTime(views, since);
  const maxPassing = Math.max(1, ...stats.map((s) => s.passing ?? 0));
  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-2 md:max-w-md" role="radiogroup" aria-label="Period">
        {[7, 30].map((d) => (
          <button key={d} type="button" role="radio" aria-checked={days === d} className={`${days === d ? 'genie-choice-selected' : 'genie-choice'} w-full`} onClick={() => setDays(d)}>
            Last {d} days
          </button>
        ))}
      </div>
      <section className="genie-card">
        <h3 className="genie-card-title">Bottleneck</h3>
        {slow ? (
          <p className="text-sm">
            <span className="font-semibold">{slow.stage.name}</span>: {formatMinutes(slow.passing)} per pack
            {slow.stage.parallel > 1 ? ` (${formatMinutes(slow.expected)} with ${slow.stage.parallel} at a time)` : ''}. The line cannot finish packs faster than this.
          </p>
        ) : (
          <p className="text-sm text-genie-text-secondary">No stage times yet: set the stage times in Set-up or finish a few packs.</p>
        )}
        {queue && (
          <p className="text-sm">
            Longest queue now: <span className="font-semibold">{queue.stage.name}</span>, {queue.waitingPacks} packs ({formatKwh(queue.waitingKwh)}) waiting.
          </p>
        )}
        <p className="text-sm">
          Line time (assembly to packing, without the pack supermarket): {lt.packs ? `${formatMinutes(lt.median)} usual, ${lt.withinBudget} of ${lt.packs} packs within 8 hours` : 'no packs packed in this period'}.
        </p>
        <p className="text-sm">On-time delivery: {ot.done ? `${ot.onTime} of ${ot.done} work orders done by the promised date` : 'no work order finished in this period'}.</p>
      </section>
      {stats.map((s) => (
        <section key={s.stage.id} className={`genie-card ${slow?.stage.id === s.stage.id ? 'border-genie-warning-border' : ''}`}>
          <div className="flex items-center justify-between gap-2">
            <h3 className="genie-card-title">{s.stage.name}</h3>
            {slow?.stage.id === s.stage.id && <span className="genie-pill border-genie-warning-border bg-genie-warning-bg text-genie-warning-fg">Bottleneck</span>}
          </div>
          <div className="h-2 w-full rounded bg-genie-muted" aria-hidden="true">
            <div className="h-2 rounded bg-genie-primary" style={{ width: `${((s.passing ?? 0) / maxPassing) * 100}%` }} />
          </div>
          <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm md:grid-cols-4">
            <Stat label="Waiting now" value={`${s.waitingPacks} · ${formatKwh(s.waitingKwh)}`} />
            <Stat label="Working now" value={`${s.workingPacks}${s.overBudget ? ` · ${s.overBudget} over time` : ''}`} danger={s.overBudget > 0} />
            <Stat label="Finished" value={String(s.finished)} />
            <Stat label="Usual working time" value={formatMinutes(s.medianWork)} />
            <Stat label={s.stage.code === 'packing' ? 'Wait in pack supermarket' : 'Wait before'} value={formatMinutes(s.medianWait)} />
            <Stat label="Passing time per pack" value={formatMinutes(s.passing)} />
            <Stat label="Stage time" value={s.stage.budget_minutes ? formatMinutes(s.stage.budget_minutes) : 'not set'} />
            <Stat label="At a time" value={String(s.stage.parallel)} />
          </dl>
        </section>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------------------------------
// Output (KAN-244): kWh of packs packed per shop day, the key measure for batteries.

const OUTPUT_DAYS_SHOWN = 14;

function OutputTab({ data, now, calendar }: { data: LineData; now: number; calendar: Calendar }) {
  const o = useMemo(() => outputSummary(data.packs, data.lines, calendar, now), [data, calendar, now]);
  const shown = o.days.slice(0, OUTPUT_DAYS_SHOWN);
  const maxKwh = Math.max(0.01, ...shown.map((d) => d.kwh));
  const chems = Object.entries(o.month.byChemistry).sort(([a], [b]) => a.localeCompare(b));
  const packsText = (n: number) => `${n} ${n === 1 ? 'pack' : 'packs'}`;
  return (
    <div className="flex flex-col gap-4">
      <section className="genie-card">
        <h3 className="genie-card-title">Produced today</h3>
        <p>
          <span className="text-3xl font-semibold text-genie-primary">{formatKwh(o.today.kwh)}</span>
          <span className="ml-2 text-sm text-genie-text-secondary">{packsText(o.today.packs)} packed</span>
        </p>
        <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm md:grid-cols-4">
          <Stat label="Yesterday" value={`${formatKwh(o.yesterday.kwh)} · ${packsText(o.yesterday.packs)}`} />
          <Stat label="This week" value={`${formatKwh(o.week.kwh)} · ${packsText(o.week.packs)}`} />
          <Stat label="This month" value={`${formatKwh(o.month.kwh)} · ${packsText(o.month.packs)}`} />
          <Stat label={`Usual per working day (last ${o.usualDays} days)`} value={o.usualPerDay === null ? 'no working day yet' : formatKwh(o.usualPerDay)} />
        </dl>
        {chems.length > 0 && (
          <p className="text-sm">
            This month by chemistry: {chems.map(([k, v]) => `${k} ${formatKwh(v)}`).join(' · ')}
          </p>
        )}
        <p className="text-xs text-genie-text-secondary">Counted when a pack finishes Packing. A pack that fails ageing does not count; its replacement counts when packed.</p>
      </section>
      <section className="genie-card">
        <h3 className="genie-card-title">Day by day</h3>
        <ul className="flex flex-col gap-3">
          {shown.map((d, i) => (
            <li key={d.date} className="flex flex-col gap-1">
              <div className="flex items-baseline justify-between gap-2 text-sm">
                <span className={i === 0 ? 'font-semibold' : ''}>
                  {i === 0 ? 'Today' : showDate(d.date)}
                  {d.closed && d.packs === 0 ? <span className="ml-2 text-xs text-genie-text-secondary">closed</span> : null}
                </span>
                <span className="text-right">
                  <span className="font-semibold">{formatKwh(d.kwh)}</span>
                  <span className="ml-2 text-xs text-genie-text-secondary">{packsText(d.packs)}</span>
                </span>
              </div>
              <div className="h-2 w-full rounded bg-genie-muted" aria-hidden="true">
                <div className="h-2 rounded bg-genie-primary" style={{ width: `${(d.kwh / maxKwh) * 100}%` }} />
              </div>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------
// Times (KAN-245): value and non-value time per stage for each battery specification, now against before.

function GapValue({ p }: { p: TimePair }) {
  const text = gapText(p, formatMinutes);
  if (!text) return <span className="text-genie-text-secondary">—</span>;
  const tone = p.gap! >= 0.5 ? 'text-genie-danger-fg' : p.gap! <= -0.5 ? 'text-genie-success-fg' : '';
  return <span className={`font-semibold ${tone}`}>{text}</span>;
}

function PairRow({ label, p }: { label: string; p: TimePair }) {
  return (
    <div className="grid grid-cols-[minmax(0,1.2fr)_repeat(3,minmax(0,1fr))] items-baseline gap-2 text-sm">
      <span className="text-genie-text-secondary">{label}</span>
      <span>{formatMinutes(p.current)}</span>
      <span>{formatMinutes(p.history)}</span>
      <GapValue p={p} />
    </div>
  );
}

function PairHead() {
  return (
    <div className="grid grid-cols-[minmax(0,1.2fr)_repeat(3,minmax(0,1fr))] gap-2 text-xs text-genie-text-secondary">
      <span />
      <span>Now</span>
      <span>Before</span>
      <span>Gap</span>
    </div>
  );
}

const pct = (x: number | null) => (x === null ? '—' : `${Math.round(x * 100)}%`);

function TimesTab({ data, now, calendar }: { data: LineData; now: number; calendar: Calendar }) {
  const [days, setDays] = useState(7);
  const since = now - days * DAY;
  const specs = useMemo(() => specTimes(data.stages, data.packs, data.lines, data.logs, calendar, since), [data, calendar, since]);
  const [picked, setPicked] = useState<string | null>(null);
  const spec = specs.find((s) => s.key === picked) ?? specs[0];
  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-2 md:max-w-md" role="radiogroup" aria-label="Now means">
        {[7, 30].map((d) => (
          <button key={d} type="button" role="radio" aria-checked={days === d} className={`${days === d ? 'genie-choice-selected' : 'genie-choice'} w-full`} onClick={() => setDays(d)}>
            Now = last {d} days
          </button>
        ))}
      </div>
      <p className="text-sm text-genie-text-secondary">
        Value time = working at the stage. Non-value time = waiting before it (before Packing: the pack supermarket). Usual time per pack, in working hours; “before” is the history
        before these {days} days.
      </p>
      {!spec ? (
        <section className="genie-card">
          <p className="text-sm text-genie-text-secondary">No stage finished yet. Times show here per battery specification once packs go through the stages.</p>
        </section>
      ) : (
        <>
          <div className="flex flex-col gap-2">
            <span className="genie-label">Battery specification</span>
            <div className="grid grid-cols-1 gap-2 md:grid-cols-2 xl:grid-cols-3" role="radiogroup" aria-label="Battery specification">
              {specs.map((s) => {
                const on = s.key === spec.key;
                return (
                  <button key={s.key} type="button" role="radio" aria-checked={on} className={`${on ? 'genie-choice-selected' : 'genie-choice'} flex h-auto min-h-12 w-full min-w-0 flex-col items-start justify-center gap-0.5 px-3 py-2 text-left`} onClick={() => setPicked(s.key)}>
                    <span className="leading-snug">{s.label}</span>
                    <span className="text-xs font-normal">
                      {s.currentPacks} packs now · {s.historyPacks} before · value {formatMinutes(s.value.current ?? s.value.history)}, non-value {formatMinutes(s.nonValue.current ?? s.nonValue.history)}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
          <section className="genie-card">
            <h3 className="genie-card-title">{spec.label}</h3>
            <PairHead />
            <PairRow label="Value time" p={spec.value} />
            <PairRow label="Non-value time" p={spec.nonValue} />
            <div className="grid grid-cols-[minmax(0,1.2fr)_repeat(3,minmax(0,1fr))] items-baseline gap-2 text-sm">
              <span className="text-genie-text-secondary">Value share</span>
              <span>{pct(spec.valueShare.current)}</span>
              <span>{pct(spec.valueShare.history)}</span>
              <span />
            </div>
            <p className="text-xs text-genie-text-secondary">
              {spec.currentPacks} packs in the last {days} days, {spec.historyPacks} before. Gap = now − before: red is slower, green is faster.
            </p>
          </section>
          {spec.stages.map((s) => (
            <section key={s.stage.id} className="genie-card">
              <h3 className="genie-card-title">{s.stage.name}</h3>
              <PairHead />
              <PairRow label="Value time" p={s.value} />
              <PairRow label={s.stage.code === 'packing' ? 'Pack supermarket' : 'Wait before'} p={s.nonValue} />
              <p className="text-xs text-genie-text-secondary">
                {s.value.currentCount} finished now · {s.value.historyCount} before
              </p>
            </section>
          ))}
        </>
      )}
    </div>
  );
}

function Stat({ label, value, danger }: { label: string; value: string; danger?: boolean }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-genie-text-secondary">{label}</dt>
      <dd className={danger ? 'font-semibold text-genie-danger-fg' : ''}>{value}</dd>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------
// Set-up: stage time and people or machines at a time (production admin).

function SetupTab({ api, data, stats, busy, act }: { api: ProductionApi; data: LineData; stats: StageStat[]; busy: boolean; act: Act }) {
  return (
    <div className="flex flex-col gap-4">
      <KindNotice title="Stage times are working time per pack.">
        Start from your best estimate; the usual time measured over the last 30 days shows beside each stage. Review them every week (BR-MFG-007).
      </KindNotice>
      {[...data.stages].sort((a, b) => a.seq - b.seq).map((s) => (
        <StageRow key={s.id} stage={s} stat={stats.find((x) => x.stage.id === s.id)} busy={busy} onSave={(b, p) => act(() => api.saveStage(s.id, b, p))} />
      ))}
    </div>
  );
}

function StageRow({ stage, stat, busy, onSave }: { stage: Stage; stat?: StageStat; busy: boolean; onSave: (budget: number | null, parallel: number) => void }) {
  const [budget, setBudget] = useState(stage.budget_minutes ? String(stage.budget_minutes) : '');
  const [parallel, setParallel] = useState(String(stage.parallel));
  const b = budget.trim() ? Number(budget) : null;
  const p = Number(parallel);
  const problem = b !== null && (!Number.isInteger(b) || b < 1 || b > 10080) ? 'Stage time: whole minutes, 1 to 10080.' : !Number.isInteger(p) || p < 1 || p > 50 ? 'At a time: 1 to 50.' : null;
  const changed = b !== stage.budget_minutes || p !== stage.parallel;
  return (
    <section className="genie-card">
      <h3 className="genie-card-title">{stage.name}</h3>
      <p className="text-xs text-genie-text-secondary">
        Usual working time (30 days): {formatMinutes(stat?.medianWork)} from {stat?.finished ?? 0} packs{stage.on_line ? '' : ' · off the line (failed packs)'}
      </p>
      <div className="flex flex-wrap items-end gap-3">
        <Field label="Stage time (minutes)" className="basis-40">
          <input className={field} inputMode="numeric" value={budget} onChange={(e) => setBudget(e.target.value.replace(/[^0-9]/g, ''))} placeholder="e.g. 60" />
        </Field>
        <Field label="People or machines at a time" className="basis-40">
          <input className={field} inputMode="numeric" value={parallel} onChange={(e) => setParallel(e.target.value.replace(/[^0-9]/g, ''))} />
        </Field>
        <button type="button" className="genie-btn-secondary" disabled={busy || !!problem || !changed} onClick={() => onSave(b, p)}>
          Save
        </button>
      </div>
      {problem && <p className="text-xs text-genie-warning-fg">{problem}</p>}
    </section>
  );
}
