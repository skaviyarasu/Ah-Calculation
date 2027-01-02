import React, { useEffect, useState } from 'react';
import type { Customer, CustomerInput, TypedWarranty, Warranty } from '../../lib/billing/index.ts';
import { EMPTY_CUSTOMER, addressText, customerProblem, findCustomers, priceValue, sameName, termsProblem, warrantyText, warrantyValue } from '../../lib/billing/index.ts';
import { inr } from '../../lib/priceCalculator/index.ts';
import { ErrorBox, Field, KindNotice, LinkButton, errorText, field } from '../vehicleService/ui.tsx';

export interface CustomersApi {
  customers(): Promise<Customer[]>;
  /** id null = a new one; returns its id */
  saveCustomer(id: string | null, customer: CustomerInput): Promise<string>;
}

const LABELS: { key: keyof CustomerInput; label: string; max: number; numeric?: boolean }[] = [
  { key: 'name', label: 'Dealer or customer name', max: 120 },
  { key: 'person', label: 'Contact person', max: 120 },
  { key: 'phone', label: 'Phone', max: 20, numeric: true },
  { key: 'gstin', label: 'GSTIN', max: 15 },
  { key: 'address', label: 'Address', max: 300 },
  { key: 'city', label: 'City', max: 80 },
  { key: 'state', label: 'State', max: 80 },
  { key: 'pin', label: 'PIN code', max: 6, numeric: true },
];

export function CustomerForm({ initial, busy, saveLabel, onSave, onBack }: { initial: CustomerInput; busy: boolean; saveLabel: string; onSave: (c: CustomerInput) => unknown; onBack: () => void }) {
  const [c, setC] = useState(initial);
  const [tried, setTried] = useState(false);
  const problem = customerProblem(c);
  return (
    <div className="flex w-full flex-col gap-3">
      <div className="flex flex-wrap gap-3">
        {LABELS.map(({ key, label, max, numeric }) => (
          <Field key={key} label={key === 'name' ? label : `${label} (optional)`}>
            <input className={field} value={c[key]} maxLength={max} inputMode={numeric ? 'tel' : undefined} onChange={(e) => setC({ ...c, [key]: key === 'gstin' ? e.target.value.toUpperCase() : e.target.value })} />
          </Field>
        ))}
      </div>
      {tried && problem && <KindNotice title="Not saved yet." next={problem} />}
      <div className="flex flex-wrap gap-2">
        <button type="button" className="genie-btn-secondary" disabled={busy} onClick={() => { setTried(true); if (!problem) onSave(c); }}>
          {saveLabel}
        </button>
        <button type="button" className="genie-btn-secondary" disabled={busy} onClick={onBack}>
          Back
        </button>
      </div>
    </div>
  );
}

/** Months of replacement and then of service; 0 where there is none. */
export function WarrantyFields({ typed, onType }: { typed: TypedWarranty | undefined; onType: (part: keyof Warranty, value: string) => void }) {
  return (
    <>
      <Field label="Replacement warranty (months)">
        <input className={field} inputMode="numeric" maxLength={3} value={typed?.replacement ?? ''} onChange={(e) => onType('replacement', e.target.value)} />
      </Field>
      <Field label="Then service warranty (months)">
        <input className={field} inputMode="numeric" maxLength={3} value={typed?.service ?? ''} onChange={(e) => onType('service', e.target.value)} />
      </Field>
    </>
  );
}

const SHOWN = 6;

/** Customer, and price and warranty of each battery: asked when the salesperson confirms an order, and to change them later. */
export function TermsForm({
  api,
  typedName,
  customerId,
  models,
  prices: initialPrices,
  warranty: initialWarranty,
  busy,
  saveLabel,
  children,
  onSave,
  onBack,
}: {
  api: CustomersApi;
  /** the name typed on the order: picks the saved customer of that name */
  typedName: string;
  customerId: string | null;
  models: { id: string; label: string; quantity: number }[];
  prices: Record<string, number>;
  warranty: Record<string, Warranty>;
  busy: boolean;
  saveLabel: string;
  children?: React.ReactNode;
  onSave: (customerId: string, prices: Record<string, number>, warranty: Record<string, Warranty>) => unknown;
  onBack: () => void;
}) {
  const [customers, setCustomers] = useState<Customer[] | null>(null);
  const [picked, setPicked] = useState(customerId ?? '');
  const [find, setFind] = useState('');
  const [adding, setAdding] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tried, setTried] = useState(false);
  const [prices, setPrices] = useState<Record<string, string>>(() => Object.fromEntries(Object.entries(initialPrices).map(([id, p]) => [id, String(p)])));
  const [warranty, setWarranty] = useState<Record<string, TypedWarranty>>(() => Object.fromEntries(Object.entries(initialWarranty).map(([id, w]) => [id, { replacement: String(w.replacement), service: String(w.service) }])));
  const typeWarranty = (id: string, part: keyof Warranty, value: string) => setWarranty({ ...warranty, [id]: { ...(warranty[id] ?? { replacement: '', service: '' }), [part]: value } });

  const load = async () => {
    setError(null);
    try {
      const list = await api.customers();
      setCustomers(list);
      setPicked((now) => now || (sameName(list, typedName)?.id ?? ''));
    } catch (e) {
      setError(errorText(e));
    }
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => void load(), [api]);

  const customer = customers?.find((c) => c.id === picked);
  const found = findCustomers(customers ?? [], find);
  const problem = termsProblem(picked, models.map((m) => m.id), prices, warranty);
  const value = models.reduce((n, m) => n + (priceValue(prices[m.id] ?? '') ?? 0) * m.quantity, 0);

  const add = async (input: CustomerInput) => {
    setSaving(true);
    setError(null);
    try {
      const id = await api.saveCustomer(null, input);
      setCustomers(await api.customers());
      setPicked(id);
      setAdding(false);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex w-full flex-col gap-4 rounded-genie-md border border-genie-border p-4">
      <ErrorBox message={error} />
      {!customers && (error ? <LinkButton onClick={load}>Try again</LinkButton> : <p className="text-sm text-genie-text-secondary">Loading the customers…</p>)}
      {customers && adding && <CustomerForm initial={{ ...EMPTY_CUSTOMER, name: find.trim() || typedName }} busy={saving} saveLabel="Save this customer" onSave={add} onBack={() => setAdding(false)} />}
      {customers && !adding && customer && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 flex-col">
            <span className="genie-label">Dealer or customer</span>
            <span className="text-sm font-semibold">{customer.name}</span>
            <span className="text-xs text-genie-text-secondary">{[customer.gstin ?? 'No GSTIN', addressText(customer)].filter(Boolean).join(' · ')}</span>
          </div>
          <LinkButton onClick={() => setPicked('')}>Choose another</LinkButton>
        </div>
      )}
      {customers && !adding && !customer && (
        <div className="flex flex-col gap-2">
          <Field label="Find the dealer or customer" className="basis-auto">
            <input className={field} value={find} placeholder={typedName} onChange={(e) => setFind(e.target.value)} />
          </Field>
          <ul className="flex flex-col gap-2">
            {found.slice(0, SHOWN).map((c) => (
              <li key={c.id}>
                <button type="button" className="genie-choice h-auto min-h-12 w-full justify-start px-3 py-2 text-left" onClick={() => setPicked(c.id)}>
                  {[c.name, c.city, c.phone].filter(Boolean).join(' · ')}
                </button>
              </li>
            ))}
          </ul>
          {found.length > SHOWN && <p className="text-xs text-genie-text-secondary">{found.length - SHOWN} more. Type the name to find one.</p>}
          {found.length === 0 && <p className="text-sm text-genie-text-secondary">Not in the list yet.</p>}
          <div>
            <LinkButton onClick={() => setAdding(true)}>Add a new dealer or customer</LinkButton>
          </div>
        </div>
      )}
      {customers && !adding && (
        <>
          {models.map((m) => {
            const typed = warrantyValue(warranty[m.id]);
            return (
              <div key={m.id} role="group" aria-label={m.label} className="flex flex-col gap-2 border-t border-genie-border pt-3">
                <span className="text-sm font-semibold">
                  {m.label} × {m.quantity}
                </span>
                <div className="flex flex-wrap gap-3">
                  <Field label="Price of one, before GST (₹)">
                    <input className={field} inputMode="decimal" value={prices[m.id] ?? ''} onChange={(e) => setPrices({ ...prices, [m.id]: e.target.value })} />
                  </Field>
                  <WarrantyFields typed={warranty[m.id]} onType={(part, value) => typeWarranty(m.id, part, value)} />
                </div>
                {typed && <p className="text-xs text-genie-text-secondary">Warranty from the day of sale to the user: {warrantyText(typed)}</p>}
              </div>
            );
          })}
          {children && <div className="flex flex-wrap gap-3">{children}</div>}
          {value > 0 && <p className="text-sm">Order value before GST: <span className="font-semibold">{inr(value)}</span></p>}
          {tried && problem && <KindNotice title="Not saved yet." next={problem} />}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className="genie-btn-primary"
              disabled={busy}
              onClick={() => {
                setTried(true);
                if (!problem) onSave(picked, Object.fromEntries(models.map((m) => [m.id, priceValue(prices[m.id])!])), Object.fromEntries(models.map((m) => [m.id, warrantyValue(warranty[m.id])!])));
              }}
            >
              {saveLabel}
            </button>
            <button type="button" className="genie-btn-secondary" disabled={busy} onClick={onBack}>
              Back
            </button>
          </div>
        </>
      )}
    </div>
  );
}
