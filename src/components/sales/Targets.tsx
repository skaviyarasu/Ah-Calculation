import React, { useEffect, useMemo, useState } from 'react';
import { inr } from '../../lib/priceCalculator/index.ts';
import { kwhText } from '../../lib/energy/index.ts';
import type { Order, Target, TargetInput, TargetRow } from '../../lib/salesTargets/index.ts';
import { achieved, addMonths, cleanTarget, isOffList, monthEnd, monthName, percentOf, remaining, targetProblem, thisMonth, toTargetInput } from '../../lib/salesTargets/index.ts';
import type { OrdersApi } from './Orders.tsx';
import { OrderItem } from './Orders.tsx';
import { ErrorBox, Field, KindNotice, LinkButton, errorText, field } from '../vehicleService/ui.tsx';

type Salesperson = { user_id: string; name: string };

export interface TargetsApi extends OrdersApi {
  listTargets(month: string): Promise<Target[]>;
  setTarget(row: TargetRow): Promise<Target>;
  listOrders(from: string | null, to: string | null): Promise<Order[]>;
  listOrdersToValidate(): Promise<Order[]>;
  listSalespeople(): Promise<Salesperson[]>;
}

function Kpi({ label, value, caption }: { label: string; value: React.ReactNode; caption?: React.ReactNode }) {
  return (
    <div className="genie-kpi">
      <p className="text-sm font-medium text-genie-text-secondary">{label}</p>
      <p className="break-words text-[28px] font-semibold text-genie-text">{value}</p>
      <p className="min-h-[17px] text-xs text-genie-text-secondary">{caption ?? ''}</p>
    </div>
  );
}

const pctText = (p: number | null) => (p === null ? 'no target set' : `${p} % of target`);

/**
 * KAN-145: the month's target in kWh and revenue (before GST) against the orders won. A salesperson sees their
 * own; the admin sets each salesperson's target, sees the team and validates order values.
 */
export default function Targets({ api, me, isAdmin, initial }: { api: TargetsApi; me: { id: string; name: string }; isAdmin: boolean; /** UI audit */ initial?: { month?: string } }) {
  const [month, setMonth] = useState(initial?.month ?? thisMonth());
  const [targets, setTargets] = useState<Target[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [toValidate, setToValidate] = useState<Order[]>([]);
  const [people, setPeople] = useState<Salesperson[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    (async () => {
      try {
        const [t, o, v, sp] = await Promise.all([
          api.listTargets(month),
          api.listOrders(month, monthEnd(month)),
          isAdmin ? api.listOrdersToValidate() : Promise.resolve([] as Order[]),
          isAdmin ? api.listSalespeople() : Promise.resolve([] as Salesperson[]),
        ]);
        if (cancelled) return;
        setTargets(t);
        setOrders(o);
        setToValidate(v);
        setPeople(sp);
      } catch (e) {
        if (!cancelled) setError(errorText(e));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [api, isAdmin, month]);

  const changed = (o: Order) => {
    setOrders((old) => old.map((x) => (x.id === o.id ? o : x)));
    setToValidate((old) => (o.validation === 'validated' ? old.filter((x) => x.id !== o.id) : old.map((x) => (x.id === o.id ? o : x))));
  };
  const deleted = (id: string) => {
    setOrders((old) => old.filter((x) => x.id !== id));
    setToValidate((old) => old.filter((x) => x.id !== id));
  };
  const mine = targets.find((t) => t.owner_id === me.id) ?? null;
  const myOrders = orders.filter((o) => o.owner_id === me.id);

  return (
    <div className="flex flex-col gap-4">
      <ErrorBox message={error} />
      <section className="genie-card">
        <div className="grid grid-cols-[auto_1fr_auto] items-center gap-2">
          <button type="button" className="flex h-12 min-w-12 items-center justify-center gap-1 px-2 text-genie-primary hover:underline" onClick={() => setMonth(addMonths(month, -1))}>
            <span aria-hidden="true">‹</span>
            <span className="max-sm:sr-only">Previous</span>
          </button>
          <h3 className="genie-card-title whitespace-nowrap text-center">{monthName(month)}</h3>
          <button type="button" className="flex h-12 min-w-12 items-center justify-center gap-1 px-2 text-genie-primary hover:underline" onClick={() => setMonth(addMonths(month, 1))}>
            <span className="max-sm:sr-only">Next</span>
            <span aria-hidden="true">›</span>
          </button>
        </div>
        {month !== thisMonth() && (
          <div>
            <LinkButton onClick={() => setMonth(thisMonth())}>Back to this month</LinkButton>
          </div>
        )}
      </section>

      {loading ? (
        <p className="text-sm text-genie-text-secondary">Loading…</p>
      ) : (
        <>
          {(!isAdmin || mine) && <MyMonth target={mine} orders={orders} me={me} month={month} />}
          {isAdmin && <TeamTargets api={api} month={month} people={people} targets={targets} orders={orders} onSaved={(t) => setTargets((old) => [...old.filter((x) => x.owner_id !== t.owner_id), t])} onError={setError} />}
          {isAdmin && toValidate.length > 0 && (
            <section className="genie-card">
              <div>
                <h3 className="genie-card-title">Order values to validate ({toValidate.length})</h3>
                <p className="text-xs text-genie-text-secondary">All months, oldest first. Orders already count; validating does not change the target. Off the price list first.</p>
              </div>
              <ul className="flex flex-col divide-y divide-genie-border">
                {[...toValidate]
                  .sort((a, b) => Number(isOffList(b)) - Number(isOffList(a)))
                  .map((o) => (
                    <OrderItem key={o.id} api={api} order={o} isAdmin showLead onChanged={changed} onDeleted={deleted} onError={setError} />
                  ))}
              </ul>
            </section>
          )}
          <section className="genie-card">
            <h3 className="genie-card-title">
              {isAdmin ? 'All orders' : 'My orders'} in {monthName(month)} ({isAdmin ? orders.length : myOrders.length})
            </h3>
            {(isAdmin ? orders : myOrders).length === 0 ? (
              <p className="text-sm text-genie-text-secondary">No orders this month. Record an order on the lead's page (Leads).</p>
            ) : (
              <ul className="flex flex-col divide-y divide-genie-border">
                {(isAdmin ? orders : myOrders).map((o) => (
                  <OrderItem key={o.id} api={api} order={o} isAdmin={isAdmin} showLead onChanged={changed} onDeleted={deleted} onError={setError} />
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </div>
  );
}

function MyMonth({ target, orders, me, month }: { target: Target | null; orders: Order[]; me: { id: string }; month: string }) {
  const a = achieved(orders, me.id, month);
  return (
    <section className="genie-card">
      <div>
        <h3 className="genie-card-title">My target</h3>
        <p className="text-xs text-genie-text-secondary">Orders count on the order date, before GST. Delivered and paid are shown on each order.</p>
      </div>
      {!target && <KindNotice title={`No target for ${monthName(month)} yet`} next="The admin sets the month's kWh and revenue target." />}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Kpi
          label={target ? `kWh won of ${kwhText(target.kwh_target)}` : 'kWh won'}
          value={kwhText(a.kwh)}
          caption={target ? `${pctText(percentOf(a.kwh, target.kwh_target))} · ${kwhText(remaining(a.kwh, target.kwh_target))} to go` : `${a.orders} orders`}
        />
        <Kpi
          label={target ? `Revenue won of ${inr(target.revenue_target)}` : 'Revenue won'}
          value={inr(a.revenue)}
          caption={target ? `${pctText(percentOf(a.revenue, target.revenue_target))} · ${inr(remaining(a.revenue, target.revenue_target))} to go` : 'before GST'}
        />
      </div>
      <p className="text-sm text-genie-text-secondary">
        New customers {kwhText(a.newKwh)} ({inr(a.newRevenue)}) · repeat {kwhText(a.repeatKwh)} ({inr(a.repeatRevenue)}) · LFP {kwhText(a.lfpKwh)}
        {target?.lfp_kwh !== null && target?.lfp_kwh !== undefined ? ` of ${kwhText(target.lfp_kwh)}` : ''} · NMC {kwhText(a.nmcKwh)}
        {target?.nmc_kwh !== null && target?.nmc_kwh !== undefined ? ` of ${kwhText(target.nmc_kwh)}` : ''}
        {a.notValidated ? ` · ${a.notValidated} ${a.notValidated === 1 ? 'order' : 'orders'} not validated yet` : ''}
      </p>
    </section>
  );
}

function TeamTargets({
  api,
  month,
  people,
  targets,
  orders,
  onSaved,
  onError,
}: {
  api: TargetsApi;
  month: string;
  people: Salesperson[];
  targets: Target[];
  orders: Order[];
  onSaved: (t: Target) => void;
  onError: (m: string | null) => void;
}) {
  const [editing, setEditing] = useState<string | null>(null);
  const team = achieved(orders, null, month);
  const totalKwh = targets.reduce((a, t) => a + Number(t.kwh_target), 0);
  const totalRevenue = targets.reduce((a, t) => a + Number(t.revenue_target), 0);
  const rows = useMemo(() => {
    const ids = new Set([...people.map((p) => p.user_id), ...targets.map((t) => t.owner_id), ...orders.map((o) => o.owner_id)]);
    return [...ids].map((id) => ({ id, name: people.find((p) => p.user_id === id)?.name ?? 'Former salesperson' })).sort((a, b) => a.name.localeCompare(b.name));
  }, [people, targets, orders]);

  return (
    <section className="genie-card">
      <div>
        <h3 className="genie-card-title">Team targets for {monthName(month)}</h3>
        <p className="text-xs text-genie-text-secondary">
          Team: {kwhText(team.kwh)} of {kwhText(totalKwh)} · {inr(team.revenue)} of {inr(totalRevenue)} before GST · new {kwhText(team.newKwh)}, repeat {kwhText(team.repeatKwh)} · LFP {kwhText(team.lfpKwh)}, NMC {kwhText(team.nmcKwh)}
        </p>
      </div>
      {rows.length === 0 ? (
        <p className="text-sm text-genie-text-secondary">No salespeople yet. Give someone the Sales role in Admin.</p>
      ) : (
        <ul className="flex flex-col divide-y divide-genie-border">
          {rows.map((r) => {
            const t = targets.find((x) => x.owner_id === r.id) ?? null;
            const a = achieved(orders, r.id, month);
            return (
              <li key={r.id} className="flex flex-col gap-2 py-3">
                <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                  <span className="font-medium text-genie-text">{r.name}</span>
                  <span className="text-sm text-genie-text">
                    <span className="font-semibold">{kwhText(a.kwh)}</span>
                    {t ? ` of ${kwhText(t.kwh_target)} (${percentOf(a.kwh, t.kwh_target)} %)` : ''} · {inr(a.revenue)}
                    {t ? ` of ${inr(t.revenue_target)} (${percentOf(a.revenue, t.revenue_target)} %)` : ''}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-genie-text-secondary">
                  <span>{t ? (t.lfp_kwh !== null ? `Split: LFP ${kwhText(t.lfp_kwh)}, NMC ${kwhText(t.nmc_kwh ?? 0)}` : 'No LFP / NMC split') : 'No target set'}</span>
                  <LinkButton onClick={() => setEditing(editing === r.id ? null : r.id)}>{editing === r.id ? 'Close' : t ? 'Change target' : 'Set target'}</LinkButton>
                </div>
                {editing === r.id && (
                  <TargetForm
                    key={`${r.id}-${month}`}
                    api={api}
                    ownerId={r.id}
                    name={r.name}
                    month={month}
                    target={t}
                    onSaved={(saved) => {
                      onSaved(saved);
                      setEditing(null);
                    }}
                    onError={onError}
                  />
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function TargetForm({ api, ownerId, name, month, target, onSaved, onError }: { api: TargetsApi; ownerId: string; name: string; month: string; target: Target | null; onSaved: (t: Target) => void; onError: (m: string | null) => void }) {
  const [draft, setDraft] = useState<TargetInput>(toTargetInput(target));
  const [busy, setBusy] = useState(false);
  const [tried, setTried] = useState(false);
  const problem = targetProblem(draft);
  const save = async () => {
    setTried(true);
    if (problem) return;
    setBusy(true);
    onError(null);
    try {
      onSaved(await api.setTarget(cleanTarget(ownerId, month, draft)));
    } catch (e) {
      onError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="flex flex-col gap-3 rounded-genie-md border border-genie-border p-3">
      <p className="text-sm font-medium text-genie-text">
        {name}, {monthName(month)}
      </p>
      <div className="flex flex-wrap items-end gap-3">
        <Field label="kWh target" className="basis-32 grow">
          <input className={field} inputMode="decimal" autoComplete="off" placeholder="120" value={draft.kwh} onChange={(e) => setDraft({ ...draft, kwh: e.target.value })} />
        </Field>
        <Field label="Revenue target before GST (₹)" className="basis-48 grow">
          <input className={field} inputMode="decimal" autoComplete="off" placeholder="1400000" value={draft.revenue} onChange={(e) => setDraft({ ...draft, revenue: e.target.value })} />
        </Field>
        <Field label="LFP kWh (optional)" className="basis-32 grow">
          <input className={field} inputMode="decimal" autoComplete="off" value={draft.lfp} onChange={(e) => setDraft({ ...draft, lfp: e.target.value })} />
        </Field>
        <Field label="NMC kWh (optional)" className="basis-32 grow">
          <input className={field} inputMode="decimal" autoComplete="off" value={draft.nmc} onChange={(e) => setDraft({ ...draft, nmc: e.target.value })} />
        </Field>
      </div>
      <div>
        <button type="button" className="genie-btn-secondary" disabled={busy} onClick={save}>
          Save target
        </button>
      </div>
      {tried && problem && <KindNotice title="Target not saved yet" next={problem} />}
    </div>
  );
}
