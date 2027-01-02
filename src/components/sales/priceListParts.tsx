import React, { useEffect, useMemo, useState } from 'react';
import type { Chemistry, Pack, Warranty } from '../../lib/priceCalculator/index.ts';
import { CHEMISTRIES, defaultWarranty, gstOn, inr, isOffered, offeredWarranties, packLabel, packPrice, packWh, rateMap, sortPacks, warrantyText, whText } from '../../lib/priceCalculator/index.ts';
import { kwhText } from '../../lib/energy/index.ts';
import type { Lead, NewPriceList, SentHow, SentPriceList } from '../../lib/salesLeads/index.ts';
import { PRICE_LIST_VALID_DAYS, dateText, fromIsoDate, isExpired, newPriceList, orderBlock, orderLinesOf, pdfInput, priceList, priceListFileName, quoteIdOf, resend, startQuantities } from '../../lib/salesLeads/index.ts';
import type { Order, OrderRow } from '../../lib/salesTargets/index.ts';
import { parsePrice } from '../../lib/priceCalculator/index.ts';
import { Field, KindNotice, LinkButton, errorText, field, formatDateTime } from '../vehicleService/ui.tsx';
import VoiceInput from '../VoiceInput.tsx';
import { todayIso, useWarranties } from './Orders.tsx';
import genieWordmark from '../../assets/genie/genie-wordmark-reversed.png';

/**
 * KAN-143: the parts of making a price list, used on a lead's page and on the Price lists screen:
 * ticking the batteries a lead wants, making the PDF (Genie logo, valid for 7 days) and sharing or
 * downloading it, which records it against the lead; and the history of price lists sent.
 * KAN-232: the salesperson picks the warranty and the price per Wh follows. KAN-233: how many of each battery,
 * the value quoted, and a price list still valid becomes an order in one tap.
 */

export interface PriceListsApi {
  addLeadPack(leadId: string, packId: string): Promise<void>;
  removeLeadPack(leadId: string, packId: string): Promise<void>;
  listPriceLists(): Promise<SentPriceList[]>;
  addPriceList(row: NewPriceList): Promise<SentPriceList>;
  listWarranties(): Promise<Warranty[]>;
  listOrderedPriceListIds(): Promise<string[]>;
  placeOrder(leadId: string, order: OrderRow): Promise<Order>;
}

export const canShareFiles = (): boolean =>
  typeof navigator !== 'undefined' && typeof navigator.canShare === 'function' && navigator.canShare({ files: [new File([''], 'x.pdf', { type: 'application/pdf' })] });

/** Make the PDF and share or download it. False when the person closed the share sheet (nothing sent). */
async function sendPdf(row: NewPriceList, how: SentHow): Promise<{ sent: boolean; file: string }> {
  const { loadLogo, priceListPdf } = await import('../../lib/salesLeads/pdf.ts');
  const input = pdfInput(row);
  const blob = await priceListPdf({ ...input, logo: await loadLogo(genieWordmark) });
  const file = new File([blob], priceListFileName(row.lead_name, input.date), { type: 'application/pdf' });
  if (how === 'shared') {
    try {
      await navigator.share({ files: [file], title: file.name.replace(/\.pdf$/, '') });
    } catch (e) {
      if ((e as { name?: string })?.name === 'AbortError') return { sent: false, file: file.name };
      throw e;
    }
  } else {
    const url = URL.createObjectURL(file);
    const a = document.createElement('a');
    a.href = url;
    a.download = file.name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }
  return { sent: true, file: file.name };
}

/** Send a price list and record it against the lead. Returns the recorded row, or null when not sent. */
async function sendAndRecord(api: PriceListsApi, row: NewPriceList, how: SentHow): Promise<{ row: SentPriceList; file: string } | null> {
  const { sent, file } = await sendPdf(row, how);
  if (!sent) return null;
  return { row: await api.addPriceList(row), file };
}

// ---------------------------------------------------------------- warranty, batteries and the price list together

/**
 * KAN-232: choose the warranty (the default first), tick the batteries, then the price list. The prices shown
 * are the chosen warranty's.
 */
export function PriceListBuilder({
  api,
  lead,
  packs,
  preparedBy,
  onChanged,
  onSent,
  onError,
}: {
  api: PriceListsApi;
  lead: Lead;
  packs: Pack[];
  preparedBy: string;
  onChanged: (lead: Lead) => void;
  onSent: (row: SentPriceList) => void;
  onError: (m: string | null) => void;
}) {
  const all = useWarranties(api, onError);
  const offered = offeredWarranties(all ?? []);
  const [chosenId, setChosenId] = useState<string | null>(null);
  const warranty = offered.find((w) => w.id === chosenId) ?? defaultWarranty(all ?? []);
  if (all === null) return <p className="text-sm text-genie-text-secondary">Loading prices…</p>;
  return (
    <>
      <section className="genie-card">
        <div>
          <h3 className="genie-card-title">Warranty</h3>
          <p className="text-xs text-genie-text-secondary">The price per Wh follows the warranty. It is printed on the price list.</p>
        </div>
        {offered.length === 0 ? (
          <KindNotice title="No warranty options yet" next="Next: ask the admin to add warranty options and their prices in Price per Wh." />
        ) : (
          <div role="radiogroup" aria-label="Warranty" className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {offered.map((w) => {
              const on = w.id === warranty?.id;
              return (
                <button key={w.id} type="button" role="radio" aria-checked={on} className={`${on ? 'genie-choice-selected' : 'genie-choice'} w-full min-w-0`} onClick={() => setChosenId(w.id)}>
                  {on && <span aria-hidden="true">✓</span>}
                  <span className="min-w-0 break-words">{warrantyText(w)}</span>
                </button>
              );
            })}
          </div>
        )}
        {warranty?.terms && <p className="whitespace-pre-wrap text-sm text-genie-text-secondary">{warranty.terms}</p>}
      </section>
      <BatteryPicker api={api} lead={lead} packs={packs} warranty={warranty} onChanged={onChanged} onError={onError} />
      <PriceListMaker api={api} lead={lead} packs={packs} warranty={warranty} preparedBy={preparedBy} onSent={onSent} onError={onError} />
    </>
  );
}

// ---------------------------------------------------------------- tick the batteries

export function BatteryPicker({
  api,
  lead,
  packs,
  warranty,
  onChanged,
  onError,
}: {
  api: PriceListsApi;
  lead: Lead;
  packs: Pack[];
  /** KAN-232: its prices; KAN-272: only the packs sold with it are listed. */
  warranty: Warranty | null;
  onChanged: (lead: Lead) => void;
  onError: (m: string | null) => void;
}) {
  const [chemistry, setChemistry] = useState<Chemistry>('LFP');
  const [busy, setBusy] = useState(false);
  const warrantyName = warranty?.name;
  const byChemistry = useMemo(() => rateMap(warranty?.rates ?? []), [warranty]);
  const offered = sortPacks(packs.filter((p) => isOffered(p, warranty) && p.chemistry === chemistry));
  const chosen = new Set(lead.pack_ids);

  const toggle = async (packId: string) => {
    setBusy(true);
    onError(null);
    try {
      if (chosen.has(packId)) await api.removeLeadPack(lead.id, packId);
      else await api.addLeadPack(lead.id, packId);
      onChanged({ ...lead, pack_ids: chosen.has(packId) ? lead.pack_ids.filter((id) => id !== packId) : [...lead.pack_ids, packId] });
    } catch (e) {
      onError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="genie-card">
      <div>
        <h3 className="genie-card-title">Batteries for {lead.name}</h3>
        <p className="text-xs text-genie-text-secondary">Tick the batteries {lead.name} wants. Price of one pack{warrantyName ? ` with ${warrantyName}` : ''}, from the admin's price per Wh.</p>
      </div>
      <div role="radiogroup" aria-label="Chemistry" className="grid max-w-md grid-cols-2 gap-2">
        {CHEMISTRIES.map((c) => {
          const on = c === chemistry;
          const n = lead.pack_ids.filter((id) => packs.find((p) => p.id === id)?.chemistry === c).length;
          return (
            <button key={c} type="button" role="radio" aria-checked={on} className={`${on ? 'genie-choice-selected' : 'genie-choice'} w-full min-w-0`} onClick={() => setChemistry(c)}>
              {on && <span aria-hidden="true">✓</span>}
              {c}
              {n > 0 ? ` (${n})` : ''}
            </button>
          );
        })}
      </div>
      {!byChemistry.get(chemistry) && <KindNotice title={`No ${chemistry} price${warrantyName ? ` for ${warrantyName}` : ''} yet`} next={`Next: ask the admin to set the ${chemistry} price per Wh${warrantyName ? ` for ${warrantyName}` : ''}.`} />}
      {offered.length === 0 ? (
        <KindNotice title={`No ${chemistry} packs${warrantyName ? ` with ${warrantyName}` : ' listed'}`} next="Next: ask the admin to add the packs in Price per Wh." />
      ) : (
        <ul className="grid gap-x-4 sm:grid-cols-2 lg:grid-cols-3">
          {offered.map((p) => {
            const rate = byChemistry.get(p.chemistry);
            const price = rate ? packPrice(p, rate.rate_per_wh) : null;
            return (
              <li key={p.id}>
                <label className="flex min-h-12 cursor-pointer items-center gap-3 py-1">
                  <input type="checkbox" className="h-5 w-5 shrink-0 accent-genie-primary" checked={chosen.has(p.id)} disabled={busy} onChange={() => toggle(p.id)} />
                  <span className="min-w-0">
                    <span className="block text-sm font-medium">{packLabel(p)}</span>
                    <span className="block text-xs text-genie-text-secondary">
                      {whText(packWh(p))} Wh{price !== null && rate ? ` · ${inr(Math.round((price + gstOn(price, Number(rate.gst_pct))) * 100) / 100)} with GST` : ''}
                    </span>
                  </span>
                </label>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

// ---------------------------------------------------------------- the price list: quantities, preview, share, download

export function PriceListMaker({
  api,
  lead,
  packs,
  warranty,
  preparedBy,
  onSent,
  onError,
}: {
  api: PriceListsApi;
  lead: Lead;
  packs: Pack[];
  warranty: Warranty | null;
  preparedBy: string;
  onSent: (row: SentPriceList) => void;
  onError: (m: string | null) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [made, setMade] = useState<string | null>(null);
  const [typed, setTyped] = useState<Record<string, string>>({});
  const start = useMemo(() => startQuantities(lead), [lead]);
  const qtyText = (id: string) => typed[id] ?? String(start[id] ?? 1);
  const quantities = useMemo(() => {
    const out: Record<string, number> = {};
    for (const id of lead.pack_ids) {
      const t = (typed[id] ?? String(start[id] ?? 1)).trim();
      out[id] = /^\d+$/.test(t) ? Number(t) : 0;
    }
    return out;
  }, [lead.pack_ids, typed, start]);
  const list = useMemo(() => priceList(lead.pack_ids, packs, rateMap(warranty?.rates ?? []), quantities, warranty?.name, warranty?.hidden_pack_ids), [lead.pack_ids, packs, warranty, quantities]);
  const badQty = list.lines.some((l) => !(quantities[l.pack.id] >= 1 && quantities[l.pack.id] <= 100000));
  const share = canShareFiles();

  const send = async (how: SentHow) => {
    setBusy(true);
    onError(null);
    setMade(null);
    try {
      const done = await sendAndRecord(api, newPriceList(lead, list.lines, preparedBy, new Date(), how, warranty), how);
      if (done) {
        onSent(done.row);
        setMade(`${done.file} ${how}; saved in the history below.`);
      }
    } catch (e) {
      onError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="genie-card">
      <div>
        <h3 className="genie-card-title">Price list for {lead.name}</h3>
        <p className="text-xs text-genie-text-secondary">
          PDF with the Genie logo, the lead's details{warranty ? `, ${warranty.name}` : ''}, how many of each battery and the total; prepared by {preparedBy || 'you'}; valid for {PRICE_LIST_VALID_DAYS} days.
        </p>
      </div>
      {list.left.length > 0 && <KindNotice title="Not in the price list">{list.left.map((x) => `${packLabel(x.pack)}: ${x.why}`).join(' · ')}</KindNotice>}
      {!warranty ? (
        <p className="text-sm text-genie-text-secondary">Choose a warranty above.</p>
      ) : list.lines.length === 0 ? (
        <p className="text-sm text-genie-text-secondary">Tick at least one battery above.</p>
      ) : (
        <>
          <ul className="flex flex-col divide-y divide-genie-border">
            {list.lines.map((l) => (
              <li key={l.pack.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-2">
                <div className="min-w-0 text-sm">
                  <span className="block font-medium">{packLabel(l.pack)}</span>
                  <span className="block text-xs text-genie-text-secondary">
                    {inr(l.price)} each + GST {l.gstPct}%
                  </span>
                </div>
                <div className="flex items-center gap-3">
                  <label className="flex items-center gap-2 text-sm">
                    <span className="text-genie-text-secondary">Qty</span>
                    <input
                      className={`${field} w-20 text-right`}
                      inputMode="numeric"
                      autoComplete="off"
                      aria-label={`How many ${packLabel(l.pack)}`}
                      value={qtyText(l.pack.id)}
                      onChange={(e) => setTyped({ ...typed, [l.pack.id]: e.target.value.replace(/\D/g, '').slice(0, 6) })}
                    />
                  </label>
                  <span className="min-w-28 text-right text-sm font-medium">{inr(l.amountWithGst)}</span>
                </div>
              </li>
            ))}
          </ul>
          <p className="text-sm text-genie-text">
            <span className="font-semibold">{inr(list.withGst)}</span> with GST · {inr(list.amount)} before GST · {kwhText(list.kwh)}
          </p>
          {badQty && <KindNotice title="Check the quantities" next="Type how many of each battery: 1 or more." />}
          <div className="flex flex-wrap gap-2">
            {share && (
              <button type="button" className="genie-btn-primary" disabled={busy || badQty} onClick={() => send('shared')}>
                Share price list
              </button>
            )}
            <button type="button" className={share ? 'genie-btn-secondary' : 'genie-btn-primary'} disabled={busy || badQty} onClick={() => send('downloaded')}>
              Download PDF
            </button>
          </div>
          {made && <p className="text-sm text-genie-success-fg">{made}</p>}
        </>
      )}
    </section>
  );
}

// ---------------------------------------------------------------- history of price lists sent

/** KAN-233: turn a price list into an order: the value of the list, editable, and the date. */
function OrderFromList({ api, list, onPlaced, onCancel, onError }: { api: PriceListsApi; list: SentPriceList; onPlaced: (o: Order) => void; onCancel: () => void; onError: (m: string | null) => void }) {
  const [date, setDate] = useState(todayIso());
  const [value, setValue] = useState(list.value_excl_gst ? String(list.value_excl_gst) : '');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [tried, setTried] = useState(false);
  const v = parsePrice(value);
  const problem = !(v && v > 0) ? 'Type the order value before GST in rupees.' : date > todayIso() ? 'The order date cannot be in the future.' : note.length > 500 ? 'The note is longer than 500 letters.' : null;
  const save = async () => {
    setTried(true);
    if (problem) return;
    setBusy(true);
    onError(null);
    try {
      onPlaced(
        await api.placeOrder(list.lead_id, {
          order_date: date,
          value: v as number,
          note: note.trim() || null,
          lines: orderLinesOf(list),
          warranty_id: list.warranty_id ?? null,
          price_list_id: quoteIdOf(list),
        })
      );
    } catch (e) {
      onError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="flex flex-col gap-3 rounded-genie-md border border-genie-border p-3">
      <p className="text-sm font-medium text-genie-text">
        Order from this price list{list.warranty_name ? ` · ${list.warranty_name}` : ''}
      </p>
      <p className="text-sm text-genie-text-secondary">{list.lines.map((l) => `${l.quantity} × ${l.label}`).join(', ')}</p>
      <div className="flex flex-wrap items-end gap-3">
        <Field label="Order date" className="basis-44">
          <input className={field} type="date" max={todayIso()} value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
        <Field label="Order value before GST (₹)" className="basis-56 grow">
          <input className={field} inputMode="decimal" autoComplete="off" value={value} onChange={(e) => setValue(e.target.value)} />
        </Field>
        <Field label="Note (optional)" className="basis-56 grow">
          <VoiceInput voiceLabel="Note" maxLength={500} autoComplete="off" placeholder="Discount agreed, delivery terms…" value={note} onValueChange={(x) => setNote(x)} />
        </Field>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className="genie-btn-secondary" disabled={busy} onClick={save}>
          Save order
        </button>
        <LinkButton onClick={onCancel}>Cancel</LinkButton>
      </div>
      {tried && problem && <KindNotice title="Order not saved yet" next={problem} />}
    </div>
  );
}

export function PriceListHistory({
  api,
  lists,
  preparedBy,
  title,
  showLead,
  onOpenLead,
  onSent,
  onOrderPlaced,
  onError,
}: {
  api: PriceListsApi;
  /** Newest first. */
  lists: SentPriceList[];
  preparedBy: string;
  title: string;
  /** Price lists screen: show which lead each one was for. */
  showLead?: boolean;
  onOpenLead?: (leadId: string) => void;
  onSent: (row: SentPriceList) => void;
  /** KAN-233: an order was placed from a price list. */
  onOrderPlaced?: (order: Order) => void;
  onError: (m: string | null) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [ordering, setOrdering] = useState<string | null>(null);
  const [ordered, setOrdered] = useState<Set<string>>(new Set());
  const share = canShareFiles();
  const today = new Date();
  const original = (p: SentPriceList) => (p.resent_from ? lists.find((x) => x.id === p.resent_from) : null);

  useEffect(() => {
    let cancelled = false;
    api.listOrderedPriceListIds().then(
      (ids) => !cancelled && setOrdered(new Set(ids)),
      () => undefined
    );
    return () => {
      cancelled = true;
    };
  }, [api]);

  const again = async (p: SentPriceList, how: SentHow) => {
    setBusy(true);
    onError(null);
    setDone(null);
    try {
      const sent = await sendAndRecord(api, resend(p, preparedBy, how), how);
      if (sent) {
        onSent(sent.row);
        setDone(`${sent.file} ${how} again.`);
      }
    } catch (e) {
      onError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="genie-card">
      <div>
        <h3 className="genie-card-title">
          {title} ({lists.length})
        </h3>
        <p className="text-xs text-genie-text-secondary">Every price list shared or downloaded, as it was sent. Sending one again keeps its date, prices and valid-until date. A price list still valid becomes an order with Turn into order.</p>
      </div>
      {done && <p className="text-sm text-genie-success-fg">{done}</p>}
      {lists.length === 0 ? (
        <p className="text-sm text-genie-text-secondary">No price list sent yet.</p>
      ) : (
        <ul className="flex flex-col divide-y divide-genie-border">
          {lists.map((p) => {
            const expired = isExpired(p, today);
            const first = original(p);
            const isOpen = open === p.id;
            const block = orderBlock(p, today, ordered);
            return (
              <li key={p.id} className="flex flex-col gap-2 py-2">
                <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
                  <div className="min-w-0 text-sm">
                    <span className="block font-medium">
                      {formatDateTime(p.made_at)} · {p.sent_how === 'shared' ? 'Shared' : 'Downloaded'}
                      {p.resent_from ? ' again' : ''} by {p.made_by_name}
                    </span>
                    {showLead && (
                      <span className="block">
                        {onOpenLead ? <LinkButton onClick={() => onOpenLead(p.lead_id)}>{p.lead_name}</LinkButton> : p.lead_name}
                        {p.lead_company ? ` · ${p.lead_company}` : ''}
                      </span>
                    )}
                    <span className="block text-genie-text">
                      {p.value_excl_gst !== null && p.value_excl_gst !== undefined ? (
                        <>
                          <span className="font-semibold">{inr(p.value_excl_gst)}</span> before GST{p.kwh ? ` · ${kwhText(p.kwh)}` : ''}
                        </>
                      ) : (
                        <span className="text-genie-text-secondary">No quantities (sent before quantities were added)</span>
                      )}
                      {p.warranty_name ? ` · ${p.warranty_name}` : ''}
                    </span>
                    <span className="block text-genie-text-secondary">
                      {p.lines.length} {p.lines.length === 1 ? 'battery' : 'batteries'}: {p.lines.map((l) => (l.quantity ? `${l.quantity} × ${l.label}` : l.label)).join(', ')}
                    </span>
                    <span className={`block text-xs ${expired ? 'text-genie-danger-fg' : 'text-genie-text-secondary'}`}>
                      Dated {dateText(fromIsoDate(p.list_date))} · {expired ? 'expired' : 'valid until'} {dateText(fromIsoDate(p.valid_until))}
                      {first ? ` · first sent ${formatDateTime(first.made_at)}` : p.resent_from ? ' · a re-send' : ''}
                      {block === 'Order placed' ? ' · order placed' : ''}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {!block && ordering !== p.id && <LinkButton onClick={() => setOrdering(p.id)}>Turn into order</LinkButton>}
                    <LinkButton onClick={() => setOpen(isOpen ? null : p.id)}>{isOpen ? 'Hide prices' : 'Prices'}</LinkButton>
                    {share && (
                      <LinkButton disabled={busy} onClick={() => again(p, 'shared')}>
                        Share again
                      </LinkButton>
                    )}
                    <LinkButton disabled={busy} onClick={() => again(p, 'downloaded')}>
                      Download again
                    </LinkButton>
                  </div>
                </div>
                {ordering === p.id && (
                  <OrderFromList
                    api={api}
                    list={p}
                    onCancel={() => setOrdering(null)}
                    onError={onError}
                    onPlaced={(o) => {
                      setOrdering(null);
                      setOrdered((old) => new Set([...old, quoteIdOf(p)]));
                      setDone(`Order saved for ${p.lead_name}: it counts toward the month's target.`);
                      onOrderPlaced?.(o);
                    }}
                  />
                )}
                {expired && isOpen && <KindNotice title="This price list has expired" next="Prices may have changed: make a new price list for today's prices." />}
                {isOpen && (
                  <table className="w-full text-sm">
                    <tbody>
                      {p.lines.map((l) => (
                        <tr key={l.label} className="border-t border-genie-border">
                          <td className="py-1 pr-3">{l.quantity ? `${l.quantity} × ${l.label}` : l.label}</td>
                          <td className="py-1 pr-3 text-right text-genie-text-secondary">
                            {inr(l.price)} + {l.gst_pct}%
                          </td>
                          <td className="py-1 text-right font-medium">{inr(l.amount_with_gst ?? l.with_gst)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
