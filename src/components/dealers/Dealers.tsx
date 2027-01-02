import React, { useCallback, useState } from 'react';
import { todayInIndia } from '../../lib/billing/index.ts';
import type { Customer } from '../../lib/billing/index.ts';
import { EMPTY_CUSTOMER, findCustomers } from '../../lib/billing/index.ts';
import type { BatteryModel, DealerBattery, DealerLogin } from '../../lib/dealers/index.ts';
import { dealerSummaries, findBatteries, isSold, loadedUnsold, monthsValue, openProblem, serialList, warrantyText } from '../../lib/dealers/index.ts';
import { modelLabel } from '../../lib/production/index.ts';
import { CustomerForm } from '../billing/Terms.tsx';
import { Tabs } from '../production/productionParts.tsx';
import { ErrorBox, Field, KindNotice, LinkButton, field } from '../vehicleService/ui.tsx';
import type { Act, DealersApi } from './dealerParts.tsx';
import { DoneNote, Loading, SaleCard, useLoaded } from './dealerParts.tsx';

export type DealersTab = 'dealers' | 'customers' | 'load' | 'warranty' | 'logins';
const SHOWN = 30;

/** Sales admin: who is behind with follow-ups, every customer with the warranty card, and the dealer logins. */
export default function Dealers({ api, nowMs, initialTab, initialDealer }: { api: DealersApi; nowMs?: number; initialTab?: DealersTab; initialDealer?: string }) {
  const load = useCallback(async () => {
    const [data, logins, customers] = await Promise.all([api.load(), api.logins(), api.customers()]);
    return { data, logins, customers };
  }, [api]);
  const { data: all, error, done, busy, act, clear, retry } = useLoaded(load);
  const [tab, setTab] = useState<DealersTab>(initialTab ?? 'dealers');
  const [find, setFind] = useState('');
  const today = todayInIndia(nowMs ?? Date.now());
  if (!all) return <Loading error={error} retry={retry} />;
  const { data, logins, customers } = all;
  const rows = dealerSummaries(data.batteries, today);
  const noLogin = (id: string) => !logins.some((l) => l.contact_id === id);
  const waiting = logins.filter((l) => !l.contact_id).length;
  const sold = data.batteries.filter(isSold).sort((a, b) => Number(Boolean(openProblem(b))) - Number(Boolean(openProblem(a))) || (a.sale.next_follow_up ?? '9').localeCompare(b.sale.next_follow_up ?? '9'));
  const shown = findBatteries(sold, find);
  const noMonths = data.models.filter((m) => m.active && m.warranty_months === null).length;
  return (
    <div className="flex flex-col gap-4">
      <Tabs
        label="Dealers"
        tabs={[{ id: 'dealers', label: 'Dealers' }, { id: 'customers', label: 'Customers' }, { id: 'load', label: 'Load batteries' }, { id: 'warranty', label: 'Warranty' }, { id: 'logins', label: `Logins${waiting ? ` (${waiting})` : ''}` }]}
        value={tab}
        onPick={(t) => { setTab(t); setFind(''); clear(); }}
      />
      <ErrorBox message={error} />
      <DoneNote text={done} />
      {noMonths > 0 && tab === 'dealers' && <KindNotice title={`${noMonths} ${noMonths === 1 ? 'battery has' : 'batteries have'} no warranty months yet`} next="Dealers cannot register a sale of these. Fill them in under Warranty." />}
      {tab === 'dealers' && rows.length === 0 && <p className="text-sm text-genie-text-secondary">No dealer has a battery yet. Batteries come here when they are dispatched, or under Load batteries.</p>}
      {tab === 'dealers' &&
        rows.map((r) => (
          <section key={r.id} className="genie-card" aria-label={r.name}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-base font-semibold">{r.name}</span>
              {r.behind > 0 ? (
                <span className="genie-pill border-genie-warning-border bg-genie-warning-bg text-genie-warning-fg">{r.behind} more than a week late</span>
              ) : (
                <span className="genie-pill border-genie-border text-genie-text-secondary">{r.due ? `${r.due} to contact` : 'Follow-ups up to date'}</span>
              )}
            </div>
            <p className="text-sm">
              {r.inShop} in the shop · {r.sold} sold{r.problems ? ` · ${r.problems} with a problem` : ''}
            </p>
            <div className="flex flex-wrap gap-4">
              {r.sold > 0 && <LinkButton onClick={() => { setFind(r.name); setTab('customers'); clear(); }}>See customers</LinkButton>}
              {noLogin(r.id) && <span className="text-sm text-genie-text-secondary">No login yet</span>}
            </div>
          </section>
        ))}
      {tab === 'customers' && (
        <>
          {sold.length > 0 && (
            <Field label="Find by dealer, customer, mobile or serial number" className="basis-auto">
              <input className={field} value={find} onChange={(e) => setFind(e.target.value)} />
            </Field>
          )}
          {shown.length === 0 && <p className="text-sm text-genie-text-secondary">{sold.length ? 'Nothing found.' : 'No dealer has registered a sale yet.'}</p>}
          {shown.slice(0, SHOWN).map((b) => (
            <SaleCard key={b.id} b={b} api={api} busy={busy} act={act} today={today} manage />
          ))}
          {shown.length > SHOWN && <p className="text-xs text-genie-text-secondary">Showing {SHOWN} of {shown.length}. Type above to find one.</p>}
        </>
      )}
      {tab === 'load' && <LoadBatteries customers={customers} models={data.models} loaded={loadedUnsold(data.batteries)} api={api} busy={busy} act={act} initialDealer={initialDealer} />}
      {tab === 'warranty' && (
        <>
          <p className="text-sm text-genie-text-secondary">Months from the day the dealer sells the battery. A change counts for sales registered from now on.</p>
          {data.models.filter((m) => m.active || data.batteries.some((b) => !b.sale && modelLabel(b) === modelLabel(m))).map((m) => (
            <WarrantyRow key={`${m.id} ${m.warranty_months} ${m.replacement_months}`} model={m} api={api} busy={busy} act={act} />
          ))}
        </>
      )}
      {tab === 'logins' && (
        <>
          <KindNotice title="How to add a dealer login" next="An administrator creates it in Admin Studio → Register User with only the Dealer role. Then link it to the dealer here." />
          {logins.length === 0 && <p className="text-sm text-genie-text-secondary">No login has the Dealer role yet.</p>}
          {[...logins].sort((a, b) => Number(Boolean(a.contact_id)) - Number(Boolean(b.contact_id)) || a.name.localeCompare(b.name)).map((l) => (
            <LoginCard key={l.user_id} login={l} customers={customers} api={api} busy={busy} act={act} />
          ))}
        </>
      )}
    </div>
  );
}

/** The saved dealers, to pick one. */
function DealerPicker({ customers, api, act, busy, onPick }: { customers: Customer[]; api: DealersApi; act: Act; busy: boolean; onPick: (c: Customer) => unknown }) {
  const [find, setFind] = useState('');
  const [adding, setAdding] = useState(false);
  const found = findCustomers(customers, find);
  if (adding)
    return (
      <CustomerForm
        initial={{ ...EMPTY_CUSTOMER, name: find.trim() }}
        busy={busy}
        saveLabel="Save this dealer"
        onBack={() => setAdding(false)}
        onSave={async (input) => {
          if (await act(() => api.saveCustomer(null, input), `${input.name.trim()} saved. Choose the dealer below.`)) {
            setFind(input.name.trim());
            setAdding(false);
          }
        }}
      />
    );
  return (
    <>
      <Field label="Find the dealer" className="basis-auto">
        <input className={field} value={find} onChange={(e) => setFind(e.target.value)} />
      </Field>
      <ul className="flex flex-col gap-2">
        {found.slice(0, 6).map((c) => (
          <li key={c.id}>
            <button type="button" className="genie-btn-secondary w-full justify-start text-left" disabled={busy} onClick={() => onPick(c)}>
              {[c.name, c.city].filter(Boolean).join(', ')}
            </button>
          </li>
        ))}
      </ul>
      {found.length === 0 && <p className="text-sm text-genie-text-secondary">Not found. Add the dealer.</p>}
      {found.length > 6 && <p className="text-xs text-genie-text-secondary">Showing 6 of {found.length}. Type the name to find one.</p>}
      <LinkButton disabled={busy} onClick={() => setAdding(true)}>Add a new dealer</LinkButton>
    </>
  );
}

const MOST = 500;

/** Batteries sold to a dealer before the app: the dealer then only adds the customer and the day of sale. */
function LoadBatteries({ customers, models, loaded, api, busy, act, initialDealer }: { customers: Customer[]; models: BatteryModel[]; loaded: DealerBattery[]; api: DealersApi; busy: boolean; act: Act; initialDealer?: string }) {
  const [dealer, setDealer] = useState<Customer | null>(customers.find((c) => c.id === initialDealer) ?? null);
  const [model, setModel] = useState('');
  const [typed, setTyped] = useState('');
  const serials = serialList(typed);
  const some = (n: number) => `${n} ${n === 1 ? 'battery' : 'batteries'}`;
  const own = loaded.filter((b) => b.dealer_id === dealer?.id);
  return (
    <>
      <p className="text-sm text-genie-text-secondary">Load the batteries a dealer bought before this app, still in the shop or already sold. Batteries dispatched from the Supermarket come to the dealer by themselves.</p>
      {!dealer && <DealerPicker customers={customers} api={api} act={act} busy={busy} onPick={setDealer} />}
      {dealer && (
        <section className="genie-card" aria-label={dealer.name}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-base font-semibold">{dealer.name}</span>
            <LinkButton disabled={busy} onClick={() => setDealer(null)}>Choose another dealer</LinkButton>
          </div>
          <Field label="Battery" className="basis-auto">
            <select className={field} value={model} onChange={(e) => setModel(e.target.value)}>
              <option value="">Choose the battery</option>
              {models.map((m) => (
                <option key={m.id} value={m.id}>
                  {modelLabel(m)}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Serial numbers, one on each line (you can paste a column from Excel)" className="basis-auto">
            <textarea className={`${field} h-auto py-3`} rows={6} value={typed} onChange={(e) => setTyped(e.target.value)} />
          </Field>
          <button type="button" className="genie-btn-primary self-start" disabled={busy || !model || !serials.length || serials.length > MOST} onClick={async () => (await act(() => api.loadBatteries(dealer.id, model, serials), `${some(serials.length)} loaded for ${dealer.name}.`)) && setTyped('')}>
            {serials.length ? `Load ${some(serials.length)}` : 'Load batteries'}
          </button>
          {serials.length > MOST && <p className="text-sm text-genie-text-secondary">Load at most {MOST} at a time.</p>}
        </section>
      )}
      {dealer && own.length > 0 && (
        <section className="genie-card" aria-label="Loaded, not sold yet">
          <span className="text-base font-semibold">Loaded, not sold yet ({own.length})</span>
          <ul className="flex flex-col divide-y divide-genie-border border-y border-genie-border">
            {own.slice(0, SHOWN).map((b) => (
              <li key={b.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                <span>
                  {b.serial} · {modelLabel(b)}
                </span>
                <LinkButton danger disabled={busy} onClick={() => act(() => api.removeLoaded(b.id), `${b.serial} removed from ${dealer.name}.`)}>
                  Remove
                </LinkButton>
              </li>
            ))}
          </ul>
          {own.length > SHOWN && <p className="text-xs text-genie-text-secondary">Showing {SHOWN} of {own.length}.</p>}
        </section>
      )}
    </>
  );
}

function WarrantyRow({ model, api, busy, act }: { model: BatteryModel; api: DealersApi; busy: boolean; act: Act }) {
  const set = model.warranty_months !== null;
  const [replace, setReplace] = useState(set ? String(model.replacement_months ?? 0) : '');
  const [service, setService] = useState(set ? String((model.warranty_months ?? 0) - (model.replacement_months ?? 0)) : '');
  const r = monthsValue(replace);
  const v = monthsValue(service);
  const total = (r ?? 0) + (v ?? 0);
  const ok = r !== null && v !== null && total >= 1 && total <= 240;
  const same = set && total === model.warranty_months && r === model.replacement_months;
  return (
    <section className="genie-card" aria-label={modelLabel(model)}>
      <span className="text-base font-semibold">{modelLabel(model)}</span>
      <div className="flex flex-wrap items-end gap-3">
        <Field label="Replacement (months)" className="basis-40">
          <input className={field} inputMode="numeric" maxLength={3} value={replace} onChange={(e) => setReplace(e.target.value)} />
        </Field>
        <Field label="Then service (months)" className="basis-40">
          <input className={field} inputMode="numeric" maxLength={3} value={service} onChange={(e) => setService(e.target.value)} />
        </Field>
        <button type="button" className="genie-btn-secondary" disabled={busy || !ok || same} onClick={() => r !== null && v !== null && act(() => api.setWarranty(model.id, r, v), `${modelLabel(model)} saved: ${warrantyText(total, r)}.`)}>
          Save
        </button>
      </div>
      <p className="text-sm text-genie-text-secondary">{ok && r !== null ? warrantyText(total, r) : 'Type the months of both, 0 when there is none. At most 240 in all.'}</p>
    </section>
  );
}

function LoginCard({ login, customers, api, busy, act }: { login: DealerLogin; customers: Customer[]; api: DealersApi; busy: boolean; act: Act }) {
  const [open, setOpen] = useState(false);
  const dealer = customers.find((c) => c.id === login.contact_id);
  return (
    <section className="genie-card" aria-label={login.name}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-base font-semibold">{login.name}</span>
        <span className={`genie-pill ${login.contact_id ? 'border-genie-border text-genie-text-secondary' : 'border-genie-warning-border bg-genie-warning-bg text-genie-warning-fg'}`}>{login.contact_id ? dealer?.name ?? 'Linked' : 'Not linked'}</span>
      </div>
      <p className="break-words text-sm text-genie-text-secondary">
        {login.email} · {login.last_sign_in ? 'has signed in' : 'never signed in'}
      </p>
      {!open && (
        <div className="flex flex-wrap items-center gap-4">
          <button type="button" className="genie-btn-secondary" disabled={busy} onClick={() => setOpen(true)}>
            {login.contact_id ? 'Link to another dealer' : 'Link to a dealer'}
          </button>
          {login.contact_id && (
            <LinkButton danger disabled={busy} onClick={() => act(() => api.linkLogin(login.user_id, null), `${login.name} no longer sees any batteries.`)}>
              Remove the link
            </LinkButton>
          )}
        </div>
      )}
      {open && (
        <div className="flex flex-col gap-3">
          <DealerPicker customers={customers} api={api} act={act} busy={busy} onPick={async (c) => (await act(() => api.linkLogin(login.user_id, c.id), `${login.name} now sees the batteries of ${c.name}.`)) && setOpen(false)} />
          <button type="button" className="genie-btn-secondary self-start" onClick={() => setOpen(false)}>
            Back
          </button>
        </div>
      )}
    </section>
  );
}
