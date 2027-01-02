import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { loadErrorText, readWithRetry, unsavedText } from '../../lib/connection.ts';
import type { Dispatch, DispatchLine, Warranty } from '../../lib/billing/index.ts';
import { addressText, billed, customerInput, daysSince, invoiceText, lineWarranty, taxParts, taxPlace, toBill, todayInIndia, totalOf, warrantyText } from '../../lib/billing/index.ts';
import { inr } from '../../lib/priceCalculator/index.ts';
import { modelLabel } from '../../lib/production/index.ts';
import { Tabs, showDate } from '../production/productionParts.tsx';
import { ErrorBox, Field, KindNotice, LinkButton, errorText, field } from '../vehicleService/ui.tsx';
import type { CustomersApi } from './Terms.tsx';
import { CustomerForm, TermsForm } from './Terms.tsx';

export interface BillingApi extends CustomersApi {
  list(): Promise<Dispatch[]>;
  markBilled(dispatchId: string, invoiceNo: string, date: string): Promise<void>;
  /** sales admin: customer, price and warranty of a customer work order, which has no salesperson */
  setDispatchTerms(dispatchId: string, customerId: string, prices: Record<string, number>, warranty: Record<string, Warranty>): Promise<void>;
}

export interface BillingAccess {
  /** accounts: fill in the invoice */
  canBill: boolean;
  /** sales admin: the price of a customer work order (an order has it from its salesperson, in the Supermarket) */
  canPrice: boolean;
}

export type BillingTab = 'open' | 'billed' | 'dealers';
const warrantyOf = (lines: DispatchLine[]): Record<string, Warranty> =>
  Object.fromEntries(lines.flatMap((l) => {
    const w = lineWarranty(l);
    return w ? [[l.pack_model_id, w]] : [];
  }));
type Act = (fn: () => Promise<unknown>) => Promise<boolean>;
const SHOWN = 30;

/** Billing (supermarket phase 3): what left and is not billed yet, oldest first; the invoice itself is made in Busy. */
export default function Billing({ api, access, nowMs, initialTab }: { api: BillingApi; access: BillingAccess; nowMs?: number; initialTab?: 'open' | 'billed' }) {
  const [list, setList] = useState<Dispatch[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState<'open' | 'billed'>(initialTab ?? 'open');
  const [find, setFind] = useState('');
  const now = nowMs ?? Date.now();

  const reload = useCallback(async (): Promise<string | null> => {
    try {
      setList(await readWithRetry(() => api.list(), errorText));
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
    return () => {
      stopped = true;
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [reload]);

  const act: Act = async (fn) => {
    setBusy(true);
    setDone(null);
    let problem: string | null = null;
    try {
      await fn();
    } catch (e) {
      problem = unsavedText(errorText(e));
    }
    const loadProblem = await reload();
    setError(problem ?? loadProblem);
    setBusy(false);
    return !problem;
  };

  const open = useMemo(() => toBill(list ?? []), [list]);
  const closed = useMemo(() => billed(list ?? []), [list]);
  const openValue = open.reduce((n, d) => n + totalOf(d).total, 0);
  const noPrice = open.filter((d) => totalOf(d).value === null).length;
  const q = find.trim().toLowerCase();
  const shown = (tab === 'open' ? open : closed).filter((d) => !q || [d.number, d.order_number, d.customer_name, d.contact?.name, d.contact?.gstin, d.invoice_no, ...d.lines.flatMap((l) => l.serials)].some((v) => v?.toLowerCase().includes(q)));

  if (!list)
    return (
      <div className="flex flex-col gap-4">
        <ErrorBox message={error} />
        {error ? (
          <button type="button" className="genie-btn-secondary self-start" onClick={() => { setError(null); reload().then(setError); }}>
            Try again
          </button>
        ) : (
          <p className="text-sm text-genie-text-secondary">Loading the dispatches…</p>
        )}
      </div>
    );

  return (
    <div className="flex flex-col gap-4">
      <Tabs label="Billing" tabs={[{ id: 'open', label: `To bill${open.length ? ` (${open.length})` : ''}` }, { id: 'billed', label: 'Billed' }]} value={tab} onPick={(t) => { setTab(t); setError(null); setDone(null); }} />
      <ErrorBox message={error} />
      {done && (
        <p role="status" className="rounded-genie-md border border-genie-success-border bg-genie-success-bg px-4 py-3 text-sm text-genie-success-fg">
          {done}
        </p>
      )}
      {tab === 'open' && open.length > 0 && (
        <p className="text-sm">
          <span className="font-semibold">{inr(openValue)}</span> with GST still to bill{noPrice ? `, and ${noPrice} without a price` : ''}.
        </p>
      )}
      {(tab === 'open' ? open : closed).length > 0 && (
        <Field label="Find by dealer, invoice, dispatch, order or serial number" className="basis-auto">
          <input className={field} value={find} onChange={(e) => setFind(e.target.value)} />
        </Field>
      )}
      {shown.length === 0 && <p className="text-sm text-genie-text-secondary">{q ? 'Nothing found.' : tab === 'open' ? 'Everything that left is billed.' : 'Nothing was billed in the last 120 days.'}</p>}
      {shown.slice(0, SHOWN).map((d) => (
        <DispatchCard key={d.id} d={d} api={api} access={access} busy={busy} act={act} now={now} onDone={setDone} />
      ))}
      {shown.length > SHOWN && <p className="text-xs text-genie-text-secondary">Showing {SHOWN} of {shown.length}. Type above to find one.</p>}
    </div>
  );
}

function DispatchCard({ d, api, access, busy, act, now, onDone }: { d: Dispatch; api: BillingApi; access: BillingAccess; busy: boolean; act: Act; now: number; onDone: (text: string) => void }) {
  const [form, setForm] = useState<'customer' | 'terms' | 'invoice' | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const t = totalOf(d);
  const days = daysSince(d.dispatched_at, now);
  const c = d.contact;
  const ready = t.value !== null;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(invoiceText(d));
      setCopied('Copied. Paste it where you need it.');
    } catch {
      setCopied('This browser does not allow copying. Type the details into Busy.');
    }
  };
  return (
    <section className="genie-card" aria-label={d.number}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-base font-semibold">{c?.name ?? d.customer_name}</span>
        {d.billed_at ? (
          <span className="genie-pill border-genie-success-border bg-genie-success-bg text-genie-success-fg">Invoice {d.invoice_no}</span>
        ) : (
          <span className={`genie-pill ${days ? 'border-genie-warning-border bg-genie-warning-bg text-genie-warning-fg' : 'border-genie-border text-genie-text-secondary'}`}>{days ? `Left ${days} ${days === 1 ? 'day' : 'days'} ago` : 'Left today'}</span>
        )}
      </div>
      <div className="flex flex-col gap-1 text-sm">
        {c ? (
          <>
            <span>{c.gstin ? `GSTIN ${c.gstin}` : 'No GSTIN'}</span>
            <span className="text-genie-text-secondary">{[addressText(c) || 'No address', c.phone].filter(Boolean).join(' · ')}</span>
          </>
        ) : (
          <span className="text-genie-text-secondary">Not linked to a saved customer yet</span>
        )}
        <span className="text-xs text-genie-text-secondary">
          {d.number} · {d.order_number}
          {d.salesperson ? ` · ${d.salesperson}` : ''} · left {showDate(todayInIndia(Date.parse(d.dispatched_at)))}
          {d.billed_at && d.invoice_date ? ` · invoice of ${showDate(d.invoice_date)}${d.billed_by ? `, ${d.billed_by}` : ''}` : ''}
        </span>
      </div>
      <ul className="flex flex-col divide-y divide-genie-border border-y border-genie-border">
        {d.lines.map((l) => {
          const w = lineWarranty(l);
          return (
          <li key={l.pack_model_id} className="flex flex-col gap-1 py-2 text-sm">
            <span className="flex flex-wrap justify-between gap-x-4">
              <span className="font-semibold">
                {modelLabel(l)} × {l.quantity}
              </span>
              {l.unit_price !== null && <span>{inr((Math.round(l.unit_price * 100) * l.quantity) / 100)}</span>}
            </span>
            <span className="text-xs text-genie-text-secondary">{l.unit_price === null ? 'Price and warranty missing' : `${inr(l.unit_price)} each before GST, ${l.gst_pct}% GST`}</span>
            <span className="break-words text-xs text-genie-text-secondary">Serial numbers: {l.serials.join(', ')}</span>
            {w && <span className="text-xs text-genie-text-secondary">Warranty: {warrantyText(w)}</span>}
          </li>
          );
        })}
      </ul>
      {ready && (
        <p className="text-sm">
          {inr(t.value ?? 0)} + {taxParts(t.gst, taxPlace(c)).map((x) => `${x.label} ${inr(x.amount)}`).join(' + ')} = <span className="font-semibold">{inr(t.total)}</span>
        </p>
      )}
      {!ready && !(access.canPrice && form === 'terms') && (
        <KindNotice title="The price and warranty are missing." next={d.block_id ? `${d.salesperson ?? 'The salesperson'} or the sales admin adds them on order ${d.order_number} in the Supermarket.` : access.canPrice ? 'Add the dealer, the price and the warranty.' : 'Ask the sales admin to add them here.'} />
      )}
      {form === 'terms' && (
        <TermsForm
          api={api}
          typedName={d.customer_name}
          customerId={c?.id ?? null}
          models={d.lines.map((l) => ({ id: l.pack_model_id, label: modelLabel(l), quantity: l.quantity }))}
          prices={Object.fromEntries(d.lines.filter((l) => l.unit_price !== null).map((l) => [l.pack_model_id, l.unit_price as number]))}
          warranty={warrantyOf(d.lines)}
          busy={busy}
          saveLabel="Save these terms"
          onBack={() => setForm(null)}
          onSave={async (customerId, prices, warranty) => (await act(() => api.setDispatchTerms(d.id, customerId, prices, warranty))) && setForm(null)}
        />
      )}
      {form === 'customer' && c && (
        <CustomerForm initial={customerInput(c)} busy={busy} saveLabel="Save customer details" onBack={() => setForm(null)} onSave={async (input) => (await act(() => api.saveCustomer(c.id, input))) && setForm(null)} />
      )}
      {form === 'invoice' && (
        <InvoiceForm
          d={d}
          busy={busy}
          today={todayInIndia(now)}
          onBack={() => setForm(null)}
          onSave={async (no, date) => {
            if (await act(() => api.markBilled(d.id, no, date))) {
              setForm(null);
              onDone(`${d.number} of ${c?.name ?? d.customer_name} is billed: invoice ${no}.`);
            }
          }}
        />
      )}
      {form === null && (
        <div className="flex flex-wrap items-center gap-2">
          {access.canBill && !d.billed_at && ready && (
            <button type="button" className="genie-btn-secondary" disabled={busy} onClick={() => setForm('invoice')}>
              Enter Busy invoice
            </button>
          )}
          {ready && !d.billed_at && (
            <button type="button" className="genie-btn-secondary" onClick={copy}>
              Copy details
            </button>
          )}
          {access.canPrice && !d.billed_at && !d.block_id && (
            <button type="button" className="genie-btn-secondary" disabled={busy} onClick={() => setForm('terms')}>
              {ready ? 'Change price or warranty' : 'Add price and warranty'}
            </button>
          )}
          {c && <LinkButton onClick={() => setForm('customer')}>{c.gstin && c.address ? 'Change customer details' : 'Complete customer details'}</LinkButton>}
          {access.canBill && d.billed_at && <LinkButton onClick={() => setForm('invoice')}>Correct the invoice number</LinkButton>}
        </div>
      )}
      {copied && <p role="status" className="text-xs text-genie-text-secondary">{copied}</p>}
    </section>
  );
}

function InvoiceForm({ d, busy, today, onSave, onBack }: { d: Dispatch; busy: boolean; today: string; onSave: (invoiceNo: string, date: string) => unknown; onBack: () => void }) {
  const [no, setNo] = useState(d.invoice_no ?? '');
  const [date, setDate] = useState(d.invoice_date ?? today);
  return (
    <div className="flex w-full flex-wrap items-end gap-3">
      <Field label="Invoice number in Busy">
        <input className={field} autoFocus maxLength={40} value={no} onChange={(e) => setNo(e.target.value)} />
      </Field>
      <Field label="Invoice date" className="basis-40">
        <input className={field} type="date" max={today} value={date} onChange={(e) => setDate(e.target.value)} />
      </Field>
      <button type="button" className="genie-btn-primary" disabled={busy || !no.trim() || !date || date > today} onClick={() => onSave(no.trim(), date)}>
        {d.billed_at ? 'Save' : 'Mark billed'}
      </button>
      <button type="button" className="genie-btn-secondary" disabled={busy} onClick={onBack}>
        Back
      </button>
    </div>
  );
}
