import React, { useCallback, useEffect, useMemo, useState } from 'react';
import type { PackModel } from '../../lib/production/index.ts';
import { modelLabel } from '../../lib/production/index.ts';
import { loadErrorText, readWithRetry, unsavedText } from '../../lib/connection.ts';
import type { Block, BlockLine, BlockRequest, BlockState, OrderLineInput, StockCount, StockRow, StockStage, Unit } from '../../lib/supermarket/index.ts';
import { STAGE_LABEL, blockState, checkOrder, isOpenBlock, loadProblem, orderProblem, requestText, serialList, stockRows, timeLeft } from '../../lib/supermarket/index.ts';
import type { OrderTerms, Warranty } from '../../lib/billing/index.ts';
import { hasAllPrices, warrantyText } from '../../lib/billing/index.ts';
import { inr } from '../../lib/priceCalculator/index.ts';
import type { CustomersApi } from '../billing/Terms.tsx';
import { TermsForm } from '../billing/Terms.tsx';
import { Tabs, showDate } from '../production/productionParts.tsx';
import { ConfirmButton, ErrorBox, Field, KindNotice, LinkButton, errorText, field } from '../vehicleService/ui.tsx';

export interface SupermarketData {
  models: PackModel[];
  stock: StockCount[];
  /** a salesperson: own blocks only (the database decides) */
  blocks: Block[];
  lines: BlockLine[];
  /** work order requests of orders that were short */
  requests: BlockRequest[];
  units: Unit[];
  /** customer, prices and billing of the orders (sales: the own ones; sales admin: all) */
  terms: OrderTerms[];
  /** who blocked: user id -> name */
  names: Record<string, string>;
}

export interface SupermarketApi extends CustomersApi {
  load(): Promise<SupermarketData>;
  block(customer: string, lines: { pack_model_id: string; wanted: number; block: number }[], note: string): Promise<string>;
  /** neededOn ('' = not said): for what is short, sent to the planner as a work order request */
  confirm(blockId: string, neededOn: string): Promise<void>;
  /** customer, and price of one battery before GST and warranty for each model; also for what has left but is not billed */
  setTerms(blockId: string, customerId: string, prices: Record<string, number>, warranty: Record<string, Warranty>): Promise<void>;
  /** nothing is free: the whole order goes to the planner */
  askWorkOrder(customer: string, lines: { pack_model_id: string; quantity: number }[], neededOn: string, note: string): Promise<string>;
  release(blockId: string, reason: string): Promise<void>;
  extend(blockId: string): Promise<void>;
  loadStock(modelId: string, stage: StockStage, quantity: number, serials: string[]): Promise<number>;
  markPacked(unitIds: string[]): Promise<void>;
  dispatch(unitIds: string[]): Promise<void>;
  remove(unitId: string, reason: string): Promise<void>;
  free(unitId: string, reason: string): Promise<void>;
}

export interface SupermarketAccess {
  /** sales: check an order, block stock */
  canBlock: boolean;
  /** sales admin: every block, more time */
  canLead: boolean;
  /** production planner or admin: load, correct, dispatch */
  canManage: boolean;
  /** production team: mark packed */
  canPack: boolean;
}

export type SupermarketTab = 'stock' | 'blocks' | 'store';
type Act = (fn: () => Promise<unknown>) => Promise<boolean>;
const RELOAD_MS = 60000;
const count = (n: number) => `${n} ${n === 1 ? 'battery' : 'batteries'}`;

/**
 * Supermarket (phase 1). Tabs: Stock (free, blocked, reserved per battery; check an order and block for 1 hour), Blocks
 * (time left, confirm, release; the planner marks dispatched) and Store (first load, packing, corrections).
 */
export default function Supermarket({ api, access, meId, nowMs, initialTab }: { api: SupermarketApi; access: SupermarketAccess; meId: string | null; nowMs?: number; initialTab?: SupermarketTab }) {
  const [data, setData] = useState<SupermarketData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState<SupermarketTab>(initialTab ?? 'stock');
  const [ticker, setTicker] = useState(() => Date.now());
  const now = nowMs ?? ticker;
  const canStore = access.canManage || access.canPack;

  const reload = useCallback(async (): Promise<string | null> => {
    try {
      setData(await readWithRetry(() => api.load(), errorText));
      setTicker(Date.now());
      return null;
    } catch (e) {
      return loadErrorText(errorText(e));
    }
  }, [api]);
  useEffect(() => {
    let stopped = false;
    const refresh = () => {
      if (document.visibilityState !== 'hidden') reload().then((problem) => !stopped && setError(problem));
    };
    refresh();
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener('online', refresh);
    const every = nowMs ? undefined : setInterval(refresh, RELOAD_MS);
    const tick = nowMs ? undefined : setInterval(() => setTicker(Date.now()), 15000);
    return () => {
      stopped = true;
      document.removeEventListener('visibilitychange', refresh);
      window.removeEventListener('online', refresh);
      clearInterval(every);
      clearInterval(tick);
    };
  }, [reload, nowMs]);

  /** Loads again after a failure too: the stock changed, or it is not known whether it was saved. */
  const act: Act = async (fn) => {
    setBusy(true);
    setDone(null);
    let problem: string | null = null;
    try {
      await fn();
    } catch (e) {
      problem = unsavedText(errorText(e));
    }
    const loadProblemText = await reload();
    setError(problem ?? loadProblemText);
    setBusy(false);
    return !problem;
  };

  const rows = useMemo(() => (data ? stockRows(data.models, data.stock) : []), [data]);
  const openBlocks = data?.blocks.filter((b) => isOpenBlock(blockState(b, now))).length ?? 0;

  if (!data)
    return (
      <div className="flex flex-col gap-4">
        <ErrorBox message={error} />
        {error ? (
          <button type="button" className="genie-btn-secondary self-start" onClick={() => { setError(null); reload().then(setError); }}>
            Try again
          </button>
        ) : (
          <p className="text-sm text-genie-text-secondary">Loading the supermarket…</p>
        )}
      </div>
    );

  const seesAll = access.canLead || canStore;
  const tabs: { id: SupermarketTab; label: string }[] = [
    { id: 'stock', label: 'Stock' },
    { id: 'blocks', label: `${seesAll ? 'Blocks' : 'My blocks'}${openBlocks ? ` (${openBlocks})` : ''}` },
    ...(canStore ? [{ id: 'store' as const, label: 'Store' }] : []),
  ];
  return (
    <div className="flex flex-col gap-4">
      <Tabs label="Supermarket" tabs={tabs} value={tab} onPick={(t) => { setTab(t); setError(null); setDone(null); }} />
      <ErrorBox message={error} />
      {done && (
        <p role="status" className="rounded-genie-md border border-genie-success-border bg-genie-success-bg px-4 py-3 text-sm text-genie-success-fg">
          {done}
        </p>
      )}
      {tab === 'stock' && (
        <>
          {access.canBlock && (
            <OrderCheck
              rows={rows}
              busy={busy}
              onBlock={async (customer, lines, note) => {
                const ok = await act(() => api.block(customer, lines, note));
                if (ok) {
                  setTab('blocks');
                  setDone(`${count(lines.reduce((n, l) => n + l.block, 0))} blocked for 1 hour for ${customer}. Confirm the order with its price before the time is over.`);
                }
                return ok;
              }}
              onAsk={async (customer, lines, neededOn, note) => {
                const ok = await act(() => api.askWorkOrder(customer, lines, neededOn, note));
                if (ok) {
                  setTab('blocks');
                  setDone(`The order of ${count(lines.reduce((n, l) => n + l.quantity, 0))} for ${customer} went to the production planner. Now add the dealer and the price below.`);
                }
                return ok;
              }}
            />
          )}
          <StockList rows={rows} />
        </>
      )}
      {tab === 'blocks' && <Blocks api={api} data={data} access={access} meId={meId} seesAll={seesAll} busy={busy} act={act} now={now} />}
      {tab === 'store' && canStore && <Store api={api} data={data} access={access} busy={busy} act={act} now={now} onDone={setDone} />}
    </div>
  );
}

function StockList({ rows }: { rows: StockRow[] }) {
  const [showEmpty, setShowEmpty] = useState(false);
  const withStock = rows.filter((r) => r.total > 0);
  const empty = rows.length - withStock.length;
  const sum = (pick: (r: StockRow) => number) => rows.reduce((n, r) => n + pick(r), 0);
  return (
    <section className="genie-card">
      <h3 className="genie-card-title">Stock now</h3>
      <p className="text-sm text-genie-text-secondary">
        {sum((r) => r.free)} free · {sum((r) => r.blocked)} blocked · {sum((r) => r.reserved)} reserved
      </p>
      {withStock.length === 0 && <KindNotice title="There is no battery in the supermarket yet." next="The production planner loads the first count under Store." />}
      <ul className="flex flex-col divide-y divide-genie-border">
        {(showEmpty ? rows : withStock).map((r) => (
          <li key={r.model.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-3">
            <div className="flex min-w-0 flex-col gap-1">
              <span className="text-sm font-semibold">{modelLabel(r.model)}</span>
              <span className="text-xs text-genie-text-secondary">
                Free: {r.finished} finished, {r.before} before packing
              </span>
              {r.blocked + r.reserved > 0 && (
                <span className="text-xs text-genie-text-secondary">
                  Blocked {r.blocked} · Reserved {r.reserved} · Total {r.total}
                </span>
              )}
            </div>
            <span className={`genie-pill ${r.free ? 'border-genie-success-border bg-genie-success-bg text-genie-success-fg' : 'border-genie-border bg-genie-muted text-genie-text-secondary'}`}>{r.free} free</span>
          </li>
        ))}
      </ul>
      {empty > 0 && (
        <div>
          <LinkButton onClick={() => setShowEmpty(!showEmpty)}>{showEmpty ? 'Hide batteries without stock' : `Show ${empty} without stock`}</LinkButton>
        </div>
      )}
    </section>
  );
}

function OrderCheck({ rows, busy, onBlock, onAsk }: { rows: StockRow[]; busy: boolean; onAsk: (customer: string, lines: { pack_model_id: string; quantity: number }[], neededOn: string, note: string) => Promise<boolean>; onBlock: (customer: string, lines: { pack_model_id: string; wanted: number; block: number }[], note: string) => Promise<boolean> }) {
  const [customer, setCustomer] = useState('');
  const [note, setNote] = useState('');
  const [neededOn, setNeededOn] = useState('');
  const [lines, setLines] = useState<OrderLineInput[]>([{ pack_model_id: '', quantity: '1' }]);
  const [tried, setTried] = useState(false);
  const checked = checkOrder(lines, rows);
  const problem = orderProblem(customer, lines, checked);
  const toBlock = checked.reduce((n, c) => n + c.block, 0);
  const short = checked.reduce((n, c) => n + c.short, 0);
  const setLine = (i: number, patch: Partial<OrderLineInput>) => setLines(lines.map((l, j) => (j === i ? { ...l, ...patch } : l)));
  const nameOf = (id: string) => {
    const row = rows.find((r) => r.model.id === id);
    return row ? modelLabel(row.model) : 'Battery';
  };
  return (
    <section className="genie-card">
      <h3 className="genie-card-title">Check an order</h3>
      {lines.map((l, i) => (
        <div key={i} className="flex flex-wrap items-end gap-3">
          <Field label="Battery" className="basis-64">
            <select className={field} value={l.pack_model_id} onChange={(e) => setLine(i, { pack_model_id: e.target.value })}>
              <option value="">Choose…</option>
              {rows.map((r) => (
                <option key={r.model.id} value={r.model.id}>
                  {modelLabel(r.model)} · {r.free} free
                </option>
              ))}
            </select>
          </Field>
          <Field label="Quantity" className="basis-24">
            <input className={field} inputMode="numeric" value={l.quantity} onChange={(e) => setLine(i, { quantity: e.target.value.replace(/[^0-9]/g, '') })} />
          </Field>
          {lines.length > 1 && (
            <LinkButton danger onClick={() => setLines(lines.filter((_, j) => j !== i))}>
              Remove
            </LinkButton>
          )}
        </div>
      ))}
      <div>
        <LinkButton onClick={() => setLines([...lines, { pack_model_id: '', quantity: '1' }])}>Add another battery</LinkButton>
      </div>
      {checked.length > 0 && (
        <ul className="flex flex-col gap-1 text-sm" aria-label="Result">
          {checked.map((c) => (
            <li key={c.pack_model_id}>
              <span className="font-semibold">{nameOf(c.pack_model_id)}:</span> you need {c.wanted}, {c.block} free
              {c.before > 0 ? ` (${c.finished} finished, ${c.before} before packing)` : ''}
              {c.short > 0 && <span className="font-semibold text-genie-danger-fg">, {c.short} short</span>}
            </li>
          ))}
        </ul>
      )}
      {short > 0 && (
        <KindNotice
          title={`${count(short)} short.`}
          next={toBlock ? 'Block what is free and confirm the order. The rest then goes to the production planner.' : 'Nothing is free to block. Send the order to the production planner.'}
        />
      )}
      {checked.length > 0 && (
        <>
          <div className="flex flex-wrap gap-3">
            <Field label="Dealer or customer name">
              <input className={field} value={customer} maxLength={120} onChange={(e) => setCustomer(e.target.value)} />
            </Field>
            <Field label="Note (optional)">
              <input className={field} value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} />
            </Field>
            {toBlock === 0 && <NeededBy value={neededOn} onChange={setNeededOn} />}
          </div>
          {tried && problem && <KindNotice title={toBlock ? 'Not blocked yet.' : 'Not sent yet.'} next={problem} />}
          <button
            type="button"
            className="genie-btn-primary self-start"
            disabled={busy}
            onClick={async () => {
              setTried(true);
              if (problem) return;
              if (!toBlock) await onAsk(customer.trim(), checked.map((c) => ({ pack_model_id: c.pack_model_id, quantity: c.wanted })), neededOn, note.trim());
              else await onBlock(customer.trim(), checked.map((c) => ({ pack_model_id: c.pack_model_id, wanted: c.wanted, block: c.block })), note.trim());
            }}
          >
            {toBlock ? `Block ${toBlock} for 1 hour` : 'Send to the production planner'}
          </button>
        </>
      )}
    </section>
  );
}

const STATE_TONE: Record<BlockState, string> = {
  blocked: 'border-genie-warning-border bg-genie-warning-bg text-genie-warning-fg',
  confirmed: 'border-genie-success-border bg-genie-success-bg text-genie-success-fg',
  dispatched: 'border-genie-border bg-genie-muted text-genie-text-secondary',
  released: 'border-genie-border bg-genie-muted text-genie-text-secondary',
  expired: 'border-genie-border bg-genie-muted text-genie-text-secondary',
};
const STATE_LABEL: Record<Exclude<BlockState, 'blocked'>, string> = { confirmed: 'Order confirmed', dispatched: 'Dispatched', released: 'Released', expired: 'Time is over' };

function Blocks({ api, data, access, meId, seesAll, busy, act, now }: { api: SupermarketApi; data: SupermarketData; access: SupermarketAccess; meId: string | null; seesAll: boolean; busy: boolean; act: Act; now: number }) {
  const [show, setShow] = useState<'open' | 'ended'>('open');
  /** the order whose customer and price are open to change */
  const [pricing, setPricing] = useState<string | null>(null);
  const list = data.blocks.filter((b) => isOpenBlock(blockState(b, now)) === (show === 'open'));
  const nameOf = (id: string) => {
    const m = data.models.find((x) => x.id === id);
    return m ? modelLabel(m) : 'Battery';
  };
  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-2 md:max-w-md" role="radiogroup" aria-label="Blocks shown">
        {(['open', 'ended'] as const).map((s) => (
          <button key={s} type="button" role="radio" aria-checked={show === s} className={`${show === s ? 'genie-choice-selected' : 'genie-choice'} w-full`} onClick={() => setShow(s)}>
            {s === 'open' ? 'Open' : 'Ended'}
          </button>
        ))}
      </div>
      {list.length === 0 && <p className="text-sm text-genie-text-secondary">{show === 'open' ? 'No stock is held now.' : 'Nothing ended in the last 30 days.'}</p>}
      {list.map((b) => {
        const state = blockState(b, now);
        const mine = access.canLead || (access.canBlock && b.blocked_by === meId);
        const lines = data.lines.filter((l) => l.block_id === b.id);
        const units = data.units.filter((u) => u.block_id === b.id);
        const packed = units.filter((u) => u.stage === 'finished');
        const request = data.requests.find((r) => r.block_id === b.id);
        const short = lines.reduce((n, l) => n + l.wanted - l.blocked, 0);
        const terms = data.terms.find((t) => t.block_id === b.id);
        const priced = hasAllPrices(terms, lines.map((l) => l.pack_model_id));
        const canPrice = mine && !!terms && (state === 'confirmed' || terms.billed < terms.dispatched);
        const termsForm = { api, typedName: b.customer_name, customerId: terms?.contact_id ?? null, models: lines.map((l) => ({ id: l.pack_model_id, label: nameOf(l.pack_model_id), quantity: l.wanted })), prices: terms?.prices ?? {}, warranty: terms?.warranty ?? {}, busy };
        return (
          <section key={b.id} className="genie-card">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm font-semibold">{b.customer_name}</span>
              <span className={`genie-pill ${STATE_TONE[state]}`}>{state === 'blocked' ? timeLeft(b.expires_at, now) : STATE_LABEL[state]}</span>
            </div>
            <p className="text-xs text-genie-text-secondary">
              {b.number}
              {seesAll && data.names[b.blocked_by] ? ` · ${data.names[b.blocked_by]}` : ''}
              {b.note ? ` · ${b.note}` : ''}
              {b.end_reason ? ` · ${b.end_reason}` : ''}
            </p>
            <ul className="text-sm">
              {lines.map((l) => (
                <li key={l.pack_model_id}>
                  {nameOf(l.pack_model_id)}: {l.wanted} ordered, {l.blocked} from stock
                  {terms?.prices[l.pack_model_id] !== undefined ? `, ${inr(terms.prices[l.pack_model_id])} each before GST` : ''}
                  {terms?.warranty[l.pack_model_id] ? `; warranty ${warrantyText(terms.warranty[l.pack_model_id])}` : ''}
                </li>
              ))}
            </ul>
            {terms && terms.dispatched > 0 && (
              <p className="text-xs text-genie-text-secondary">
                {terms.dispatched} left, {terms.billed} billed{terms.invoices ? ` (invoice ${terms.invoices})` : ''}
              </p>
            )}
            {canPrice && pricing === b.id && (
              <TermsForm
                {...termsForm}
                saveLabel="Save these terms"
                onBack={() => setPricing(null)}
                onSave={async (customerId, prices, warranty) => (await act(() => api.setTerms(b.id, customerId, prices, warranty))) && setPricing(null)}
              />
            )}
            {canPrice && pricing !== b.id && !priced && (
              <>
                <KindNotice title="Dealer, price or warranty missing." next="Accounts cannot bill it without them." />
                <button type="button" className="genie-btn-secondary self-start" disabled={busy} onClick={() => setPricing(b.id)}>
                  Add price and warranty
                </button>
              </>
            )}
            {canPrice && pricing !== b.id && priced && (
              <div>
                <LinkButton onClick={() => setPricing(b.id)}>Change dealer, price or warranty</LinkButton>
              </div>
            )}
            {isOpenBlock(state) && (
              <>
                {units.length > 0 && (
                  <p className="text-xs text-genie-text-secondary">
                    Still here: {packed.length} finished, {units.length - packed.length} before packing
                  </p>
                )}
                {request ? (
                  <p className={`text-sm font-semibold ${request.status === 'cancelled' ? 'text-genie-danger-fg' : ''}`}>
                    {request.status === 'released' ? '' : `${short} ${request.status === 'open' ? 'to be made' : 'short'}. `}
                    {requestText(request, showDate)}
                  </p>
                ) : (
                  short > 0 && <p className="text-sm font-semibold text-genie-danger-fg">{short} short: {state === 'blocked' ? 'goes to the production planner when you confirm' : 'needs a work order'}</p>
                )}
                <div className="flex flex-wrap gap-2">
                  {mine && state === 'blocked' && (
                    <ConfirmOrder
                      short={short}
                      terms={termsForm}
                      onConfirm={(customerId, prices, warranty, neededOn) =>
                        act(async () => {
                          await api.setTerms(b.id, customerId, prices, warranty);
                          await api.confirm(b.id, neededOn);
                        })
                      }
                    />
                  )}
                  {access.canLead && state === 'blocked' && (
                    <button type="button" className="genie-btn-secondary" disabled={busy} onClick={() => act(() => api.extend(b.id))}>
                      Give 1 more hour
                    </button>
                  )}
                  {access.canManage && state === 'confirmed' && packed.length > 0 && (
                    <ConfirmButton question={`Did ${count(packed.length)} leave for ${b.customer_name}?`} confirmLabel="Yes, dispatched" disabled={busy} onConfirm={() => act(() => api.dispatch(packed.map((u) => u.id)))}>
                      Mark {packed.length} dispatched
                    </ConfirmButton>
                  )}
                  {mine && state === 'blocked' && (
                    <ConfirmButton question="Give this stock back?" confirmLabel="Yes, release" disabled={busy} onConfirm={() => act(() => api.release(b.id, ''))}>
                      Release
                    </ConfirmButton>
                  )}
                  {mine && state === 'confirmed' && <WithReason label="Cancel order" question="Why is the order cancelled?" busy={busy} onSave={(reason) => act(() => api.release(b.id, reason))} />}
                </div>
              </>
            )}
          </section>
        );
      })}
    </div>
  );
}

function NeededBy({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <Field label="Needed by (optional)">
      <input className={field} type="date" value={value} onChange={(e) => onChange(e.target.value)} />
    </Field>
  );
}

/** Asks the customer, and the price and warranty of each battery first; when batteries are short, also until when they are needed. */
function ConfirmOrder({ short, terms, onConfirm }: { short: number; terms: Omit<React.ComponentProps<typeof TermsForm>, 'saveLabel' | 'onSave' | 'onBack'>; onConfirm: (customerId: string, prices: Record<string, number>, warranty: Record<string, Warranty>, neededOn: string) => Promise<boolean> }) {
  const [asking, setAsking] = useState(false);
  const [neededOn, setNeededOn] = useState('');
  if (!asking)
    return (
      <button type="button" className="genie-btn-primary" disabled={terms.busy} onClick={() => setAsking(true)}>
        Confirm order
      </button>
    );
  return (
    <TermsForm {...terms} saveLabel={short ? `Confirm and send ${short} to production` : 'Confirm order'} onSave={(customerId, prices, warranty) => onConfirm(customerId, prices, warranty, neededOn)} onBack={() => setAsking(false)}>
      {short > 0 && <NeededBy value={neededOn} onChange={setNeededOn} />}
    </TermsForm>
  );
}

/** A button that first asks for the reason. */
function WithReason({ label, question, busy, onSave }: { label: string; question: string; busy: boolean; onSave: (reason: string) => Promise<boolean> }) {
  const [reason, setReason] = useState<string | null>(null);
  if (reason === null)
    return (
      <button type="button" className="genie-btn-secondary" disabled={busy} onClick={() => setReason('')}>
        {label}
      </button>
    );
  return (
    <div className="flex w-full flex-wrap items-end gap-2">
      <Field label={question}>
        <input className={field} autoFocus maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
      </Field>
      <button type="button" className="genie-btn-secondary" disabled={busy || !reason.trim()} onClick={async () => (await onSave(reason.trim())) && setReason(null)}>
        {label}
      </button>
      <button type="button" className="genie-btn-secondary" onClick={() => setReason(null)}>
        Back
      </button>
    </div>
  );
}

const SHOWN = 30;

function Store({ api, data, access, busy, act, now, onDone }: { api: SupermarketApi; data: SupermarketData; access: SupermarketAccess; busy: boolean; act: Act; now: number; onDone: (text: string) => void }) {
  const [find, setFind] = useState('');
  const nameOf = (id: string) => {
    const m = data.models.find((x) => x.id === id);
    return m ? modelLabel(m) : 'Battery';
  };
  const holder = (u: Unit) => {
    if (u.reserved) return 'Reserved for its customer work order';
    const b = u.block_id ? data.blocks.find((x) => x.id === u.block_id) : undefined;
    return b && isOpenBlock(blockState(b, now)) ? `Held: ${b.number} ${b.customer_name}` : 'Free';
  };
  const q = find.trim().toUpperCase();
  const list = data.units.filter((u) => (access.canManage || (u.stage === 'before_packing' && !u.on_line)) && (!q || `${u.number} ${u.serial ?? ''} ${nameOf(u.pack_model_id)}`.toUpperCase().includes(q)));
  return (
    <>
      {access.canManage && <LoadForm api={api} data={data} busy={busy} act={act} onDone={onDone} />}
      <section className="genie-card">
        <h3 className="genie-card-title">{access.canManage ? 'Batteries in stock' : 'Waiting for packing (loaded by hand)'}</h3>
        <Field label="Find by number, serial or battery" className="basis-auto">
          <input className={field} value={find} onChange={(e) => setFind(e.target.value)} />
        </Field>
        {list.length === 0 && <p className="text-sm text-genie-text-secondary">No battery found.</p>}
        <ul className="flex flex-col divide-y divide-genie-border">
          {list.slice(0, SHOWN).map((u) => {
            const free = holder(u) === 'Free';
            return (
              <li key={u.id} className="flex flex-col gap-2 py-3">
                <span className="text-sm font-semibold">
                  {u.number}
                  {u.serial ? ` · ${u.serial}` : ''}
                </span>
                <span className="text-xs text-genie-text-secondary">
                  {nameOf(u.pack_model_id)} · {STAGE_LABEL[u.stage]}
                  {u.on_line ? ' (on the production line)' : ''} · {holder(u)}
                </span>
                <div className="flex flex-wrap gap-2 empty:hidden">
                  {u.stage === 'before_packing' && !u.on_line && (
                    <button type="button" className="genie-btn-secondary" disabled={busy} onClick={() => act(() => api.markPacked([u.id]))}>
                      Mark packed
                    </button>
                  )}
                  {access.canManage && u.reserved && u.stage === 'finished' && (
                    <ConfirmButton question={`Did ${u.number} leave?`} confirmLabel="Yes, dispatched" disabled={busy} onConfirm={() => act(() => api.dispatch([u.id]))}>
                      Mark dispatched
                    </ConfirmButton>
                  )}
                  {access.canManage && u.reserved && <WithReason label="Make free" question="Why is it free for others?" busy={busy} onSave={(reason) => act(() => api.free(u.id, reason))} />}
                  {access.canManage && free && !u.on_line && <WithReason label="Remove" question="Why is it removed (counted wrong, damaged)?" busy={busy} onSave={(reason) => act(() => api.remove(u.id, reason))} />}
                </div>
              </li>
            );
          })}
        </ul>
        {list.length > SHOWN && <p className="text-xs text-genie-text-secondary">Showing {SHOWN} of {list.length}. Type above to find one.</p>}
      </section>
    </>
  );
}

function LoadForm({ api, data, busy, act, onDone }: { api: SupermarketApi; data: SupermarketData; busy: boolean; act: Act; onDone: (text: string) => void }) {
  const [model, setModel] = useState('');
  const [stage, setStage] = useState<StockStage>('finished');
  const [quantity, setQuantity] = useState('');
  const [serials, setSerials] = useState('');
  const [tried, setTried] = useState(false);
  const typed = serialList(serials);
  const problem = loadProblem(model, quantity, typed);
  const models = data.models.filter((m) => m.active);
  const chosen = models.find((m) => m.id === model);
  const onLine = data.units.filter((u) => u.on_line).length;
  return (
    <section className="genie-card">
      <h3 className="genie-card-title">Load counted batteries</h3>
      <p className="text-sm text-genie-text-secondary">For the first count or a correction. New batteries come in by themselves from the production line.</p>
      {onLine > 0 && <KindNotice title={`${count(onLine)} waiting for packing on the production line ${onLine === 1 ? 'is' : 'are'} already counted.`} next="Do not load them again." />}
      {models.length === 0 && <KindNotice title="The pack list is empty." next="Add the pack models under Sales → Price per Wh first." />}
      <div className="grid grid-cols-2 gap-2 md:max-w-md" role="radiogroup" aria-label="Stage">
        {(['finished', 'before_packing'] as const).map((s) => (
          <button key={s} type="button" role="radio" aria-checked={stage === s} className={`${stage === s ? 'genie-choice-selected' : 'genie-choice'} w-full`} onClick={() => setStage(s)}>
            {STAGE_LABEL[s]}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap gap-3">
        <Field label="Battery" className="basis-64">
          <select className={field} value={model} onChange={(e) => setModel(e.target.value)}>
            <option value="">Choose…</option>
            {models.map((m) => (
              <option key={m.id} value={m.id}>
                {modelLabel(m)}
              </option>
            ))}
          </select>
        </Field>
        <Field label="How many" className="basis-24">
          <input className={field} inputMode="numeric" value={quantity} onChange={(e) => setQuantity(e.target.value.replace(/[^0-9]/g, ''))} />
        </Field>
      </div>
      <Field label="Serial numbers, one per line (optional)" className="basis-full">
        <textarea className={field} rows={3} value={serials} onChange={(e) => setSerials(e.target.value)} />
      </Field>
      {tried && problem && <KindNotice title="Not loaded yet." next={problem} />}
      <button
        type="button"
        className="genie-btn-primary self-start"
        disabled={busy}
        onClick={async () => {
          setTried(true);
          if (problem || !chosen) return;
          const n = Number(quantity);
          if (await act(() => api.loadStock(model, stage, n, typed))) {
            onDone(`${count(n)} loaded: ${modelLabel(chosen)}, ${STAGE_LABEL[stage].toLowerCase()}.`);
            setQuantity('');
            setSerials('');
            setTried(false);
          }
        }}
      >
        Load into the supermarket
      </button>
    </section>
  );
}
