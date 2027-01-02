import React, { useEffect, useState } from 'react';
import type { Pack, Rate, Warranty } from '../../lib/priceCalculator/index.ts';
import { defaultWarranty, inr, isOffered, notSoldWith, offeredWarranties, packLabel, sortPacks, warrantyText } from '../../lib/priceCalculator/index.ts';
import { kwhText } from '../../lib/energy/index.ts';
import type { Lead } from '../../lib/salesLeads/index.ts';
import type { Order, OrderInput, OrderLineInput, OrderRow, Validation } from '../../lib/salesTargets/index.ts';
import { VALIDATION_LABELS, cleanOrder, isOffList, offList, orderPreview, orderProblem, startLines } from '../../lib/salesTargets/index.ts';
import { ConfirmButton, Field, KindNotice, LinkButton, errorText, field } from '../vehicleService/ui.tsx';
import VoiceInput from '../VoiceInput.tsx';

/** KAN-145: orders on a lead. */
export interface OrdersApi {
  listLeadOrders(leadId: string): Promise<Order[]>;
  placeOrder(leadId: string, order: OrderRow): Promise<Order>;
  updateOrder(id: string, change: Partial<Pick<Order, 'value_excl_gst' | 'order_date' | 'note' | 'delivered_on' | 'paid_on'>>): Promise<Order>;
  validateOrder(id: string, validation: Validation, note: string | null): Promise<Order>;
  deleteOrder(id: string): Promise<void>;
  /** KAN-232: warranty options with their prices. */
  listWarranties(): Promise<Warranty[]>;
}

/** KAN-232: the warranty options, loaded once; null while loading. */
export function useWarranties(api: { listWarranties(): Promise<Warranty[]> }, onError: (m: string | null) => void): Warranty[] | null {
  const [all, setAll] = useState<Warranty[] | null>(null);
  useEffect(() => {
    let cancelled = false;
    api.listWarranties().then(
      (w) => !cancelled && setAll(w),
      (e) => {
        if (cancelled) return;
        setAll([]);
        onError(errorText(e));
      }
    );
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api]);
  return all;
}

/** Today in India, "2026-12-16". */
export const todayIso = (now = new Date()) => new Date(now.getTime() + 330 * 60000).toISOString().slice(0, 10);
export const dateText = (iso: string) => new Date(`${iso}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
const num = (n: number) => String(Number(n));

function useRun(onError: (m: string | null) => void) {
  const [busy, setBusy] = useState(false);
  const run = async (f: () => Promise<void>) => {
    setBusy(true);
    onError(null);
    try {
      await f();
    } catch (e) {
      onError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  return { busy, run };
}

export function ValidationPill({ order }: { order: Pick<Order, 'validation'> }) {
  const look =
    order.validation === 'validated'
      ? 'border-genie-success-border bg-genie-success-bg text-genie-success-fg'
      : order.validation === 'discuss'
        ? 'border-genie-warning-border bg-genie-warning-bg text-genie-warning-fg'
        : 'border-genie-border bg-genie-muted text-genie-text-secondary';
  return <span className={`genie-pill ${look}`}>{VALIDATION_LABELS[order.validation]}</span>;
}

/** "8.3 % below the price list (₹1,38,992.00)" or null when on the list or unknown. */
export function offListText(order: Pick<Order, 'value_excl_gst' | 'list_value'>): string | null {
  const d = offList(order);
  if (d === null || !isOffList(order)) return null;
  return `${Math.abs(d)} % ${d < 0 ? 'below' : 'above'} the price list (${inr(order.list_value as number)})`;
}

/**
 * One order: date, kWh, value before GST, new or repeat, validation; off the price list highlighted.
 * Delivered and paid can be marked; the admin validates; a pending order can be deleted.
 */
export function OrderItem({
  api,
  order,
  isAdmin,
  showLead,
  onChanged,
  onDeleted,
  onError,
}: {
  api: OrdersApi;
  order: Order;
  isAdmin: boolean;
  showLead?: boolean;
  onChanged: (o: Order) => void;
  onDeleted: (id: string) => void;
  onError: (m: string | null) => void;
}) {
  const { busy, run } = useRun(onError);
  const [discussing, setDiscussing] = useState(false);
  const [note, setNote] = useState(order.validation_note ?? '');
  const off = offListText(order);
  const today = todayIso();
  const set = (change: Parameters<OrdersApi['updateOrder']>[1]) => run(async () => onChanged(await api.updateOrder(order.id, change)));
  const validate = (v: Validation, n: string | null) =>
    run(async () => {
      onChanged(await api.validateOrder(order.id, v, n));
      setDiscussing(false);
    });

  return (
    <li className="flex flex-col gap-2 py-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <span className="font-medium text-genie-text">
          {showLead ? `${order.lead_name ?? 'Lead now with another salesperson'} · ` : ''}
          {dateText(order.order_date)}
        </span>
        <span className="text-sm text-genie-text">
          <span className="font-semibold">{kwhText(order.kwh)}</span> · {inr(order.value_excl_gst)} before GST
        </span>
      </div>
      <p className="text-sm text-genie-text-secondary">
        {order.lines.map((l) => `${l.quantity} × ${packLabel(l)}`).join(', ')}
        {order.warranty_name ? ` · ${order.warranty_name}` : ''}
        {order.price_list_id ? ' · from a price list' : ''}
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <span className={`genie-pill ${order.is_repeat ? 'border-genie-info-border bg-genie-info-bg text-genie-info-fg' : 'border-genie-border bg-genie-muted text-genie-text-secondary'}`}>{order.is_repeat ? 'Repeat' : 'New'}</span>
        <ValidationPill order={order} />
        {off && <span className="text-sm font-medium text-genie-warning-fg">{off}</span>}
      </div>
      {order.note && <p className="text-sm text-genie-text-secondary">Note: {order.note}</p>}
      {order.validation === 'discuss' && order.validation_note && <KindNotice title="Admin: needs discussion" next={order.validation_note} />}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-genie-text-secondary">
        {order.delivered_on ? (
          <span>
            Delivered {dateText(order.delivered_on)}{' '}
            <LinkButton disabled={busy} onClick={() => set({ delivered_on: null })}>
              Undo
            </LinkButton>
          </span>
        ) : (
          <LinkButton disabled={busy || today < order.order_date} onClick={() => set({ delivered_on: today })}>
            Delivered today
          </LinkButton>
        )}
        {order.paid_on ? (
          <span>
            Paid {dateText(order.paid_on)}{' '}
            <LinkButton disabled={busy} onClick={() => set({ paid_on: null })}>
              Undo
            </LinkButton>
          </span>
        ) : (
          <LinkButton disabled={busy || today < order.order_date} onClick={() => set({ paid_on: today })}>
            Paid today
          </LinkButton>
        )}
        {isAdmin && order.validation !== 'validated' && (
          <LinkButton disabled={busy} onClick={() => validate('validated', null)}>
            Validate value
          </LinkButton>
        )}
        {isAdmin && order.validation !== 'discuss' && (
          <LinkButton disabled={busy} onClick={() => setDiscussing(!discussing)}>
            Needs discussion
          </LinkButton>
        )}
        {(isAdmin || order.validation === 'pending') && (
          <ConfirmButton link danger question={`Delete the order of ${dateText(order.order_date)} (${kwhText(order.kwh)})? It stops counting toward the target.`} confirmLabel="Delete order" disabled={busy} onConfirm={() => run(async () => { await api.deleteOrder(order.id); onDeleted(order.id); })}>
            Delete
          </ConfirmButton>
        )}
      </div>
      {discussing && (
        <div className="flex flex-wrap items-end gap-3">
          <Field label="What to discuss" className="basis-72 grow">
            <VoiceInput voiceLabel="Note" value={note} maxLength={500} autoComplete="off" placeholder="Below the price list without approval…" onValueChange={(v) => setNote(v)} />
          </Field>
          <button type="button" className="genie-btn-secondary" disabled={busy || !note.trim()} onClick={() => validate('discuss', note.trim())}>
            Save
          </button>
        </div>
      )}
    </li>
  );
}

const emptyOrder = (lead: Lead): OrderInput => ({ date: todayIso(), lines: startLines(lead.needs ?? [], lead.pack_ids), value: '', note: '' });

/** Orders on a lead and placing a new one (KAN-145). */
export function LeadOrdersCard({
  api,
  lead,
  packs,
  rates,
  isAdmin,
  onOrdersChanged,
  onPlaced,
  onError,
}: {
  api: OrdersApi;
  lead: Lead;
  packs: Pack[];
  rates: Rate[];
  isAdmin: boolean;
  /** How many orders the lead has (a lead with orders cannot be deleted). */
  onOrdersChanged: (count: number) => void;
  /** An order was placed: the lead is now a customer. */
  onPlaced: () => void;
  onError: (m: string | null) => void;
}) {
  const [orders, setOrders] = useState<Order[] | null>(null);
  const [draft, setDraft] = useState<OrderInput | null>(null);
  const [tried, setTried] = useState(false);
  const { busy, run } = useRun(onError);
  const warranties = useWarranties(api, onError);
  const offeredW = offeredWarranties(warranties ?? []);
  const chosenW = (draft?.warranty_id ? (warranties ?? []).find((w) => w.id === draft.warranty_id) : null) ?? defaultWarranty(warranties ?? []);
  const priceRates: Rate[] = warranties ? chosenW?.rates ?? [] : rates;

  useEffect(() => {
    let cancelled = false;
    api.listLeadOrders(lead.id).then(
      (o) => {
        if (cancelled) return;
        setOrders(o);
        onOrdersChanged(o.length);
      },
      (e) => !cancelled && onError(errorText(e))
    );
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api, lead.id]);

  const update = (next: Order[]) => {
    setOrders(next);
    onOrdersChanged(next.length);
  };
  const offered = sortPacks(packs.filter((p) => isOffered(p, chosenW) || draft?.lines.some((l) => l.pack_id === p.id)));
  const preview = draft ? orderPreview(draft.lines, packs, priceRates) : null;
  const problem = draft ? orderProblem(draft, todayIso()) ?? notSoldWith(draft.lines.map((l) => l.pack_id), packs, chosenW) : null;
  const noListValue = !!draft && !problem && draft.value.trim() === '' && preview?.listValue === null;
  const setLine = (i: number, line: OrderLineInput) => draft && setDraft({ ...draft, lines: draft.lines.map((l, j) => (j === i ? line : l)) });

  const save = () => {
    setTried(true);
    if (!draft || problem || noListValue || !preview) return;
    return run(async () => {
      const placed = await api.placeOrder(lead.id, cleanOrder({ ...draft, warranty_id: chosenW?.id ?? '' }, preview.listValue));
      update([placed, ...(orders ?? [])]);
      setDraft(null);
      setTried(false);
      onPlaced();
    });
  };

  return (
    <section className="genie-card">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="genie-card-title">Orders from {lead.name}</h3>
          <p className="text-xs text-genie-text-secondary">An order counts toward the target of its month at once, for the lead's salesperson. Value before GST, as agreed with the customer.</p>
        </div>
        {!draft && (
          <button type="button" className="genie-btn-secondary" onClick={() => setDraft(emptyOrder(lead))}>
            Record an order
          </button>
        )}
      </div>

      {draft && preview && (
        <div className="flex flex-col gap-3 rounded-genie-md border border-genie-border p-3">
          <p className="text-sm font-medium text-genie-text">New order</p>
          {draft.lines.map((l, i) => (
            <div key={i} className="flex flex-wrap items-end gap-3">
              <Field label="Battery" className="basis-56 grow">
                <select className={field} value={l.pack_id} onChange={(e) => setLine(i, { ...l, pack_id: e.target.value })}>
                  <option value="">Choose…</option>
                  {offered.map((p) => (
                    <option key={p.id} value={p.id}>
                      {packLabel(p)}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="How many" className="basis-28">
                <input className={field} inputMode="numeric" autoComplete="off" value={l.quantity} onChange={(e) => setLine(i, { ...l, quantity: e.target.value })} />
              </Field>
              {draft.lines.length > 1 && (
                <LinkButton danger onClick={() => setDraft({ ...draft, lines: draft.lines.filter((_, j) => j !== i) })}>
                  Remove
                </LinkButton>
              )}
            </div>
          ))}
          <div>
            <LinkButton onClick={() => setDraft({ ...draft, lines: [...draft.lines, { pack_id: '', quantity: '' }] })}>+ Another battery</LinkButton>
          </div>
          {offeredW.length > 1 && (
            <Field label="Warranty sold" className="w-full max-w-md">
              <select className={field} value={chosenW?.id ?? ''} onChange={(e) => setDraft({ ...draft, warranty_id: e.target.value })}>
                {offeredW.map((w) => (
                  <option key={w.id} value={w.id}>
                    {warrantyText(w)}
                  </option>
                ))}
              </select>
            </Field>
          )}
          <p className="text-sm text-genie-text-secondary">
            {preview.count} {preview.count === 1 ? 'battery' : 'batteries'} · <span className="font-semibold text-genie-text">{kwhText(preview.kwh)}</span>
            {preview.listValue !== null ? ` · price list ${inr(preview.listValue)} before GST${chosenW ? ` (${chosenW.name})` : ''}` : ` · no price per Wh for one of the chemistries${chosenW ? ` with ${chosenW.name}` : ''}`}
          </p>
          <div className="flex flex-wrap items-end gap-3">
            <Field label="Order date" className="basis-44">
              <input className={field} type="date" max={todayIso()} value={draft.date} onChange={(e) => setDraft({ ...draft, date: e.target.value })} />
            </Field>
            <Field label="Order value before GST (₹)" className="basis-56 grow">
              <input
                className={field}
                inputMode="decimal"
                autoComplete="off"
                placeholder={preview.listValue !== null ? `${num(preview.listValue)} (price list)` : 'Agreed value'}
                value={draft.value}
                onChange={(e) => setDraft({ ...draft, value: e.target.value })}
              />
            </Field>
            <Field label="Note (optional)" className="basis-56 grow">
              <VoiceInput voiceLabel="Note" maxLength={500} autoComplete="off" placeholder="Discount agreed, delivery terms…" value={draft.note} onValueChange={(v) => setDraft({ ...draft, note: v })} />
            </Field>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <button type="button" className="genie-btn-secondary" disabled={busy} onClick={save}>
              Save order
            </button>
            <LinkButton
              onClick={() => {
                setDraft(null);
                setTried(false);
              }}
            >
              Cancel
            </LinkButton>
          </div>
          {tried && problem && <KindNotice title="Order not saved yet" next={problem} />}
          {tried && !problem && noListValue && <KindNotice title="Order not saved yet" next="There is no price per Wh for one of the batteries: type the agreed order value." />}
        </div>
      )}

      {orders === null ? (
        <p className="text-sm text-genie-text-secondary">Loading orders…</p>
      ) : orders.length === 0 ? (
        <p className="text-sm text-genie-text-secondary">No orders yet.</p>
      ) : (
        <ul className="flex flex-col divide-y divide-genie-border">
          {orders.map((o) => (
            <OrderItem
              key={o.id}
              api={api}
              order={o}
              isAdmin={isAdmin}
              onChanged={(c) => update(orders.map((x) => (x.id === c.id ? c : x)))}
              onDeleted={(id) => update(orders.filter((x) => x.id !== id))}
              onError={onError}
            />
          ))}
        </ul>
      )}
    </section>
  );
}
