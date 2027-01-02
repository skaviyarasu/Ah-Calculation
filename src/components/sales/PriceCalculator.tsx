import React, { useEffect, useMemo, useState } from 'react';
import type { CalcLine, Chemistry, Pack, Rate, Warranty } from '../../lib/priceCalculator/index.ts';
import { CHEMISTRIES, calcText, calculate, capacitiesFor, defaultWarranty, findPack, inr, inrRate, isOffered, packLabel, packPrice, packWh, rateMap, voltagesFor, whText } from '../../lib/priceCalculator/index.ts';
import { ErrorBox, Field, KindNotice, LinkButton, errorText, field, formatDateTime } from '../vehicleService/ui.tsx';
import VoiceInput from '../VoiceInput.tsx';

export interface PriceCalculatorApi {
  listPacks(): Promise<Pack[]>;
  /** Warranty options with their prices; the calculator uses the default one. */
  listWarranties(): Promise<Warranty[]>;
}

/**
 * KAN-139 / KAN-140: the sales team prices LFP and NMC packs. Each chemistry has one price per Wh (before
 * GST) set by the admin, the same for every dealer, so everyone quotes the same price.
 * Pack price = V × Ah × price per Wh; GST (18%) is added.
 */
export default function PriceCalculator({ api, initial }: { api: PriceCalculatorApi; /** UI audit: open with lines. */ initial?: { lines: CalcLine[]; forWhom?: string } }) {
  const [packs, setPacks] = useState<Pack[]>([]);
  const [rates, setRates] = useState<Rate[]>([]);
  const [chemistry, setChemistry] = useState<Chemistry>('LFP');
  const [voltage, setVoltage] = useState('');
  const [capacity, setCapacity] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [lines, setLines] = useState<CalcLine[]>(initial?.lines ?? []);
  const [forWhom, setForWhom] = useState(initial?.forWhom ?? '');
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [loading, setLoading] = useState(true);

  // Read on every visit (and on pull to refresh): always the admin's latest prices.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [p, w] = await Promise.all([api.listPacks(), api.listWarranties()]);
        if (cancelled) return;
        const def = defaultWarranty(w);
        setPacks(p.map((x) => ({ ...x, active: isOffered(x, def) }))); // KAN-272: only what is sold with the default warranty
        setRates(def?.rates ?? []);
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

  const byChemistry = useMemo(() => rateMap(rates), [rates]);
  const result = useMemo(() => calculate(lines, packs, byChemistry), [lines, packs, byChemistry]);
  const voltages = voltagesFor(packs, chemistry);
  const capacities = voltage ? capacitiesFor(packs, chemistry, Number(voltage)) : [];
  const pack = voltage && capacity ? findPack(packs, chemistry, Number(voltage), Number(capacity)) : null;
  const rate = byChemistry.get(chemistry) ?? null;
  const qty = Math.floor(Number(quantity));
  const changed = (f: () => void) => {
    f();
    setCopied(false);
  };

  const pickChemistry = (c: Chemistry) => {
    setChemistry(c);
    setVoltage('');
    setCapacity('');
  };

  const add = () => {
    if (!pack || !rate || !(qty >= 1)) return;
    changed(() =>
      setLines((old) => {
        const i = old.findIndex((l) => l.packId === pack.id);
        if (i < 0) return [...old, { packId: pack.id, quantity: qty }];
        return old.map((l, k) => (k === i ? { ...l, quantity: l.quantity + qty } : l));
      })
    );
    setQuantity('1');
  };

  const setLineQuantity = (packId: string, value: string) => {
    const n = Math.floor(Number(value));
    changed(() => setLines((old) => old.map((l) => (l.packId === packId ? { ...l, quantity: n >= 1 ? n : 1 } : l))));
  };
  const removeLine = (packId: string) => changed(() => setLines((old) => old.filter((x) => x.packId !== packId)));

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(calcText(result, forWhom));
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
          <p className="text-xs text-genie-text-secondary">Price per Wh set by the admin for the default warranty, the same for every dealer. Pack price = V × Ah × price per Wh, before GST. For another warranty, make a price list for the lead.</p>
        </div>
        <div className="flex flex-wrap gap-x-6 gap-y-1 text-sm">
          {CHEMISTRIES.map((c) => {
            const r = byChemistry.get(c);
            return (
              <span key={c}>
                <span className="font-medium">{c}</span> {r ? `${inrRate(r.rate_per_wh)} per Wh · GST ${r.gst_pct}%` : <span className="text-genie-warning-fg">no price yet</span>}
              </span>
            );
          })}
          {rates.length > 0 && <span className="text-xs text-genie-text-secondary">last changed {formatDateTime(rates.reduce((m, r) => (r.updated_at > m ? r.updated_at : m), ''))}</span>}
        </div>
      </section>

      {packs.length === 0 ? (
        <KindNotice title="No packs yet" next="Next: ask the admin to add the LFP and NMC packs in Price per Wh." />
      ) : (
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
          {!rate && <KindNotice title={`No ${chemistry} price yet`} next={`Next: ask the admin to set the ${chemistry} price per Wh.`} />}
          {voltages.length === 0 ? (
            <KindNotice title={`No ${chemistry} packs listed`} next="Next: ask the admin to add the pack in Price per Wh." />
          ) : (
            <div className="flex flex-wrap items-end gap-3">
              <Field label="Voltage" className="basis-36 grow sm:grow-0">
                <select className={field} value={voltage} onChange={(e) => { setVoltage(e.target.value); setCapacity(''); }}>
                  <option value="">Choose…</option>
                  {voltages.map((v) => (
                    <option key={v} value={v}>
                      {v} V
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Capacity" className="basis-36 grow sm:grow-0">
                <select className={field} value={capacity} disabled={!voltage} onChange={(e) => setCapacity(e.target.value)}>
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
              <button type="button" className="genie-btn-primary" disabled={!pack || !rate || !(qty >= 1)} onClick={add}>
                Add
              </button>
            </div>
          )}
          {pack && rate && (
            <p className="text-sm text-genie-text">
              {packLabel(pack)} · {whText(packWh(pack))} Wh × {inrRate(rate.rate_per_wh)} = <span className="font-medium">{inr(packPrice(pack, rate.rate_per_wh))}</span> before GST
            </p>
          )}
        </section>
      )}

      {lines.length > 0 && (
        <section className="genie-card">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="genie-card-title">Calculation</h3>
            <div className="flex flex-wrap gap-2">
              <button type="button" className="genie-btn-secondary" onClick={copy}>
                {copied ? 'Copied' : 'Copy'}
              </button>
              <button type="button" className="genie-btn-secondary" onClick={() => changed(() => setLines([]))}>
                Clear
              </button>
            </div>
          </div>
          <Field label="For (dealer or customer, optional)" className="w-full sm:max-w-md">
            <VoiceInput voiceLabel="For whom" english value={forWhom} onValueChange={(v) => changed(() => setForWhom(v))} />
          </Field>
          {result.unpriced.length > 0 && (
            <KindNotice title="No price per Wh yet">
              {result.unpriced.map(packLabel).join(', ')}: not counted in the total.
              <br />
              Next: remove the line, or ask the admin to set the price per Wh.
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
                    <LinkButton danger onClick={() => removeLine(l.packId)}>
                      Remove
                    </LinkButton>
                  </div>
                  <div className="flex items-center gap-3">
                    <input aria-label={`Quantity of ${packLabel(p)}`} className={`${field} w-24`} type="number" inputMode="numeric" min={1} step={1} value={l.quantity} onChange={(e) => setLineQuantity(l.packId, e.target.value)} />
                    <span className="text-genie-text-secondary">× {priced ? inr(priced.unitPrice) : 'no price'}</span>
                  </div>
                  {priced && (
                    <dl className="grid grid-cols-2 gap-x-3 gap-y-1">
                      <dt className="text-genie-text-secondary">{whText(priced.wh)} Wh × {inrRate(priced.ratePerWh)}</dt>
                      <dd className="text-right">{inr(priced.unitPrice)} each</dd>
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
                  <th className="py-2 pr-3 font-medium">Wh</th>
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
                      <td className="py-2 pr-3">{whText(packWh(p))}</td>
                      <td className="py-2 pr-3">
                        <input aria-label={`Quantity of ${packLabel(p)}`} className={`${field} w-20`} type="number" inputMode="numeric" min={1} step={1} value={l.quantity} onChange={(e) => setLineQuantity(l.packId, e.target.value)} />
                      </td>
                      <td className="py-2 pr-3 text-right">{priced ? inr(priced.unitPrice) : '—'}</td>
                      <td className="py-2 pr-3 text-right">{priced ? inr(priced.amount) : '—'}</td>
                      <td className="py-2 pr-3 text-right">{priced ? `${inr(priced.gst)} (${priced.gstPct}%)` : '—'}</td>
                      <td className="py-2 pr-3 text-right font-medium">{priced ? inr(priced.total) : 'No price'}</td>
                      <td className="py-2 text-right">
                        <LinkButton danger onClick={() => removeLine(l.packId)}>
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
