import React, { useCallback, useEffect, useState } from 'react';
import { loadErrorText, readWithRetry, unsavedText } from '../../lib/connection.ts';
import type { BuyerInput, ContactHow, ContactResult, DealerBattery, DealerData, DealerLogin, SoldBattery } from '../../lib/dealers/index.ts';
import { HOW, RESULTS, buyerInput, buyerProblem, dueText, fullPhone, openProblem, showDay, whatsAppLink } from '../../lib/dealers/index.ts';
import { modelLabel } from '../../lib/production/index.ts';
import type { CustomersApi } from '../billing/Terms.tsx';
import { ErrorBox, Field, KindNotice, LinkButton, errorText, field } from '../vehicleService/ui.tsx';
import CardPhoto from './CardPhoto.tsx';

export interface DealersApi extends Pick<CustomersApi, 'customers'> {
  load(): Promise<DealerData>;
  uploadCard(batteryId: string, photo: Blob): Promise<string>;
  getCard(path: string): Promise<Blob>;
  /** cardPath null = an older sale without the card */
  registerSale(batteryId: string, buyer: BuyerInput, soldOn: string, cardPath: string | null): Promise<void>;
  /** the card of an older sale registered without it */
  addCard(saleId: string, cardPath: string): Promise<void>;
  addOld(modelId: string, serials: string[]): Promise<void>;
  changeCustomer(saleId: string, buyer: BuyerInput): Promise<void>;
  followUp(saleId: string, how: ContactHow, result: ContactResult, note: string): Promise<void>;
  /** sales admin */
  cancelSale(saleId: string, reason: string): Promise<void>;
  checkOld(enteredIds: string[], accept: boolean, reason: string): Promise<void>;
  setWarranty(modelId: string, months: number): Promise<void>;
  logins(): Promise<DealerLogin[]>;
  /** contactId null = no longer linked */
  linkLogin(userId: string, contactId: string | null): Promise<void>;
}

export type Act = (fn: () => Promise<unknown>, done?: string) => Promise<boolean>;

/** Loads on open and whenever the page is looked at again; act = do, then load again. */
export function useLoaded<T>(load: () => Promise<T>) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const reload = useCallback(async (): Promise<string | null> => {
    try {
      setData(await readWithRetry(load, errorText));
      return null;
    } catch (e) {
      return loadErrorText(errorText(e));
    }
  }, [load]);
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
  const act: Act = async (fn, doneText) => {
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
    if (!problem && doneText) setDone(doneText);
    setBusy(false);
    return !problem;
  };
  const clear = () => {
    setError(null);
    setDone(null);
  };
  return { data, error, done, busy, act, clear, retry: () => { setError(null); reload().then(setError); } };
}

export function Loading({ error, retry }: { error: string | null; retry: () => void }) {
  return (
    <div className="flex flex-col gap-4">
      <ErrorBox message={error} />
      {error ? (
        <button type="button" className="genie-btn-secondary self-start" onClick={retry}>
          Try again
        </button>
      ) : (
        <p className="text-sm text-genie-text-secondary">Loading the batteries…</p>
      )}
    </div>
  );
}

export function DoneNote({ text }: { text: string | null }) {
  return text ? (
    <p role="status" className="rounded-genie-md border border-genie-success-border bg-genie-success-bg px-4 py-3 text-sm text-genie-success-fg">
      {text}
    </p>
  ) : null;
}

export const batteryLine = (b: DealerBattery) => `${modelLabel(b)} · serial ${b.serial}`;

/** An older battery the dealer entered: shown until the sales admin has accepted it. */
export function NotChecked({ b, manage }: { b: DealerBattery; manage?: boolean }) {
  return b.entered && !b.entered.accepted ? <span className="text-xs text-genie-warning-fg">{manage ? 'Older battery, still to check' : 'Waiting for Genie to check this battery'}</span> : null;
}

/** Name, mobile, address and vehicle of the customer. */
export function BuyerFields({ value, onChange }: { value: BuyerInput; onChange: (b: BuyerInput) => void }) {
  const set = (key: keyof BuyerInput) => (e: React.ChangeEvent<HTMLInputElement>) => onChange({ ...value, [key]: e.target.value });
  return (
    <div className="flex w-full flex-wrap gap-3">
      <Field label="Customer name">
        <input className={field} maxLength={120} value={value.name} onChange={set('name')} />
      </Field>
      <Field label="Mobile number">
        <input className={field} type="tel" maxLength={20} value={value.phone} onChange={set('phone')} />
      </Field>
      <Field label="Address">
        <input className={field} maxLength={300} value={value.address} onChange={set('address')} />
      </Field>
      <Field label="Vehicle and number (optional)">
        <input className={field} maxLength={80} value={value.vehicle} onChange={set('vehicle')} />
      </Field>
    </div>
  );
}

function Choices<T extends string>({ label, options, value, onPick }: { label: string; options: { id: T; label: string }[]; value: T | null; onPick: (v: T) => void }) {
  return (
    <div className="flex flex-col gap-2">
      <span className="genie-label">{label}</span>
      <div role="group" aria-label={label} className="flex flex-wrap gap-2">
        {options.map((o) => (
          <button key={o.id} type="button" aria-pressed={value === o.id} className={value === o.id ? 'genie-btn-primary' : 'genie-btn-secondary'} onClick={() => onPick(o.id)}>
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

function FollowUpForm({ busy, onSave, onBack }: { busy: boolean; onSave: (how: ContactHow, result: ContactResult, note: string) => unknown; onBack: () => void }) {
  const [how, setHow] = useState<ContactHow>('call');
  const [result, setResult] = useState<ContactResult | null>(null);
  const [note, setNote] = useState('');
  const noteMissing = result === 'problem' && !note.trim();
  return (
    <div className="flex w-full flex-col gap-4">
      <Choices label="How did you contact them?" options={HOW} value={how} onPick={setHow} />
      <Choices label="What did the customer say?" options={RESULTS} value={result} onPick={setResult} />
      <Field label={result === 'problem' ? 'What is the problem?' : 'Note (optional)'} className="basis-auto">
        <input className={field} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
      </Field>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="genie-btn-primary" disabled={busy || !result || noteMissing} onClick={() => result && onSave(how, result, note.trim())}>
          Save follow-up
        </button>
        <button type="button" className="genie-btn-secondary" disabled={busy} onClick={onBack}>
          Back
        </button>
      </div>
    </div>
  );
}

/** A sold battery: the customer, warranty, next follow-up, and what can be done. */
export function SaleCard({ b, api, busy, act, today, manage }: { b: SoldBattery; api: DealersApi; busy: boolean; act: Act; today: string; manage?: boolean }) {
  const [form, setForm] = useState<'follow' | 'customer' | 'cancel' | null>(null);
  const [buyer, setBuyer] = useState(buyerInput(b.sale));
  const [reason, setReason] = useState('');
  const [history, setHistory] = useState(false);
  const s = b.sale;
  const problem = openProblem(b);
  const late = s.next_follow_up !== null && s.next_follow_up <= today;
  const close = (ok: boolean) => ok && setForm(null);
  const wrong = buyerProblem(buyer);
  return (
    <section className="genie-card" aria-label={`${s.name}, ${b.serial}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-base font-semibold">{s.name}</span>
        <span className={`genie-pill ${late ? 'border-genie-warning-border bg-genie-warning-bg text-genie-warning-fg' : 'border-genie-border text-genie-text-secondary'}`}>
          {s.next_follow_up === null ? 'No more follow-ups' : late || dueText(s.next_follow_up, today).startsWith('Due in') && s.next_follow_up <= addDays(today, 7) ? dueText(s.next_follow_up, today) : `Next follow-up ${showDay(s.next_follow_up)}`}
        </span>
      </div>
      <div className="flex flex-col gap-1 text-sm">
        {manage && <span>Dealer: {b.dealer_name}</span>}
        <span>{batteryLine(b)}</span>
        <NotChecked b={b} manage={manage} />
        <span className="break-words text-genie-text-secondary">{[s.phone, s.address, s.vehicle].filter(Boolean).join(' · ')}</span>
        <span className="text-xs text-genie-text-secondary">
          Sold {showDay(s.sold_on)} · {s.warranty_until >= today ? 'warranty until' : 'warranty ended'} {showDay(s.warranty_until)}
        </span>
      </div>
      {problem && <KindNotice title={`Problem reported on ${showDay(problem.on)}: ${problem.note ?? ''}`} next={manage ? 'Call the dealer and arrange the service.' : 'Ask Genie service for help. When it is solved, note a follow-up with "Battery works well".'} />}
      {form === 'follow' && <FollowUpForm busy={busy} onBack={() => setForm(null)} onSave={async (how, result, note) => close(await act(() => api.followUp(s.id, how, result, note), result === 'no_answer' ? `Noted. ${s.name} stays on the list.` : `Follow-up with ${s.name} saved.`))} />}
      {form === 'customer' && (
        <div className="flex w-full flex-col gap-3">
          <BuyerFields value={buyer} onChange={setBuyer} />
          {wrong && <p className="text-sm text-genie-text-secondary">{wrong}</p>}
          <div className="flex flex-wrap gap-2">
            <button type="button" className="genie-btn-primary" disabled={busy || wrong !== null} onClick={async () => close(await act(() => api.changeCustomer(s.id, buyer), 'Customer details saved.'))}>
              Save customer
            </button>
            <button type="button" className="genie-btn-secondary" disabled={busy} onClick={() => setForm(null)}>
              Back
            </button>
          </div>
        </div>
      )}
      {form === 'cancel' && (
        <div className="flex w-full flex-wrap items-end gap-3">
          <Field label="Why is this sale cancelled?">
            <input className={field} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
          </Field>
          <button type="button" className="genie-btn-primary" disabled={busy || !reason.trim()} onClick={() => act(() => api.cancelSale(s.id, reason.trim()), `Sale cancelled. ${b.serial} is back in the stock of ${b.dealer_name}.`)}>
            Cancel the sale
          </button>
          <button type="button" className="genie-btn-secondary" disabled={busy} onClick={() => setForm(null)}>
            Back
          </button>
        </div>
      )}
      {form === null && (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <a className="genie-btn-secondary" href={`tel:+${fullPhone(s.phone)}`}>
              Call
            </a>
            <a className="genie-btn-secondary" href={whatsAppLink(b)} target="_blank" rel="noopener noreferrer">
              WhatsApp
            </a>
            <button type="button" className="genie-btn-secondary" disabled={busy} onClick={() => setForm('follow')}>
              Note the follow-up
            </button>
          </div>
          {s.card_path !== null && <CardPhoto key={s.card_path} load={() => api.getCard(s.card_path ?? '')} />}
          {s.card_path === null && manage && <p className="text-sm text-genie-text-secondary">No photo of the signed warranty card</p>}
          {s.card_path === null && !manage && <CardPhoto key="none" disabled={busy} onPick={(photo) => act(async () => api.addCard(s.id, await api.uploadCard(b.id, photo)), 'Warranty card saved.')} />}
          <div className="flex flex-wrap items-center gap-4">
            {s.contacts.length > 0 && <LinkButton onClick={() => setHistory(!history)}>{history ? 'Hide follow-ups' : `Follow-ups done (${s.contacts.length})`}</LinkButton>}
            <LinkButton onClick={() => { setBuyer(buyerInput(s)); setForm('customer'); }}>Change customer details</LinkButton>
            {manage && <LinkButton danger onClick={() => setForm('cancel')}>Cancel this sale</LinkButton>}
          </div>
          {history && (
            <ul className="flex flex-col gap-1 text-sm">
              {s.contacts.map((c, i) => (
                <li key={i}>
                  {showDay(c.on)}: {HOW.find((h) => h.id === c.how)?.label}, {RESULTS.find((r) => r.id === c.result)?.label.toLowerCase()}
                  {c.note ? ` (${c.note})` : ''}
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  );
}

const addDays = (day: string, n: number) => new Date(Date.parse(day) + n * 86400000).toISOString().slice(0, 10);
