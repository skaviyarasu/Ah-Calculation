import React, { useMemo, useState } from 'react';
import type { Chemistry, Pack, Rate } from '../../lib/priceCalculator/index.ts';
import { CHEMISTRIES, gstOn, inr, packLabel, packPrice, packWh, rateMap, sortPacks, whText } from '../../lib/priceCalculator/index.ts';
import type { Lead, NewPriceList, SentHow, SentPriceList } from '../../lib/salesLeads/index.ts';
import { PRICE_LIST_VALID_DAYS, dateText, fromIsoDate, isExpired, newPriceList, pdfInput, priceList, priceListFileName, resend } from '../../lib/salesLeads/index.ts';
import { KindNotice, LinkButton, errorText, formatDateTime } from '../vehicleService/ui.tsx';
import genieWordmark from '../../assets/genie/genie-wordmark-reversed.png';

/**
 * KAN-143: the parts of making a price list, used on a lead's page and on the Price lists screen:
 * ticking the batteries a lead wants, making the PDF (Genie logo, valid for 7 days) and sharing or
 * downloading it, which records it against the lead; and the history of price lists sent.
 */

export interface PriceListsApi {
  addLeadPack(leadId: string, packId: string): Promise<void>;
  removeLeadPack(leadId: string, packId: string): Promise<void>;
  listPriceLists(): Promise<SentPriceList[]>;
  addPriceList(row: NewPriceList): Promise<SentPriceList>;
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

// ---------------------------------------------------------------- tick the batteries

export function BatteryPicker({ api, lead, packs, rates, onChanged, onError }: { api: PriceListsApi; lead: Lead; packs: Pack[]; rates: Rate[]; onChanged: (lead: Lead) => void; onError: (m: string | null) => void }) {
  const [chemistry, setChemistry] = useState<Chemistry>('LFP');
  const [busy, setBusy] = useState(false);
  const byChemistry = useMemo(() => rateMap(rates), [rates]);
  const offered = sortPacks(packs.filter((p) => p.active && p.chemistry === chemistry));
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
        <p className="text-xs text-genie-text-secondary">Tick the batteries {lead.name} wants. Price of one pack, from the admin's price per Wh.</p>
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
      {!byChemistry.get(chemistry) && <KindNotice title={`No ${chemistry} price yet`} next={`Next: ask the admin to set the ${chemistry} price per Wh.`} />}
      {offered.length === 0 ? (
        <KindNotice title={`No ${chemistry} packs listed`} next="Next: ask the admin to add the packs in Price per Wh." />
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

// ---------------------------------------------------------------- the price list: preview, share, download

export function PriceListMaker({
  api,
  lead,
  packs,
  rates,
  preparedBy,
  onSent,
  onError,
}: {
  api: PriceListsApi;
  lead: Lead;
  packs: Pack[];
  rates: Rate[];
  preparedBy: string;
  onSent: (row: SentPriceList) => void;
  onError: (m: string | null) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [made, setMade] = useState<string | null>(null);
  const list = useMemo(() => priceList(lead.pack_ids, packs, rateMap(rates)), [lead.pack_ids, packs, rates]);
  const share = canShareFiles();

  const send = async (how: SentHow) => {
    setBusy(true);
    onError(null);
    setMade(null);
    try {
      const done = await sendAndRecord(api, newPriceList(lead, list.lines, preparedBy, new Date(), how), how);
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
          PDF with the Genie logo, the lead's name, company, phone and location; prepared by {preparedBy || 'you'}; valid for {PRICE_LIST_VALID_DAYS} days.
        </p>
      </div>
      {list.left.length > 0 && <KindNotice title="Not in the price list">{list.left.map((x) => `${packLabel(x.pack)}: ${x.why}`).join(' · ')}</KindNotice>}
      {list.lines.length === 0 ? (
        <p className="text-sm text-genie-text-secondary">Tick at least one battery above.</p>
      ) : (
        <>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-genie-border text-left text-genie-text-secondary">
                  <th className="py-2 pr-3 font-medium">Battery</th>
                  <th className="hidden py-2 pr-3 text-right font-medium sm:table-cell">Before GST</th>
                  <th className="hidden py-2 pr-3 text-right font-medium sm:table-cell">GST</th>
                  <th className="py-2 text-right font-medium">With GST</th>
                </tr>
              </thead>
              <tbody>
                {list.lines.map((l) => (
                  <tr key={l.pack.id} className="border-b border-genie-border last:border-0">
                    <td className="py-2 pr-3">
                      {packLabel(l.pack)}
                      <span className="block text-xs text-genie-text-secondary sm:hidden">
                        {inr(l.price)} + GST {l.gstPct}% {inr(l.gst)}
                      </span>
                    </td>
                    <td className="hidden py-2 pr-3 text-right sm:table-cell">{inr(l.price)}</td>
                    <td className="hidden py-2 pr-3 text-right sm:table-cell">
                      {inr(l.gst)} <span className="text-xs text-genie-text-secondary">({l.gstPct}%)</span>
                    </td>
                    <td className="py-2 text-right font-medium">{inr(l.withGst)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex flex-wrap gap-2">
            {share && (
              <button type="button" className="genie-btn-primary" disabled={busy} onClick={() => send('shared')}>
                Share price list
              </button>
            )}
            <button type="button" className={share ? 'genie-btn-secondary' : 'genie-btn-primary'} disabled={busy} onClick={() => send('downloaded')}>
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

export function PriceListHistory({
  api,
  lists,
  preparedBy,
  title,
  showLead,
  onOpenLead,
  onSent,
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
  onError: (m: string | null) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const share = canShareFiles();
  const today = new Date();
  const original = (p: SentPriceList) => (p.resent_from ? lists.find((x) => x.id === p.resent_from) : null);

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
        <p className="text-xs text-genie-text-secondary">Every price list shared or downloaded, as it was sent. Sending one again keeps its date, prices and valid-until date.</p>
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
                    <span className="block text-genie-text-secondary">
                      {p.lines.length} {p.lines.length === 1 ? 'battery' : 'batteries'}: {p.lines.map((l) => l.label).join(', ')}
                    </span>
                    <span className={`block text-xs ${expired ? 'text-genie-danger-fg' : 'text-genie-text-secondary'}`}>
                      Dated {dateText(fromIsoDate(p.list_date))} · {expired ? 'expired' : 'valid until'} {dateText(fromIsoDate(p.valid_until))}
                      {first ? ` · first sent ${formatDateTime(first.made_at)}` : p.resent_from ? ' · a re-send' : ''}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-2">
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
                {expired && isOpen && <KindNotice title="This price list has expired" next="Prices may have changed: make a new price list for today's prices." />}
                {isOpen && (
                  <table className="w-full text-sm">
                    <tbody>
                      {p.lines.map((l) => (
                        <tr key={l.label} className="border-t border-genie-border">
                          <td className="py-1 pr-3">{l.label}</td>
                          <td className="py-1 pr-3 text-right text-genie-text-secondary">
                            {inr(l.price)} + {l.gst_pct}%
                          </td>
                          <td className="py-1 text-right font-medium">{inr(l.with_gst)}</td>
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
