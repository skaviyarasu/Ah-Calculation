import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { AndonLevel, AndonState, BoardItem, DeviationReason, PhaseLimit, ServiceStage, ServiceType, ShopCalendar, Technician, VehicleServiceAccess, VehicleServiceApi } from '../../lib/vehicleService/index.ts';
import { BOARD_COLUMN_LABEL, andonState, boardColumns, calendarFor, formatMinutes, vehicleNumber } from '../../lib/vehicleService/index.ts';
import JobCardDetail from './JobCardDetail.tsx';
import { ErrorBox, Field, errorText, field } from './ui.tsx';
import { useDetailHistory } from '../../hooks/useDetailHistory.ts';

export interface AndonBoardProps {
  api: VehicleServiceApi;
  access: VehicleServiceAccess;
}

/** How often the board reloads (and re-colours) by itself. */
const REFRESH_MS = 30_000;

const BAND: Record<AndonLevel, string> = {
  red: 'border-l-genie-danger bg-red-50',
  amber: 'border-l-genie-warning-border bg-amber-50',
  green: 'border-l-genie-success-border bg-genie-surface',
};
const LEVEL_TEXT: Record<AndonLevel, string> = { red: 'text-genie-danger-fg', amber: 'text-genie-warning-fg', green: 'text-genie-success-fg' };
const LEVEL_LABEL: Record<AndonLevel, string> = { red: 'Abnormal', amber: 'At risk', green: 'On plan' };

/**
 * Live andon flow board (KAN-96, TPS): every job card in the shop by phase, coloured by what is
 * happening now — red abnormal, amber at risk, green on plan — worst first. Reloads every 30 s;
 * TV mode fills the screen with large text for a wall display.
 */
export default function AndonBoard({ api, access }: AndonBoardProps) {
  const [items, setItems] = useState<BoardItem[]>([]);
  const [serviceTypes, setServiceTypes] = useState<ServiceType[]>([]);
  const [stages, setStages] = useState<ServiceStage[]>([]);
  const [limits, setLimits] = useState<PhaseLimit[]>([]);
  const [reasons, setReasons] = useState<DeviationReason[]>([]);
  const [technicians, setTechnicians] = useState<Technician[]>([]);
  const [calendars, setCalendars] = useState<ShopCalendar[]>([]);
  const [serviceTypeId, setServiceTypeId] = useState('');
  const [now, setNow] = useState(() => new Date());
  const [loadedAt, setLoadedAt] = useState<Date | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useDetailHistory();
  const [tv, setTv] = useState(false);
  const boardRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    Promise.all([api.listServiceTypes(true), api.listStages(true), api.listPhaseLimits(), api.listDeviationReasons(true), api.listTechnicians(true), api.listShopCalendars()])
      .then(([st, sg, pl, dr, te, sc]) => {
        setCalendars(sc);
        setServiceTypes(st);
        setStages(sg);
        setLimits(pl);
        setReasons(dr);
        setTechnicians(te);
      })
      .catch((e) => setError(errorText(e)));
  }, [api]);

  const load = useCallback(async () => {
    try {
      setItems(await api.listBoard());
      const at = new Date();
      setNow(at);
      setLoadedAt(at);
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

  // Leaving full screen with Esc ends TV mode too.
  useEffect(() => {
    const onChange = () => {
      if (!document.fullscreenElement) setTv(false);
    };
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);

  const toggleTv = async () => {
    if (tv) {
      setTv(false);
      if (document.fullscreenElement) await document.exitFullscreen().catch(() => undefined);
      return;
    }
    setTv(true);
    await boardRef.current?.requestFullscreen?.().catch(() => undefined);
  };

  const cards = useMemo(() => {
    const stageName = (id: string) => stages.find((s) => s.id === id)?.name ?? 'Stage';
    const reasonName = (id: string) => reasons.find((r) => r.id === id)?.name ?? 'Help needed';
    return items
      .filter((item) => !serviceTypeId || item.card.service_type_id === serviceTypeId)
      .map((item) => {
        const type = serviceTypes.find((t) => t.id === item.card.service_type_id);
        const state = andonState(item, {
          stages: stages.filter((s) => s.service_type_id === item.card.service_type_id),
          limits: limits.filter((l) => l.service_type_id === item.card.service_type_id),
          tolerancePct: type?.deviation_tolerance_pct ?? 10,
          stageName,
          reasonName,
          now,
          calendar: calendarFor(calendars, item.card.branch_id),
        });
        return { item, state };
      });
  }, [items, serviceTypeId, serviceTypes, stages, limits, reasons, calendars, now]);

  const columns = boardColumns(cards);
  const totals = { red: cards.filter((c) => c.state.level === 'red').length, amber: cards.filter((c) => c.state.level === 'amber').length };

  if (selected) {
    return (
      <JobCardDetail
        api={api}
        access={access}
        jobCardId={selected}
        onBack={() => setSelected(null)}
      />
    );
  }

  return (
    <div ref={boardRef} className={tv ? 'flex h-full flex-col gap-4 overflow-auto bg-genie-app p-6 text-lg' : 'flex flex-col gap-4'}>
      <section className={tv ? 'flex items-center justify-between' : 'genie-card'}>
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h3 className={tv ? 'text-3xl font-semibold text-genie-text' : 'genie-card-title'}>Andon board</h3>
            <p className={tv ? 'text-base text-genie-text-secondary' : 'text-xs text-genie-text-secondary'}>
              {cards.length} in the shop · <span className="text-genie-danger-fg">{totals.red} abnormal</span> · <span className="text-genie-warning-fg">{totals.amber} at risk</span>
              {loadedAt && <> · updated {loadedAt.toLocaleTimeString()}</>}
            </p>
          </div>
          <div className="flex flex-wrap items-end gap-3">
            {!tv && (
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
            )}
            <button type="button" className="genie-btn-secondary" onClick={load}>
              Refresh
            </button>
            <button type="button" className="genie-btn-primary" onClick={toggleTv}>
              {tv ? 'Exit TV mode' : 'TV mode'}
            </button>
          </div>
        </div>
        {!tv && (
          <p className="text-xs text-genie-text-secondary">
            Red: work past its target plus tolerance, delivery overdue, a deviation without a reason, or an open andon call. Amber: 80% of a target used, or the
            delivery is due within 4 hours. Reloads every 30 seconds.
          </p>
        )}
        <ErrorBox message={error} />
      </section>

      {columns.length === 0 ? (
        <p className="text-sm text-genie-text-secondary">No job cards in the shop.</p>
      ) : (
        <div className="flex gap-4 overflow-x-auto pb-2">
          {columns.map((col) => (
            <div key={col.id} className={`flex shrink-0 flex-col gap-3 ${tv ? 'w-96' : 'w-72'}`}>
              <div className="flex items-baseline justify-between border-b-2 border-genie-border-strong pb-1">
                <h4 className={`font-semibold text-genie-text ${tv ? 'text-xl' : 'text-sm'}`}>{BOARD_COLUMN_LABEL[col.id]}</h4>
                <span className={`tabular-nums text-genie-text-secondary ${tv ? 'text-lg' : 'text-xs'}`}>
                  {col.items.length}
                  {col.red > 0 && <span className="text-genie-danger-fg"> · {col.red} red</span>}
                  {col.amber > 0 && <span className="text-genie-warning-fg"> · {col.amber} amber</span>}
                </span>
              </div>
              {col.items.map(({ item, state }) => (
                <BoardCard
                  key={item.card.id}
                  item={item}
                  state={state}
                  tv={tv}
                  typeName={serviceTypes.find((t) => t.id === item.card.service_type_id)?.name ?? ''}
                  running={runningText(item, stages, technicians)}
                  onOpen={tv ? undefined : () => setSelected(item.card.id)}
                />
              ))}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/** "Washing – Ravi" for each stage running now. */
function runningText(item: BoardItem, stages: ServiceStage[], technicians: Technician[]): string | null {
  const running = item.stageLogs.filter((l) => !l.ended_at);
  if (!running.length || item.card.status !== 'open') return null;
  return running
    .map((l) => {
      const stage = stages.find((s) => s.id === l.stage_id)?.name ?? 'Stage';
      const tech = technicians.find((t) => t.id === l.technician_id)?.name;
      return tech ? `${stage} – ${tech}` : stage;
    })
    .join(', ');
}

function BoardCard({
  item,
  state,
  tv,
  typeName,
  running,
  onOpen,
}: {
  item: BoardItem;
  state: AndonState;
  tv: boolean;
  typeName: string;
  running: string | null;
  onOpen?: () => void;
}) {
  const { card } = item;
  const subject = card.unit?.tag_no ?? (card.vehicle ? vehicleNumber(card.vehicle) : null);
  const promise =
    state.minutesToPromise === null ? null : state.minutesToPromise < 0 ? `Overdue ${formatMinutes(-state.minutesToPromise)}` : `Due in ${formatMinutes(state.minutesToPromise)}`;
  const Tag = onOpen ? 'button' : 'div';
  return (
    <Tag
      type={onOpen ? 'button' : undefined}
      onClick={onOpen}
      className={`flex flex-col gap-1 rounded-md border border-l-8 border-genie-border p-3 text-left shadow-sm ${BAND[state.level]} ${onOpen ? 'cursor-pointer hover:shadow' : ''}`}
    >
      <div className="flex items-baseline justify-between gap-2">
        <span className={`font-mono font-semibold text-genie-text ${tv ? 'text-xl' : 'text-sm'}`}>{card.job_card_no}</span>
        <span className={`font-semibold uppercase ${LEVEL_TEXT[state.level]} ${tv ? 'text-sm' : 'text-[10px]'}`}>{LEVEL_LABEL[state.level]}</span>
      </div>
      <span className={`text-genie-text ${tv ? 'text-base' : 'text-xs'}`}>
        {[subject, card.customer_name].filter(Boolean).join(' · ')}
      </span>
      {!tv && typeName && <span className="text-[11px] text-genie-text-secondary">{typeName}</span>}
      {running && <span className={`text-genie-info-fg ${tv ? 'text-base' : 'text-xs'}`}>▶ {running}</span>}
      {promise && (
        <span className={`tabular-nums ${tv ? 'text-base' : 'text-xs'} ${state.minutesToPromise! < 0 ? 'text-genie-danger-fg' : 'text-genie-text-secondary'}`}>{promise}</span>
      )}
      {state.signals.length > 0 && (
        <ul className={`mt-1 flex flex-col gap-0.5 ${tv ? 'text-base' : 'text-xs'}`}>
          {state.signals.slice(0, tv ? 3 : 4).map((s, i) => (
            <li key={i} className={LEVEL_TEXT[s.level]}>
              {s.callId ? '🔔 ' : '• '}
              {s.text}
            </li>
          ))}
        </ul>
      )}
    </Tag>
  );
}
