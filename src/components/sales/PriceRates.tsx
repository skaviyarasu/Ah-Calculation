import React, { useCallback, useEffect, useMemo, useState } from 'react';
import type { Chemistry, Pack, Rate, RateChange } from '../../lib/priceCalculator/index.ts';
import { CHEMISTRIES, gstOn, inr, inrRate, packPrice, packWh, parseRate, rateMap, sortPacks, whText } from '../../lib/priceCalculator/index.ts';
import { ConfirmButton, ErrorBox, Field, KindNotice, LinkButton, errorText, field, formatDateTime } from '../vehicleService/ui.tsx';
import type { PriceCalculatorApi } from './PriceCalculator.tsx';

export interface PriceRatesApi extends PriceCalculatorApi {
  savePack(pack: Partial<Pack> & Pick<Pack, 'chemistry' | 'voltage_v' | 'capacity_ah' | 'active'>): Promise<Pack>;
  setRate(chemistry: Chemistry, ratePerWh: number, gstPct: number): Promise<unknown>;
  listRateHistory(): Promise<RateChange[]>;
}

type RateDraft = { rate: string; gst: string };

/**
 * KAN-139 / KAN-140: the admin sets the price per Wh (before GST) and GST % for LFP and for NMC, the same for
 * every dealer, and keeps a separate list of packs (voltage, Ah) for each chemistry. The sales team's
 * Price calculator reads these, so a change here is the price everyone uses from their next load.
 */
export default function PriceRates({ api }: { api: PriceRatesApi }) {
  const [packs, setPacks] = useState<Pack[]>([]);
  const [rates, setRates] = useState<Rate[]>([]);
  const [history, setHistory] = useState<RateChange[]>([]);
  const [drafts, setDrafts] = useState<Partial<Record<Chemistry, RateDraft>>>({});
  const [newPack, setNewPack] = useState<Record<Chemistry, { voltage: string; capacity: string }>>({ LFP: { voltage: '', capacity: '' }, NMC: { voltage: '', capacity: '' } });
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const [p, r, h] = await Promise.all([api.listPacks(), api.listRates(), api.listRateHistory()]);
    setPacks(sortPacks(p));
    setRates(r);
    setHistory(h);
  }, [api]);
  useEffect(() => {
    load().catch((e) => setError(errorText(e)));
  }, [load]);

  const run = async (action: () => Promise<unknown>, duplicate = 'It') => {
    setBusy(true);
    setError(null);
    setSaved(null);
    try {
      await action();
      return true;
    } catch (e) {
      const text = errorText(e);
      setError(/duplicate key|unique/i.test(text) ? `${duplicate} is already in the list.` : text);
      return false;
    } finally {
      setBusy(false);
    }
  };

  const current = useMemo(() => rateMap(rates), [rates]);
  const draftOf = (c: Chemistry): RateDraft => {
    const r = current.get(c);
    return drafts[c] ?? { rate: r ? String(r.rate_per_wh) : '', gst: r ? String(r.gst_pct) : '18' };
  };
  const parsedOf = (c: Chemistry) => {
    const d = draftOf(c);
    const rate = parseRate(d.rate);
    const gst = d.gst.trim() === '' ? null : Number(d.gst);
    return { rate, gst: gst !== null && gst >= 0 && gst <= 100 ? gst : null };
  };
  const touched = CHEMISTRIES.filter((c) => drafts[c] !== undefined);
  const invalid = touched.filter((c) => {
    const { rate, gst } = parsedOf(c);
    return rate === null || gst === null;
  });
  const changes = touched.filter((c) => {
    if (invalid.includes(c)) return false;
    const { rate, gst } = parsedOf(c);
    const r = current.get(c);
    return !r || r.rate_per_wh !== rate || r.gst_pct !== gst;
  });

  const saveRates = () =>
    run(async () => {
      for (const c of changes) {
        const { rate, gst } = parsedOf(c);
        await api.setRate(c, rate as number, gst as number);
      }
      const names = changes.join(' and ');
      await load();
      setDrafts({});
      setSaved(`${names} price saved. The sales team sees it from their next load.`);
    });

  const addPack = async (c: Chemistry) => {
    const v = Number(newPack[c].voltage);
    const a = Number(newPack[c].capacity);
    if (!(v > 0 && a > 0)) return;
    const ok = await run(async () => {
      await api.savePack({ chemistry: c, voltage_v: v, capacity_ah: a, active: true });
      await load();
    }, `${c} ${v} V ${a} Ah`);
    if (ok) setNewPack({ ...newPack, [c]: { voltage: '', capacity: '' } });
  };
  const setActive = (p: Pack, active: boolean) =>
    run(async () => {
      await api.savePack({ ...p, active });
      await load();
    });

  return (
    <div className="flex flex-col gap-6">
      <ErrorBox message={error} />

      <section className="genie-card">
        <div>
          <h3 className="genie-card-title">Price per Wh</h3>
          <p className="text-xs text-genie-text-secondary">
            Before GST, the same for every dealer. Pack price = V × Ah × price per Wh (for example 48 V × 30 Ah × 11.9). The sales team's Price calculator uses these prices; they cannot change them.
          </p>
        </div>
        <div className="flex flex-col gap-4">
          {CHEMISTRIES.map((c) => {
            const d = draftOf(c);
            const r = current.get(c);
            const bad = invalid.includes(c);
            return (
              <div key={c} className="flex flex-wrap items-end gap-3">
                <span className="w-12 pb-3 text-base font-semibold">{c}</span>
                <Field label={`${c} price per Wh ₹`} className="basis-44 grow sm:grow-0">
                  <input
                    className={`${field} ${bad ? 'border-genie-danger-fg' : changes.includes(c) ? 'border-genie-primary' : ''}`}
                    inputMode="decimal"
                    placeholder="Not set"
                    value={d.rate}
                    onChange={(e) => setDrafts({ ...drafts, [c]: { ...d, rate: e.target.value } })}
                  />
                </Field>
                <Field label="GST %" className="basis-24 grow sm:grow-0">
                  <input className={field} type="number" inputMode="decimal" min={0} max={100} step="0.01" value={d.gst} onChange={(e) => setDrafts({ ...drafts, [c]: { ...d, gst: e.target.value } })} />
                </Field>
                <span className="pb-3 text-xs text-genie-text-secondary">
                  {r ? `now ${inrRate(r.rate_per_wh)} · GST ${r.gst_pct}% · since ${formatDateTime(r.updated_at)}` : 'not set yet: the calculator cannot price ' + c}
                </span>
              </div>
            );
          })}
        </div>
        {invalid.length > 0 && <KindNotice title="Check the price" next="Next: type a number such as 11.9 or 11.95 (up to 4 decimals), and GST from 0 to 100." />}
        {saved && <p className="text-sm text-genie-success-fg">{saved}</p>}
        <div className="flex flex-wrap gap-3">
          <button type="button" className="genie-btn-primary" disabled={busy || changes.length === 0 || invalid.length > 0} onClick={saveRates}>
            Save prices
          </button>
          {touched.length > 0 && (
            <button type="button" className="genie-btn-secondary" disabled={busy} onClick={() => setDrafts({})}>
              Undo changes
            </button>
          )}
        </div>
      </section>

      {CHEMISTRIES.map((c) => {
        const list = packs.filter((p) => p.chemistry === c);
        const r = current.get(c);
        const np = newPack[c];
        const valid = Number(np.voltage) > 0 && Number(np.capacity) > 0;
        return (
          <section key={c} className="genie-card">
            <div>
              <h3 className="genie-card-title">{c} packs</h3>
              <p className="text-xs text-genie-text-secondary">The {c} voltages and capacities the sales team can pick. A hidden pack is not offered in the calculator.</p>
            </div>
            {list.length === 0 ? (
              <p className="text-sm text-genie-text-secondary">No {c} packs yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="text-xs text-genie-text-secondary">
                    <tr>
                      <th className="py-2 pr-3 font-medium">Voltage</th>
                      <th className="py-2 pr-3 font-medium">Ah</th>
                      <th className="hidden py-2 pr-3 font-medium sm:table-cell">Wh</th>
                      <th className="py-2 pr-3 text-right font-medium">Price before GST</th>
                      <th className="hidden py-2 pr-3 text-right font-medium sm:table-cell">With GST</th>
                      <th className="py-2" />
                    </tr>
                  </thead>
                  <tbody>
                    {list.map((p) => {
                      const price = r ? packPrice(p, r.rate_per_wh) : null;
                      return (
                        <tr key={p.id} className={`border-t border-genie-border ${p.active ? '' : 'text-genie-text-secondary'}`}>
                          <td className="py-2 pr-3">{Number(p.voltage_v)} V</td>
                          <td className="py-2 pr-3">
                            {Number(p.capacity_ah)} Ah{!p.active && <span className="ml-2 text-xs">(hidden)</span>}
                          </td>
                          <td className="hidden py-2 pr-3 sm:table-cell">{whText(packWh(p))}</td>
                          <td className="py-2 pr-3 text-right">{price === null ? '—' : inr(price)}</td>
                          <td className="hidden py-2 pr-3 text-right sm:table-cell">{price === null || !r ? '—' : inr(price + gstOn(price, r.gst_pct))}</td>
                          <td className="py-2 text-right">
                            {p.active ? (
                              <ConfirmButton link danger disabled={busy} question={`Hide ${c} ${Number(p.voltage_v)} V ${Number(p.capacity_ah)} Ah?`} confirmLabel="Hide" onConfirm={() => setActive(p, false)}>
                                Hide
                              </ConfirmButton>
                            ) : (
                              <LinkButton disabled={busy} onClick={() => setActive(p, true)}>
                                Show again
                              </LinkButton>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
            <div className="flex flex-wrap items-end gap-3">
              <Field label="Voltage (V)" className="basis-32 grow sm:grow-0">
                <input className={field} type="number" inputMode="decimal" min={0} step="0.1" value={np.voltage} onChange={(e) => setNewPack({ ...newPack, [c]: { ...np, voltage: e.target.value } })} />
              </Field>
              <Field label="Capacity (Ah)" className="basis-32 grow sm:grow-0">
                <input className={field} type="number" inputMode="decimal" min={0} step="0.1" value={np.capacity} onChange={(e) => setNewPack({ ...newPack, [c]: { ...np, capacity: e.target.value } })} />
              </Field>
              <button type="button" className="genie-btn-secondary" disabled={busy || !valid} onClick={() => addPack(c)}>
                Add {c} pack
              </button>
            </div>
          </section>
        );
      })}

      <section className="genie-card">
        <h3 className="genie-card-title">Price history</h3>
        {history.length === 0 ? (
          <p className="text-sm text-genie-text-secondary">No price changes yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-xs text-genie-text-secondary">
                <tr>
                  <th className="py-2 pr-3 font-medium">When</th>
                  <th className="py-2 pr-3 font-medium">Chemistry</th>
                  <th className="py-2 pr-3 text-right font-medium">Old per Wh</th>
                  <th className="py-2 pr-3 text-right font-medium">New per Wh</th>
                  <th className="hidden py-2 pr-3 text-right font-medium sm:table-cell">GST</th>
                </tr>
              </thead>
              <tbody>
                {history.map((h) => (
                  <tr key={h.id} className="border-t border-genie-border">
                    <td className="py-2 pr-3">{formatDateTime(h.changed_at)}</td>
                    <td className="py-2 pr-3">{h.chemistry}</td>
                    <td className="py-2 pr-3 text-right">{h.old_rate === null ? '—' : inrRate(h.old_rate)}</td>
                    <td className="py-2 pr-3 text-right">{h.new_rate === null ? 'removed' : inrRate(h.new_rate)}</td>
                    <td className="hidden py-2 pr-3 text-right sm:table-cell">
                      {h.old_gst_pct !== null && h.new_gst_pct !== null && Number(h.old_gst_pct) !== Number(h.new_gst_pct) ? `${h.old_gst_pct}% → ${h.new_gst_pct}%` : `${h.new_gst_pct ?? h.old_gst_pct}%`}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
