import React, { useCallback, useEffect, useState } from 'react';
import type { NonProductiveReason, ShopCalendar, TechnicianTimeData, VehicleServiceApi } from '../../lib/vehicleService/index.ts';
import { formatMinutes, technicianMonth, zonedDate } from '../../lib/vehicleService/index.ts';
import { field } from './ui.tsx';

const time = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
const DAY = 86_400_000;

/**
 * My time on My work (KAN-111): start and stop non-productive time with a reason, one thing at a time
 * (starting a job stage ends it), and today's productive and non-productive hours.
 */
export function MyTime({
  api,
  technicianId,
  calendar,
  runningJob,
  now,
  busy,
  canAct,
  act,
}: {
  api: VehicleServiceApi;
  technicianId: string;
  calendar: ShopCalendar | null;
  /** Job card of my running stage or inspection, if any. */
  runningJob: string | null;
  now: number;
  busy: boolean;
  canAct: boolean;
  act: (action: () => Promise<unknown>, done?: string) => Promise<boolean>;
}) {
  const [reasons, setReasons] = useState<NonProductiveReason[]>([]);
  const [data, setData] = useState<TechnicianTimeData | null>(null);
  const [reasonId, setReasonId] = useState('');

  useEffect(() => {
    api.listNonProductiveReasons(false).then(setReasons).catch(() => setReasons([]));
  }, [api]);

  const load = useCallback(() => {
    api
      .listTechnicianTime(new Date(now - DAY).toISOString(), new Date(now + DAY).toISOString())
      .then(setData)
      .catch(() => setData(null));
  }, [api, now]);
  useEffect(load, [load]);

  const running = data?.activities.find((a) => a.technician_id === technicianId && !a.ended_at) ?? null;
  const today = zonedDate(now, calendar?.time_zone ?? 'Asia/Kolkata');
  const row = data ? technicianMonth({ technicianId, calendar, month: today.slice(0, 7), data, costs: [], showMoney: false, now }).days.find((d) => d.date === today) : undefined;
  const name = (id: string) => reasons.find((r) => r.id === id)?.name ?? 'Not on a job';
  const button = 'genie-btn-secondary min-h-12 w-full';

  const run = async (action: () => Promise<unknown>, done: string) => {
    const ok = await act(action, done);
    load();
    return ok;
  };

  return (
    <section aria-label="My time" className="flex flex-col gap-3 rounded-[16px] border border-genie-border bg-genie-surface p-4">
      <h4 className="text-base font-semibold leading-[1.4] text-genie-text">My time today</h4>
      {row && (
        <p className="text-sm leading-[1.4] text-genie-text-secondary">
          On jobs <strong className="text-genie-text">{formatMinutes(Math.round(row.productiveMinutes + row.outsideMinutes))}</strong> · not on a job{' '}
          <strong className="text-genie-text">{formatMinutes(Math.round(row.nonProductiveMinutes))}</strong>
        </p>
      )}
      {running ? (
        <>
          <p className="text-sm leading-[1.4] text-genie-info-fg">
            {name(running.reason_id)} since {time(running.started_at)} ({formatMinutes(Math.max(0, Math.round((now - Date.parse(running.started_at)) / 60_000)))})
          </p>
          <p className="text-xs text-genie-text-secondary">Starting a job stops this by itself.</p>
          {canAct && (
            <button type="button" className={button} disabled={busy} onClick={() => run(() => api.stopActivity(running.id), `${name(running.reason_id)} stopped`)}>
              Stop {name(running.reason_id).toLowerCase()}
            </button>
          )}
        </>
      ) : (
        canAct &&
        reasons.length > 0 && (
          <>
            <label className="flex flex-col gap-1">
              <span className="text-sm text-genie-text-secondary">Not on a job? Choose what you are doing</span>
              <select className={field} value={reasonId} disabled={busy || Boolean(runningJob)} onChange={(e) => setReasonId(e.target.value)}>
                <option value="">Choose…</option>
                {reasons.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </select>
            </label>
            {runningJob && <p className="text-xs text-genie-text-secondary">Finish {runningJob} first: one thing at a time.</p>}
            <button
              type="button"
              className={button}
              disabled={busy || !reasonId || Boolean(runningJob)}
              onClick={async () => {
                if (await run(() => api.startMyActivity(reasonId, null), `${name(reasonId)} started`)) setReasonId('');
              }}
            >
              Start
            </button>
          </>
        )
      )}
    </section>
  );
}
