import React, { useCallback, useEffect, useMemo, useState } from 'react';
import type {
  NonProductiveReason,
  ShopCalendar,
  Technician,
  TechnicianCost,
  TechnicianLeave,
  TechnicianMonth,
  TechnicianTimeData,
  VehicleServiceAccess,
  VehicleServiceApi,
} from '../../lib/vehicleService/index.ts';
import { calendarFor, costOn, formatHoursMinutes, monthOf, monthRange, technicianMonth, unassignedLabour, wholeRupees } from '../../lib/vehicleService/index.ts';
import { ConfirmButton, ErrorBox, Field, KindNotice, LinkButton, errorText, field } from './ui.tsx';

export interface TechnicianTimeProps {
  api: VehicleServiceApi;
  access: VehicleServiceAccess;
  /** Month to open ('YYYY-MM'); default this month. */
  initialMonth?: string;
  /** Technician whose days are open on load (UI audit). */
  initialTechnicianId?: string;
  /** Clock for the running activities and logs (UI audit). */
  now?: number;
}

const EMPTY: TechnicianTimeData = { logs: [], activities: [], leave: [], labour: [] };
const pct = (x: number | null) => (x === null ? '—' : `${Math.round(x * 100)}%`);
const hours = (h: number) => `${(Math.round(h * 10) / 10).toLocaleString('en-IN')} h`;
const dayLabel = (date: string) => new Date(`${date}T00:00:00`).toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' });

/**
 * Technician time (KAN-111): per technician, hours available (shop hours minus leave), productive, non-productive
 * by reason and not recorded; for Admin and Accounts also cost per hour, earned, cost and earned vs cost.
 * One card per technician in name order: no ranking (NFR-APP-009 rule 17f).
 */
export default function TechnicianTime({ api, access, initialMonth, initialTechnicianId, now: fixedNow }: TechnicianTimeProps) {
  const [month, setMonth] = useState(() => initialMonth ?? monthOf(fixedNow ?? Date.now()));
  const [technicians, setTechnicians] = useState<Technician[]>([]);
  const [calendars, setCalendars] = useState<ShopCalendar[]>([]);
  const [reasons, setReasons] = useState<NonProductiveReason[]>([]);
  const [costs, setCosts] = useState<TechnicianCost[]>([]);
  const [data, setData] = useState<TechnicianTimeData>(EMPTY);
  const [open, setOpen] = useState<string | null>(initialTechnicianId ?? null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Money for Admin + Accounts only (KAN-111): a service admin (KAN-167) without view_technician_cost sees hours.
  const showMoney = Boolean(access.canSeeCost);
  const now = fixedNow ?? Date.now();

  useEffect(() => {
    Promise.all([api.listTechnicians(false), api.listShopCalendars(), api.listNonProductiveReasons(true)])
      .then(([t, sc, r]) => {
        setTechnicians([...t].sort((a, b) => a.name.localeCompare(b.name)));
        setCalendars(sc);
        setReasons(r);
      })
      .catch((e) => setError(errorText(e)));
  }, [api]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const range = monthRange(month);
      const [d, c] = await Promise.all([api.listTechnicianTime(range.from, range.to), showMoney ? api.listTechnicianCosts() : Promise.resolve([])]);
      setData(d);
      setCosts(c);
      setError(null);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setLoading(false);
    }
  }, [api, month, showMoney]);

  useEffect(() => {
    load();
  }, [load]);

  const run = async (action: () => Promise<unknown>) => {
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
  };

  const months = useMemo(
    () =>
      technicians.map((t) => ({
        technician: t,
        calendar: calendarFor(calendars, t.branch_id),
        m: technicianMonth({ technicianId: t.id, calendar: calendarFor(calendars, t.branch_id), month, data, costs, showMoney, now }),
      })),
    [technicians, calendars, month, data, costs, showMoney, now],
  );
  const noHours = months.some(({ calendar }) => !calendar || calendar.hours.length === 0);
  const unassigned = unassignedLabour(data.labour.filter((l) => l.worked_at.slice(0, 7) === month));
  const reasonName = (id: string) => reasons.find((r) => r.id === id)?.name ?? 'Other';

  return (
    <div className="flex flex-col gap-4">
      <section className="genie-card">
        <h3 className="genie-card-title">Technician time</h3>
        <p className="text-xs text-genie-text-secondary">
          Hours available are shop hours minus leave, counted up to now; cost per hour uses the whole month. Productive is time on job stages and inspections; non-productive is time a technician recorded with a reason on My
          work; the rest is not recorded. Non-productive time is waste to remove from the process, not a mark against the person.
          {showMoney && ' Earned is labour billed (without GST) on delivered job cards, shared by logged time and dated by the work.'}
        </p>
        <div className="flex flex-wrap items-end gap-4">
          <Field label="Month" className="basis-48">
            <input type="month" className={field} value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} />
          </Field>
        </div>
        {noHours && (
          <KindNotice title="Shop hours are missing for some technicians" next="Next: set working hours in Service set-up → Shop calendar.">
            Without shop hours a technician has no hours available, so the split stays empty.
          </KindNotice>
        )}
        {showMoney && costs.length === 0 && technicians.length > 0 && (
          <KindNotice title="No technician cost entered yet" next="Next: open a technician below and enter their monthly cost.">
            Cost per hour, cost and earned vs cost need each technician&apos;s monthly cost (salary plus benefits).
          </KindNotice>
        )}
        {(unassigned.hours > 0 || (unassigned.amount ?? 0) > 0) && (
          <p className="text-sm text-genie-text-secondary">
            Labour on problems with no technician this month: <strong className="text-genie-text">{hours(unassigned.hours)}</strong>
            {showMoney && <> · {wholeRupees(unassigned.amount)}</>} (not assigned)
          </p>
        )}
        <ErrorBox message={error} />
      </section>

      {loading && months.length === 0 ? (
        <p className="text-sm text-genie-text-secondary">Loading…</p>
      ) : (
        months.map(({ technician, m }) => (
          <TechnicianCard
            key={technician.id}
            technician={technician}
            m={m}
            month={month}
            reasonName={reasonName}
            showMoney={showMoney}
            costs={costs}
            leave={data.leave.filter((l) => l.technician_id === technician.id && l.day.startsWith(month))}
            open={open === technician.id}
            onToggle={() => setOpen(open === technician.id ? null : technician.id)}
            canRecordLeave={access.canManageJobCards || access.isAdmin}
            busy={busy}
            run={run}
            api={api}
          />
        ))
      )}
    </div>
  );
}

function Stat({ label, value, note }: { label: string; value: React.ReactNode; note?: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="text-xs text-genie-text-secondary">{label}</dt>
      <dd className="text-base font-semibold leading-[1.4] text-genie-text">{value}</dd>
      {note && <dd className="text-xs text-genie-text-secondary">{note}</dd>}
    </div>
  );
}

function TechnicianCard({
  technician,
  m,
  month,
  reasonName,
  showMoney,
  costs,
  leave,
  open,
  onToggle,
  canRecordLeave,
  busy,
  run,
  api,
}: {
  technician: Technician;
  m: TechnicianMonth;
  month: string;
  reasonName: (id: string) => string;
  showMoney: boolean;
  costs: TechnicianCost[];
  leave: TechnicianLeave[];
  open: boolean;
  onToggle: () => void;
  canRecordLeave: boolean;
  busy: boolean;
  run: (action: () => Promise<unknown>) => Promise<boolean>;
  api: VehicleServiceApi;
}) {
  const byReason = Object.entries(m.nonProductive).sort((a, b) => b[1] - a[1]);
  const current = costOn(costs, technician.id, `${month}-31`);
  return (
    <section className="genie-card" aria-label={`Time of ${technician.name}`}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h4 className="text-lg font-semibold leading-[1.4] text-genie-text">{technician.name}</h4>
        <LinkButton onClick={onToggle}>{open ? 'Hide days' : 'Show days, leave and cost'}</LinkButton>
      </div>
      <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <Stat
          label="Hours available"
          value={formatHoursMinutes(m.availableSoFarMinutes)}
          note={`so far, of ${formatHoursMinutes(m.availableMinutes)} this month${leave.length ? ` · ${leave.length} leave day${leave.length === 1 ? '' : 's'}` : ''}`}
        />
        <Stat
          label="Productive"
          value={formatHoursMinutes(m.productiveMinutes)}
          note={m.outsideMinutes >= 1 ? `utilisation ${pct(m.utilisation)} · plus ${formatHoursMinutes(m.outsideMinutes)} outside shop hours` : `utilisation ${pct(m.utilisation)}`}
        />
        <Stat label="Non-productive" value={formatHoursMinutes(m.nonProductiveMinutes)} />
        <Stat label="Not recorded" value={formatHoursMinutes(m.notRecordedMinutes)} />
        <Stat label="Labour hours billed" value={hours(m.billedHours)} note={`efficiency ${pct(m.efficiency)}`} />
        {showMoney && (
          <>
            <Stat label="Cost per hour" value={m.costPerHour === null ? '—' : wholeRupees(m.costPerHour)} note={current ? `${wholeRupees(current.monthly_cost)} a month` : 'no cost entered'} />
            <Stat label="Earned" value={wholeRupees(m.earned)} />
            <Stat
              label="Earned vs cost"
              value={m.earnedVsCost === null ? '—' : `${m.earnedVsCost.toFixed(2)}×`}
              note={m.cost === null ? undefined : `cost to date ${wholeRupees(m.cost)}`}
            />
          </>
        )}
      </dl>
      {byReason.length > 0 && (
        <p className="text-sm leading-[1.4] text-genie-text-secondary">
          Non-productive by reason:{' '}
          {byReason.map(([id, minutes], i) => (
            <span key={id}>
              {i > 0 && ' · '}
              {reasonName(id)} <strong className="text-genie-text">{formatHoursMinutes(minutes)}</strong>
            </span>
          ))}
        </p>
      )}
      {open && (
        <>
          <DayTable m={m} showMoney={showMoney} />
          <LeaveEditor technician={technician} leave={leave} month={month} editable={canRecordLeave} busy={busy} run={run} api={api} />
          {showMoney && <CostEditor technician={technician} costs={costs.filter((c) => c.technician_id === technician.id)} busy={busy} run={run} api={api} />}
        </>
      )}
    </section>
  );
}

function DayTable({ m, showMoney }: { m: TechnicianMonth; showMoney: boolean }) {
  const days = m.days.filter((d) => d.availableSoFarMinutes > 0 || d.productiveMinutes > 0 || d.outsideMinutes > 0 || d.nonProductiveMinutes > 0 || d.billedHours > 0 || d.leave);
  if (days.length === 0) return <p className="text-sm text-genie-text-secondary">No working days with hours this month.</p>;
  const cell = 'whitespace-nowrap py-2 pr-4';
  return (
    <div className="w-full overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead className="text-xs text-genie-text-secondary">
          <tr>
            <th className={cell}>Day</th>
            <th className={cell}>Available</th>
            <th className={cell}>Productive</th>
            <th className={cell}>Non-productive</th>
            <th className={cell}>Not recorded</th>
            <th className={cell}>Billed</th>
            {showMoney && <th className={cell}>Earned</th>}
            {showMoney && <th className={cell}>Cost</th>}
          </tr>
        </thead>
        <tbody>
          {days.map((d) => (
            <tr key={d.date} className="border-t border-genie-border">
              <td className={cell}>
                {dayLabel(d.date)}
                {d.leave && <span className="text-genie-text-secondary"> · {d.leave === 'full' ? 'leave' : 'half day'}</span>}
              </td>
              <td className={cell}>{formatHoursMinutes(d.availableSoFarMinutes)}</td>
              <td className={cell}>
                {formatHoursMinutes(d.productiveMinutes)}
                {d.outsideMinutes >= 1 && <span className="text-genie-text-secondary"> +{formatHoursMinutes(d.outsideMinutes)}</span>}
              </td>
              <td className={cell}>{formatHoursMinutes(d.nonProductiveMinutes)}</td>
              <td className={cell}>{formatHoursMinutes(d.notRecordedMinutes)}</td>
              <td className={cell}>{d.billedHours ? hours(d.billedHours) : '—'}</td>
              {showMoney && <td className={cell}>{d.earned ? wholeRupees(d.earned) : '—'}</td>}
              {showMoney && <td className={cell}>{d.cost === null ? '—' : wholeRupees(d.cost)}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function LeaveEditor({
  technician,
  leave,
  month,
  editable,
  busy,
  run,
  api,
}: {
  technician: Technician;
  leave: TechnicianLeave[];
  month: string;
  editable: boolean;
  busy: boolean;
  run: (action: () => Promise<unknown>) => Promise<boolean>;
  api: VehicleServiceApi;
}) {
  const [day, setDay] = useState('');
  const [portion, setPortion] = useState<TechnicianLeave['portion']>('full');
  const [note, setNote] = useState('');
  return (
    <div className="flex flex-col gap-3 border-t border-genie-border pt-3">
      <h5 className="text-base font-semibold leading-[1.4] text-genie-text">Leave and absence</h5>
      {leave.length === 0 ? (
        <p className="text-sm text-genie-text-secondary">No leave recorded this month.</p>
      ) : (
        <ul className="flex flex-col gap-1 text-sm">
          {[...leave]
            .sort((a, b) => a.day.localeCompare(b.day))
            .map((l) => (
              <li key={l.id} className="flex flex-wrap items-center gap-2">
                <span className="text-genie-text">
                  {dayLabel(l.day)} · {l.portion === 'full' ? 'full day' : 'half day'}
                </span>
                {l.note && <span className="text-genie-text-secondary">{l.note}</span>}
                {editable && (
                  <ConfirmButton link danger disabled={busy} question={`Remove the leave on ${dayLabel(l.day)}?`} confirmLabel="Remove" onConfirm={() => run(() => api.removeLeave(l.id))}>
                    Remove
                  </ConfirmButton>
                )}
              </li>
            ))}
        </ul>
      )}
      {editable && (
        <div className="flex flex-wrap items-end gap-4">
          <Field label="Day" className="basis-44">
            <input type="date" className={field} value={day} min={`${month}-01`} onChange={(e) => setDay(e.target.value)} />
          </Field>
          <div className="flex flex-col gap-1">
            <span className="text-sm text-genie-text-secondary">How long</span>
            <div className="grid grid-cols-2 gap-2" role="group" aria-label="How long">
              {(['full', 'half'] as const).map((p) => (
                <button key={p} type="button" aria-pressed={portion === p} className={portion === p ? 'genie-choice-selected' : 'genie-choice'} onClick={() => setPortion(p)}>
                  {p === 'full' ? 'Full day' : 'Half day'}
                </button>
              ))}
            </div>
          </div>
          <Field label="Note (if any)" className="basis-56">
            <input className={field} value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} />
          </Field>
          <button
            type="button"
            className="genie-btn-secondary"
            disabled={busy || !day}
            onClick={async () => {
              if (await run(() => api.recordLeave({ technician_id: technician.id, day, portion, note: note.trim() || null }))) {
                setDay('');
                setNote('');
              }
            }}
          >
            Record leave
          </button>
        </div>
      )}
    </div>
  );
}

function CostEditor({
  technician,
  costs,
  busy,
  run,
  api,
}: {
  technician: Technician;
  costs: TechnicianCost[];
  busy: boolean;
  run: (action: () => Promise<unknown>) => Promise<boolean>;
  api: VehicleServiceApi;
}) {
  const [amount, setAmount] = useState('');
  const [from, setFrom] = useState('');
  const [note, setNote] = useState('');
  const value = Number(amount);
  const valid = amount.trim() !== '' && Number.isFinite(value) && value >= 0 && Boolean(from);
  return (
    <div className="flex flex-col gap-3 border-t border-genie-border pt-3">
      <h5 className="text-base font-semibold leading-[1.4] text-genie-text">Monthly cost</h5>
      <p className="text-xs text-genie-text-secondary">Salary plus benefits. Only Admin and Accounts see this. A new amount applies from its date; earlier months keep the old cost.</p>
      {costs.length > 0 && (
        <ul className="flex flex-col gap-1 text-sm">
          {[...costs]
            .sort((a, b) => b.effective_from.localeCompare(a.effective_from) || b.set_at.localeCompare(a.set_at))
            .map((c) => (
              <li key={c.id} className="flex flex-wrap gap-2">
                <span className="text-genie-text">
                  {wholeRupees(c.monthly_cost)} a month from {new Date(`${c.effective_from}T00:00:00`).toLocaleDateString()}
                </span>
                {c.note && <span className="text-genie-text-secondary">{c.note}</span>}
              </li>
            ))}
        </ul>
      )}
      <div className="flex flex-wrap items-end gap-4">
        <Field label="Monthly cost (₹)" className="basis-44">
          <input className={field} inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
        </Field>
        <Field label="From" className="basis-44">
          <input type="date" className={field} value={from} onChange={(e) => setFrom(e.target.value)} />
        </Field>
        <Field label="Note (if any)" className="basis-56">
          <input className={field} value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} />
        </Field>
        <button
          type="button"
          className="genie-btn-secondary"
          disabled={busy || !valid}
          onClick={async () => {
            if (await run(() => api.saveTechnicianCost({ technician_id: technician.id, monthly_cost: value, effective_from: from, note: note.trim() || null }))) {
              setAmount('');
              setFrom('');
              setNote('');
            }
          }}
        >
          Save cost
        </button>
      </div>
    </div>
  );
}
