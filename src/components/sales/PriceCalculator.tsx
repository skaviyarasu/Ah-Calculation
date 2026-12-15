import React, { useCallback, useEffect, useMemo, useState } from 'react';
import type { CalcLine, Chemistry, Dealer, DealerPrice, Pack } from '../../lib/priceCalculator/index.ts';
import { CHEMISTRIES, calcText, calculate, capacitiesFor, findPack, inr, packKwh, packLabel, priceMap, voltagesFor } from '../../lib/priceCalculator/index.ts';
import { ErrorBox, Field, KindNotice, LinkButton, errorText, field, formatDateTime } from '../vehicleService/ui.tsx';

export interface PriceCalculatorApi {
  listPacks(): Promise<Pack[]>;
  listDealers(): Promise<Dealer[]>;
  listDealerPrices(dealerId?: string): Promise<DealerPrice[]>;
}

/**
 * KAN-139: the sales team prices LFP and NMC packs for a dealer. Prices (before GST) come from the
 * dealer's price list that the admin keeps, so everyone quotes the same price; GST is added per pack (18%).
 */
export default function PriceCalculator({ api, initial }: { api: PriceCalculatorApi; /** UI audit: open with a dealer and lines. */ initial?: { dealerId: string; lines: CalcLine[] } }) {
  const [packs, setPacks] = useState<Pack[]>([]);
  const [dealers, setDealers] = useState<Dealer[]>([]);
  const [prices, setPrices] = useState<DealerPrice[]>([]);
  const [dealerId, setDealerId] = useState(initial?.dealerId ?? '');
  const [chemistry, setChemistry] = useState<Chemistry>('LFP');
  const [voltage, setVoltage] = useState('');
  const [capacity, setCapacity] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [lines, setLines] = useState<CalcLine[]>(initial?.lines ?? []);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [p, d] = await Promise.all([api.listPacks(), api.listDealers()]);
        if (cancelled) return;
        setPacks(p);
        setDealers(d.filter((x) => x.active));
      } catch (e) {
        if (!cancelled) setError(errorText(e));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [api]);

  // The dealer's prices are read again each time a dealer is picked: always the admin's latest prices.
  const loadPrices = useCallback(
    async (id: string) => {
      if (!id) return setPrices([]);
      try {
        setPrices(await api.listDealerPrices(id));
      } catch (e) {
        setError(errorText(e));
      }
    },
    [api]
  );
  useEffect(() => {
    loadPrices(dealerId);
  }, [dealerId, loadPrices]);

  const voltages = voltagesFor(packs, chemistry);
  const capacities = voltage ? capacitiesFor(packs, chemistry, Number(voltage)) : [];
  const pack = voltage && capacity ? findPack(packs, chemistry, Number(voltage), Number(capacity)) : null;
  const prices1 = useMemo(() => priceMap(prices, dealerId), [prices, dealerId]);
  const result = useMemo(() => calculate(lines, packs, prices1), [lines, packs, prices1]);
  const dealer = dealers.find((d) => d.id === dealerId) ?? null;
  const lastChange = prices.reduce<string | null>((m, p) => (!m || p.updated_at > m ? p.updated_at : m), null);
  const qty = Math.floor(Number(quantity));

  const pickChemistry = (c: Chemistry) => {
    setChemistry(c);
    setVoltage('');
    setCapacity('');
  };

  const add = () => {
    setNotice(null);
    if (!pack || !(qty >= 1)) return;
    if (!prices1.has(pack.id)) {
      setNotice(packLabel(pack));
      return;
    }
    setLines((old) => {
      const i = old.findIndex((l) => l.packId === pack.id);
      if (i < 0) return [...old, { packId: pack.id, quantity: qty }];
      return old.map((l, k) => (k === i ? { ...l, quantity: l.quantity + qty } : l));
    });
    setQuantity('1');
    setCopied(false);
  };

  const setLineQuantity = (packId: string, value: string) => {
    const n = Math.floor(Number(value));
    setLines((old) => old.map((l) => (l.packId === packId ? { ...l, quantity: n >= 1 ? n : 1 } : l)));
    setCopied(false);
  };

  const copy = async () => {
    if (!dealer) return;
    try {
      await navigator.clipboard.writeText(calcText(dealer.name, result));
      setCopied(true);
    } catch {
      setError('Could not copy. Select the figures and copy them by hand.');
    }
  };

  if (loading) return <p className="text-sm text-genie-text-secondary">Loading prices…</p>;

  return (
    <div className="flex flex-col gap-4">
      <ErrorBox message={error} />
      <section className="genie-card">
        <div>
          <h3 className="genie-card-title">Price calculator</h3>
          <p className="text-xs text-genie-text-secondary">Prices are the dealer's price list set by the admin, before GST. GST is added per pack.</p>
        </div>
        {dealers.length === 0 || packs.length === 0 ? (
          <KindNotice title={dealers.length === 0 ? 'No dealers yet' : 'No packs yet'} next="Next: ask the admin to add dealers, packs and prices in Dealer prices." />
        ) : (
          <>
            <Field label="Dealer" className="w-full sm:max-w-md">
              <select className={field} value={dealerId} onChange={(e) => { setDealerId(e.target.value); setNotice(null); setCopied(false); }}>
                <option value="">Choose a dealer…</option>
                {dealers.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                    {d.city ? ` · ${d.city}` : ''}
                  </option>
                ))}
              </select>
            </Field>
            {dealer && (
              <p className="text-xs text-genie-text-secondary">
                {prices.length} pack{prices.length === 1 ? '' : 's'} priced for {dealer.name}
                {lastChange ? ` · last price change ${formatDateTime(lastChange)}` : ''}
              </p>
            )}
          </>
        )}
      </section>

      {dealer && (
        <section className="genie-card">
          <h3 className="genie-card-title">Add a pack</h3>
          <div className="flex flex-col gap-2">
            <span id="calc-chemistry" className="genie-label">Chemistry</span>
            <div role="radiogroup" aria-labelledby="calc-chemistry" className="grid max-w-md grid-cols-2 gap-2">
              {CHEMISTRIES.map((c) => {
                const on = c === chemistry;
                return (
                  <button key={c} type="button" role="radio" aria-checked={on} className={`${on ? 'genie-choice-selected' : 'genie-choice'} w-full min-w-0`} onClick={() => pickChemistry(c)}>
                    {on && <span aria-hidden="true">✓</span>}
                    {c}
                  </button>
                );
              })}
            </div>
          </div>
          {voltages.length === 0 ? (
            <KindNotice title={`No ${chemistry} packs listed`} next="Next: ask the admin to add the pack in Dealer prices." />
          ) : (
            <div className="flex flex-wrap items-end gap-3">
              <Field label="Voltage" className="basis-36 grow sm:grow-0">
                <select className={field} value={voltage} onChange={(e) => { setVoltage(e.target.value); setCapacity(''); setNotice(null); }}>
                  <option value="">Choose…</option>
                  {voltages.map((v) => (
                    <option key={v} value={v}>
                      {v} V
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Capacity" className="basis-36 grow sm:grow-0">
                <select className={field} value={capacity} disabled={!voltage} onChange={(e) => { setCapacity(e.target.value); setNotice(null); }}>
                  <option value="">Choose…</option>
                  {capacities.map((a) => (
                    <option key={a} value={a}>
                      {a} Ah
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Quantity" className="basis-28 grow sm:grow-0">
                <input className={field} type="number" inputMode="numeric" min={1} step={1} value={quantity} onChange={(e) => setQuantity(e.target.value)} />
              </Field>
              <button type="button" className="genie-btn-primary" disabled={!pack || !(qty >= 1)} onClick={add}>
                Add
              </button>
            </div>
          )}
          {pack && (
            <p className="text-sm text-genie-text">
              {packLabel(pack)} · {packKwh(pack)} kWh ·{' '}
              {prices1.has(pack.id) ? (
                <>
                  <span className="font-medium">{inr(prices1.get(pack.id) ?? 0)}</span> before GST
                </>
              ) : (
                <span className="text-genie-warning-fg">no price for this dealer</span>
              )}
            </p>
          )}
          {notice && (
            <KindNotice title="No price set for this dealer">
              {notice} has no price in {dealer.name}'s price list, so it was not added.
              <br />
              Next: ask the admin to set the price in Dealer prices.
            </KindNotice>
          )}
        </section>
      )}

      {dealer && lines.length > 0 && (
        <section className="genie-card">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="genie-card-title">Calculation · {dealer.name}</h3>
            <div className="flex flex-wrap gap-2">
              <button type="button" className="genie-btn-secondary" onClick={copy}>
                {copied ? 'Copied' : 'Copy'}
              </button>
              <button type="button" className="genie-btn-secondary" onClick={() => { setLines([]); setCopied(false); }}>
                Clear
              </button>
            </div>
          </div>
          {result.unpriced.length > 0 && (
            <KindNotice title="No price set for this dealer">
              {result.unpriced.map(packLabel).join(', ')}: not counted in the total.
              <br />
              Next: remove the line, or ask the admin to set the price.
            </KindNotice>
          )}
          {/* Phone: one card per line; laptop: the table below. */}
          <ul className="flex flex-col gap-3 sm:hidden">
            {lines.map((l) => {
              const priced = result.lines.find((x) => x.pack.id === l.packId);
              const p = packs.find((x) => x.id === l.packId);
              if (!p) return null;
              return (
                <li key={l.packId} className="flex flex-col gap-2 rounded-genie-md border border-genie-border p-3 text-sm">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium">{packLabel(p)}</span>
                    <LinkButton danger onClick={() => setLines((old) => old.filter((x) => x.packId !== l.packId))}>
                      Remove
                    </LinkButton>
                  </div>
                  <div className="flex items-center gap-3">
                    <input aria-label={`Quantity of ${packLabel(p)}`} className={`${field} w-24`} type="number" inputMode="numeric" min={1} step={1} value={l.quantity} onChange={(e) => setLineQuantity(l.packId, e.target.value)} />
                    <span className="text-genie-text-secondary">× {priced ? inr(priced.unitPrice) : 'no price'}</span>
                  </div>
                  {priced && (
                    <dl className="grid grid-cols-2 gap-x-3 gap-y-1">
                      <dt className="text-genie-text-secondary">Before GST</dt>
                      <dd className="text-right">{inr(priced.amount)}</dd>
                      <dt className="text-genie-text-secondary">GST {priced.gstPct}%</dt>
                      <dd className="text-right">{inr(priced.gst)}</dd>
                      <dt className="font-medium">Total</dt>
                      <dd className="text-right font-medium">{inr(priced.total)}</dd>
                    </dl>
                  )}
                </li>
              );
            })}
          </ul>
          <div className="hidden overflow-x-auto sm:block">
            <table className="w-full text-left text-sm">
              <thead className="text-xs text-genie-text-secondary">
                <tr>
                  <th className="py-2 pr-3 font-medium">Pack</th>
                  <th className="py-2 pr-3 font-medium">Qty</th>
                  <th className="py-2 pr-3 text-right font-medium">Price each</th>
                  <th className="py-2 pr-3 text-right font-medium">Before GST</th>
                  <th className="py-2 pr-3 text-right font-medium">GST</th>
                  <th className="py-2 pr-3 text-right font-medium">Total</th>
                  <th className="py-2" />
                </tr>
              </thead>
              <tbody>
                {lines.map((l) => {
                  const priced = result.lines.find((x) => x.pack.id === l.packId);
                  const p = packs.find((x) => x.id === l.packId);
                  if (!p) return null;
                  return (
                    <tr key={l.packId} className="border-t border-genie-border">
                      <td className="py-2 pr-3">{packLabel(p)}</td>
                      <td className="py-2 pr-3">
                        <input aria-label={`Quantity of ${packLabel(p)}`} className={`${field} w-20`} type="number" inputMode="numeric" min={1} step={1} value={l.quantity} onChange={(e) => setLineQuantity(l.packId, e.target.value)} />
                      </td>
                      <td className="py-2 pr-3 text-right">{priced ? inr(priced.unitPrice) : '—'}</td>
                      <td className="py-2 pr-3 text-right">{priced ? inr(priced.amount) : '—'}</td>
                      <td className="py-2 pr-3 text-right">{priced ? `${inr(priced.gst)} (${priced.gstPct}%)` : '—'}</td>
                      <td className="py-2 pr-3 text-right font-medium">{priced ? inr(priced.total) : 'No price'}</td>
                      <td className="py-2 text-right">
                        <LinkButton danger onClick={() => setLines((old) => old.filter((x) => x.packId !== l.packId))}>
                          Remove
                        </LinkButton>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <dl className="ml-auto grid w-full max-w-sm grid-cols-2 gap-x-4 gap-y-1 text-sm">
            <dt className="text-genie-text-secondary">Price before GST</dt>
            <dd className="text-right">{inr(result.amount)}</dd>
            {result.gstByRate.map((r) => (
              <React.Fragment key={r.pct}>
                <dt className="text-genie-text-secondary">GST {r.pct}%</dt>
                <dd className="text-right">{inr(r.gst)}</dd>
              </React.Fragment>
            ))}
            <dt className="border-t border-genie-border pt-1 text-base font-semibold">Total</dt>
            <dd className="border-t border-genie-border pt-1 text-right text-base font-semibold">{inr(result.total)}</dd>
          </dl>
        </section>
      )}
    </div>
  );
}
