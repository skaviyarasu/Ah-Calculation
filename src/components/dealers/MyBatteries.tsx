import React, { useState } from 'react';
import { todayInIndia } from '../../lib/billing/index.ts';
import type { DealerBattery, DealerData } from '../../lib/dealers/index.ts';
import { EMPTY_BUYER, dueNow, findBatteries, isSold, saleProblem, showDay } from '../../lib/dealers/index.ts';
import { modelLabel } from '../../lib/production/index.ts';
import { Tabs } from '../production/productionParts.tsx';
import { ErrorBox, Field, KindNotice, field } from '../vehicleService/ui.tsx';
import CardPhoto from './CardPhoto.tsx';
import type { Act, DealersApi } from './dealerParts.tsx';
import { BuyerFields, DoneNote, Loading, SaleCard, useLoaded } from './dealerParts.tsx';

export type MyBatteriesTab = 'follow' | 'stock' | 'sold';
const SHOWN = 30;

/** The dealer's own page: customers to contact, batteries to sell, batteries sold. */
export default function MyBatteries({ api, nowMs, initialTab, initialSell }: { api: DealersApi; nowMs?: number; initialTab?: MyBatteriesTab; initialSell?: string }) {
  const { data, error, done, busy, act, clear, retry } = useLoaded(api.load);
  const [picked, setTab] = useState<MyBatteriesTab | null>(initialTab ?? null);
  const [find, setFind] = useState('');
  const today = todayInIndia(nowMs ?? Date.now());
  if (!data) return <Loading error={error} retry={retry} />;
  if (!data.dealer) return <KindNotice title="Your login is not linked to your shop yet" next="Ask Genie to link it, then open this page again." />;

  const due = dueNow(data.batteries, today);
  const stock = data.batteries.filter((b) => !b.sale);
  const sold = data.batteries.filter(isSold).sort((a, b) => b.sale.sold_on.localeCompare(a.sale.sold_on));
  const tab = picked ?? (due.length ? 'follow' : 'stock');
  const all = tab === 'follow' ? due : tab === 'stock' ? stock : sold;
  const shown = findBatteries<DealerBattery>(all, find);
  const empty = { follow: 'No customer to contact this week.', stock: 'No battery in your shop is waiting to be sold.', sold: 'No sale registered yet.' }[tab];
  return (
    <div className="flex flex-col gap-4">
      <p className="text-base font-semibold">{data.dealer}</p>
      <Tabs
        label="My batteries"
        tabs={[
          { id: 'follow', label: `Customers to contact${due.length ? ` (${due.length})` : ''}` },
          { id: 'stock', label: `To sell${stock.length ? ` (${stock.length})` : ''}` },
          { id: 'sold', label: 'Sold' },
        ]}
        value={tab}
        onPick={(t) => { setTab(t); setFind(''); clear(); }}
      />
      <ErrorBox message={error} />
      <DoneNote text={done} />
      {tab === 'stock' && stock.length > 0 && data.warranty?.months == null && <KindNotice title="Sales cannot be registered yet" next="Genie has not set the warranty period. Ask Genie, then open this page again." />}
      {all.length > 0 && (
        <Field label={tab === 'stock' ? 'Find by serial number' : 'Find by customer, mobile or serial number'} className="basis-auto">
          <input className={field} value={find} onChange={(e) => setFind(e.target.value)} />
        </Field>
      )}
      {shown.length === 0 && <p className="text-sm text-genie-text-secondary">{find.trim() && all.length ? 'Nothing found.' : empty}</p>}
      {shown.slice(0, SHOWN).map((b) =>
        isSold(b) ? <SaleCard key={b.id} b={b} api={api} busy={busy} act={act} today={today} /> : <StockCard key={b.id} b={b} api={api} warranty={data.warranty} busy={busy} act={act} today={today} startOpen={initialSell === b.id} />
      )}
      {shown.length > SHOWN && <p className="text-xs text-genie-text-secondary">Showing {SHOWN} of {shown.length}. Type above to find one.</p>}
    </div>
  );
}

function StockCard({ b, api, warranty, busy, act, today, startOpen }: { b: DealerBattery; api: DealersApi; warranty: DealerData['warranty']; busy: boolean; act: Act; today: string; startOpen: boolean }) {
  const [open, setOpen] = useState(startOpen);
  const [buyer, setBuyer] = useState(EMPTY_BUYER);
  const [soldOn, setSoldOn] = useState(today);
  const [card, setCard] = useState<Blob | null>(null);
  const [cardPath, setCardPath] = useState<string | null>(null);
  const [tried, setTried] = useState(false);
  const problem = saleProblem(buyer, soldOn, card !== null, b.received_on, today);
  const save = async () => {
    setTried(true);
    if (problem || !card) return;
    await act(async () => {
      // a second try does not upload the same photo again
      const path = cardPath ?? (await api.uploadCard(b.id, card));
      setCardPath(path);
      await api.registerSale(b.id, buyer, soldOn, path);
    }, `Sale to ${buyer.name.trim()} registered. The warranty has started.`);
  };
  return (
    <section className="genie-card" aria-label={b.serial}>
      <div className="flex flex-col gap-1 text-sm">
        <span className="text-base font-semibold">{modelLabel(b)}</span>
        <span>Serial number {b.serial}</span>
        <span className="text-xs text-genie-text-secondary">Left Genie {showDay(b.received_on)}</span>
      </div>
      {!open && (
        <button type="button" className="genie-btn-secondary self-start" disabled={busy || warranty?.months == null} onClick={() => setOpen(true)}>
          Register sale
        </button>
      )}
      {open && (
        <div className="flex flex-col gap-4">
          <BuyerFields value={buyer} onChange={setBuyer} />
          <Field label="Date of sale" className="basis-auto">
            <input className={field} type="date" min={b.received_on} max={today} value={soldOn} onChange={(e) => setSoldOn(e.target.value)} />
          </Field>
          <CardPhoto picked={card} disabled={busy} onPick={(p) => { setCard(p); setCardPath(null); }} />
          <p className="text-sm text-genie-text-secondary">
            {warranty?.name}: {warranty?.months} months from the date of sale.{warranty?.terms ? ` ${warranty.terms}` : ''} The customer signs the warranty card before you take the photo.
          </p>
          {tried && problem && <KindNotice title="Not saved yet." next={problem} />}
          <div className="flex flex-wrap gap-2">
            <button type="button" className="genie-btn-primary" disabled={busy} onClick={save}>
              {busy ? 'Saving…' : 'Save sale'}
            </button>
            <button type="button" className="genie-btn-secondary" disabled={busy} onClick={() => setOpen(false)}>
              Back
            </button>
          </div>
        </div>
      )}
    </section>
  );
}

