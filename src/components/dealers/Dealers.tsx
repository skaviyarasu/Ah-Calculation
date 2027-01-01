import React, { useCallback, useState } from 'react';
import { todayInIndia } from '../../lib/billing/index.ts';
import type { Customer } from '../../lib/billing/index.ts';
import { findCustomers } from '../../lib/billing/index.ts';
import type { BatteryModel, DealerBattery, DealerLogin } from '../../lib/dealers/index.ts';
import { dealerSummaries, findBatteries, isSold, monthsValue, openProblem, showDay, toCheck } from '../../lib/dealers/index.ts';
import { modelLabel } from '../../lib/production/index.ts';
import { Tabs } from '../production/productionParts.tsx';
import { ErrorBox, Field, KindNotice, LinkButton, field } from '../vehicleService/ui.tsx';
import type { Act, DealersApi } from './dealerParts.tsx';
import CardPhoto from './CardPhoto.tsx';
import { DoneNote, Loading, SaleCard, useLoaded } from './dealerParts.tsx';

export type DealersTab = 'dealers' | 'customers' | 'check' | 'warranty' | 'logins';
const SHOWN = 30;

/** Sales admin: who is behind with follow-ups, every customer with the warranty card, and the dealer logins. */
export default function Dealers({ api, nowMs, initialTab }: { api: DealersApi; nowMs?: number; initialTab?: DealersTab }) {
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
  const waitingOld = toCheck(data.batteries);
  const noMonths = data.models.filter((m) => m.active && m.warranty_months === null).length;
  return (
    <div className="flex flex-col gap-4">
      <Tabs
        label="Dealers"
        tabs={[{ id: 'dealers', label: 'Dealers' }, { id: 'customers', label: 'Customers' }, { id: 'check', label: `To check${waitingOld.length ? ` (${waitingOld.length})` : ''}` }, { id: 'warranty', label: 'Warranty' }, { id: 'logins', label: `Logins${waiting ? ` (${waiting})` : ''}` }]}
        value={tab}
        onPick={(t) => { setTab(t); setFind(''); clear(); }}
      />
      <ErrorBox message={error} />
      <DoneNote text={done} />
      {noMonths > 0 && tab === 'dealers' && <KindNotice title={`${noMonths} ${noMonths === 1 ? 'battery has' : 'batteries have'} no warranty months yet`} next="Dealers cannot register a sale of these. Fill them in under Warranty." />}
      {tab === 'dealers' && rows.length === 0 && <p className="text-sm text-genie-text-secondary">No battery has been dispatched to a saved dealer yet.</p>}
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
      {tab === 'check' && waitingOld.length === 0 && <p className="text-sm text-genie-text-secondary">No older battery is waiting to be checked.</p>}
      {tab === 'check' && [...new Set(waitingOld.map((b) => b.dealer_id))].map((id) => <ToCheck key={id} list={waitingOld.filter((b) => b.dealer_id === id)} api={api} busy={busy} act={act} />)}
      {tab === 'warranty' && (
        <>
          <p className="text-sm text-genie-text-secondary">Months from the day the dealer sells the battery. A change counts for sales registered from now on.</p>
          {data.models.filter((m) => m.active || data.batteries.some((b) => !b.sale && modelLabel(b) === modelLabel(m))).map((m) => (
            <WarrantyRow key={`${m.id} ${m.warranty_months}`} model={m} api={api} busy={busy} act={act} />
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

/** Older batteries one dealer entered: accept them all, or not one of them with the reason. */
function ToCheck({ list, api, busy, act }: { list: DealerBattery[]; api: DealersApi; busy: boolean; act: Act }) {
  const [refuse, setRefuse] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const ids = (bs: DealerBattery[]) => bs.flatMap((b) => (b.entered ? [b.entered.id] : []));
  const dealer = list[0].dealer_name;
  return (
    <section className="genie-card" aria-label={dealer}>
      <span className="text-base font-semibold">{dealer}</span>
      <p className="text-sm text-genie-text-secondary">Compare the serial numbers with your own records before you accept.</p>
      <ul className="flex flex-col divide-y divide-genie-border border-y border-genie-border">
        {list.map((b) => (
          <li key={b.id} className="flex flex-col gap-2 py-3 text-sm">
            <span className="font-semibold">{b.serial}</span>
            <span className="text-genie-text-secondary">
              {modelLabel(b)} · entered {showDay(b.entered?.on ?? '')}
              {b.sale ? ` · sold ${showDay(b.sale.sold_on)} to ${b.sale.name}${b.sale.card_path ? '' : ', no card photo'}` : ' · in the shop'}
            </span>
            {b.sale?.card_path && <CardPhoto load={() => api.getCard(b.sale?.card_path ?? '')} />}
            {refuse === b.id ? (
              <div className="flex flex-wrap items-end gap-3">
                <Field label="Why not? The dealer sees this.">
                  <input className={field} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
                </Field>
                <button type="button" className="genie-btn-secondary" disabled={busy || !reason.trim()} onClick={async () => (await act(() => api.checkOld(ids([b]), false, reason.trim()), `${b.serial} of ${dealer} was not accepted.`)) && setRefuse(null)}>
                  Do not accept
                </button>
                <button type="button" className="genie-btn-secondary" disabled={busy} onClick={() => setRefuse(null)}>
                  Back
                </button>
              </div>
            ) : (
              <div className="flex flex-wrap gap-4">
                {list.length > 1 && (
                  <LinkButton disabled={busy} onClick={() => act(() => api.checkOld(ids([b]), true, ''), `${b.serial} of ${dealer} accepted.`)}>
                    Accept
                  </LinkButton>
                )}
                <LinkButton danger disabled={busy} onClick={() => { setRefuse(b.id); setReason(''); }}>
                  Not accepted
                </LinkButton>
              </div>
            )}
          </li>
        ))}
      </ul>
      <button type="button" className="genie-btn-secondary self-start" disabled={busy} onClick={() => act(() => api.checkOld(ids(list), true, ''), `${list.length} ${list.length === 1 ? 'battery' : 'batteries'} of ${dealer} accepted.`)}>
        {list.length === 1 ? 'Accept' : `Accept all ${list.length}`}
      </button>
    </section>
  );
}

function WarrantyRow({ model, api, busy, act }: { model: BatteryModel; api: DealersApi; busy: boolean; act: Act }) {
  const [typed, setTyped] = useState(model.warranty_months === null ? '' : String(model.warranty_months));
  const months = monthsValue(typed);
  return (
    <section className="genie-card" aria-label={modelLabel(model)}>
      <div className="flex flex-wrap items-end gap-3">
        <Field label={`${modelLabel(model)}: warranty in months`}>
          <input className={field} inputMode="numeric" maxLength={3} value={typed} onChange={(e) => setTyped(e.target.value)} />
        </Field>
        <button type="button" className="genie-btn-secondary" disabled={busy || months === null || months === model.warranty_months} onClick={() => months !== null && act(() => api.setWarranty(model.id, months), `${modelLabel(model)}: ${months} months of warranty.`)}>
          Save
        </button>
      </div>
      {typed.trim() !== '' && months === null && <p className="text-sm text-genie-text-secondary">Type a number of months from 1 to 240.</p>}
    </section>
  );
}

function LoginCard({ login, customers, api, busy, act }: { login: DealerLogin; customers: Customer[]; api: DealersApi; busy: boolean; act: Act }) {
  const [open, setOpen] = useState(false);
  const [find, setFind] = useState('');
  const dealer = customers.find((c) => c.id === login.contact_id);
  const found = findCustomers(customers, find);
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
          <Field label="Find the dealer" className="basis-auto">
            <input className={field} value={find} onChange={(e) => setFind(e.target.value)} />
          </Field>
          <ul className="flex flex-col gap-2">
            {found.slice(0, 6).map((c) => (
              <li key={c.id}>
                <button type="button" className="genie-btn-secondary w-full justify-start text-left" disabled={busy} onClick={async () => (await act(() => api.linkLogin(login.user_id, c.id), `${login.name} now sees the batteries of ${c.name}.`)) && setOpen(false)}>
                  {[c.name, c.city].filter(Boolean).join(', ')}
                </button>
              </li>
            ))}
          </ul>
          {found.length === 0 && <p className="text-sm text-genie-text-secondary">Not found. Sales adds a dealer when confirming an order in the Supermarket.</p>}
          {found.length > 6 && <p className="text-xs text-genie-text-secondary">Showing 6 of {found.length}. Type the name to find one.</p>}
          <button type="button" className="genie-btn-secondary self-start" onClick={() => setOpen(false)}>
            Back
          </button>
        </div>
      )}
    </section>
  );
}
