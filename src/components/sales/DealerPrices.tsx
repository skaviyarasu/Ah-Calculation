import React, { useCallback, useEffect, useMemo, useState } from 'react';
import type { Chemistry, Dealer, DealerPrice, Pack, PriceChange } from '../../lib/priceCalculator/index.ts';
import { CHEMISTRIES, gstOn, inr, packKwh, packLabel, parsePrice, sortPacks } from '../../lib/priceCalculator/index.ts';
import { ConfirmButton, ErrorBox, Field, KindNotice, LinkButton, errorText, field, formatDateTime } from '../vehicleService/ui.tsx';
import type { PriceCalculatorApi } from './PriceCalculator.tsx';

export interface DealerPricesApi extends PriceCalculatorApi {
  savePack(pack: Partial<Pack> & Pick<Pack, 'chemistry' | 'voltage_v' | 'capacity_ah' | 'gst_pct' | 'active'>): Promise<Pack>;
  saveDealer(dealer: Partial<Dealer> & Pick<Dealer, 'name' | 'active'>): Promise<Dealer>;
  setDealerPrice(dealerId: string, packId: string, price: number | null): Promise<unknown>;
  listPriceHistory(dealerId: string): Promise<PriceChange[]>;
}

const duplicateText = (e: unknown, what: string) => {
  const text = errorText(e);
  return /duplicate key|unique/i.test(text) ? `${what} is already in the list.` : text;
};

/**
 * KAN-139: the admin keeps the packs (LFP / NMC, voltage, Ah, GST %), the dealers and each dealer's price
 * per pack before GST. The sales team's Price calculator reads these, so a change here is the price
 * everyone uses from their next load. Every price change is kept in the history.
 */
export default function DealerPrices({ api, initialDealerId = '' }: { api: DealerPricesApi; /** UI audit: open on a dealer. */ initialDealerId?: string }) {
  const [packs, setPacks] = useState<Pack[]>([]);
  const [dealers, setDealers] = useState<Dealer[]>([]);
  const [prices, setPrices] = useState<DealerPrice[]>([]);
  const [history, setHistory] = useState<PriceChange[]>([]);
  const [dealerId, setDealerId] = useState(initialDealerId);
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [newDealer, setNewDealer] = useState({ name: '', city: '', phone: '' });
  const [newPack, setNewPack] = useState({ chemistry: 'LFP' as Chemistry, voltage: '', capacity: '', gst: '18' });

  const loadLists = useCallback(async () => {
    const [p, d] = await Promise.all([api.listPacks(), api.listDealers()]);
    setPacks(sortPacks(p));
    setDealers(d);
  }, [api]);
  const loadDealer = useCallback(
    async (id: string) => {
      if (!id) {
        setPrices([]);
        setHistory([]);
        return;
      }
      const [p, h] = await Promise.all([api.listDealerPrices(id), api.listPriceHistory(id)]);
      setPrices(p);
      setHistory(h);
    },
    [api]
  );

  useEffect(() => {
    loadLists().catch((e) => setError(errorText(e)));
  }, [loadLists]);
  useEffect(() => {
    setEdits({});
    setSaved(null);
    loadDealer(dealerId).catch((e) => setError(errorText(e)));
  }, [dealerId, loadDealer]);

  const run = async (action: () => Promise<unknown>, what = 'It') => {
    setBusy(true);
    setError(null);
    setSaved(null);
    try {
      await action();
      return true;
    } catch (e) {
      setError(duplicateText(e, what));
      return false;
    } finally {
      setBusy(false);
    }
  };

  const current = useMemo(() => new Map(prices.map((p) => [p.pack_id, Number(p.price)])), [prices]);
  const dealer = dealers.find((d) => d.id === dealerId) ?? null;
  const packById = useMemo(() => new Map(packs.map((p) => [p.id, p])), [packs]);
  const shownPacks = packs.filter((p) => p.active || current.has(p.id));

  // What the typed prices would change: a number = set, empty = remove, unchanged = nothing.
  const changes = Object.entries(edits).flatMap(([packId, text]) => {
    const before = current.get(packId);
    if (text.trim() === '') return before === undefined ? [] : [{ packId, price: null as number | null }];
    const price = parsePrice(text);
    if (price === null || price === before) return [];
    return [{ packId, price }];
  });
  const invalid = Object.entries(edits).filter(([, text]) => text.trim() !== '' && parsePrice(text) === null).map(([id]) => id);

  const savePrices = () =>
    run(async () => {
      for (const c of changes) await api.setDealerPrice(dealerId, c.packId, c.price);
      const n = changes.length;
      await loadDealer(dealerId);
      setEdits({});
      setSaved(`${n} price${n === 1 ? '' : 's'} saved for ${dealer?.name}. The sales team sees ${n === 1 ? 'it' : 'them'} from their next load.`);
    });

  const addDealer = async () => {
    const name = newDealer.name.trim();
    if (!name) return;
    const ok = await run(async () => {
      const d = await api.saveDealer({ name, city: newDealer.city.trim() || null, phone: newDealer.phone.trim() || null, active: true });
      await loadLists();
      setDealerId(d.id);
    }, `Dealer "${name}"`);
    if (ok) setNewDealer({ name: '', city: '', phone: '' });
  };

  const newVoltage = Number(newPack.voltage);
  const newCapacity = Number(newPack.capacity);
  const newGst = Number(newPack.gst);
  const packValid = newVoltage > 0 && newCapacity > 0 && newPack.gst.trim() !== '' && newGst >= 0 && newGst <= 100;
  const addPack = async () => {
    if (!packValid) return;
    const label = packLabel({ chemistry: newPack.chemistry, voltage_v: newVoltage, capacity_ah: newCapacity });
    const ok = await run(async () => {
      await api.savePack({ chemistry: newPack.chemistry, voltage_v: newVoltage, capacity_ah: newCapacity, gst_pct: newGst, active: true });
      await loadLists();
    }, label);
    if (ok) setNewPack({ ...newPack, voltage: '', capacity: '' });
  };

  return (
    <div className="flex flex-col gap-6">
      <ErrorBox message={error} />

      <section className="genie-card">
        <div>
          <h3 className="genie-card-title">Dealer prices</h3>
          <p className="text-xs text-genie-text-secondary">
            Price per pack for each dealer, before GST. The sales team's Price calculator uses these prices and adds GST; they cannot change them.
          </p>
        </div>
        <Field label="Dealer" className="w-full sm:max-w-md">
          <select className={field} value={dealerId} onChange={(e) => setDealerId(e.target.value)}>
            <option value="">Choose a dealer…</option>
            {dealers.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
                {d.city ? ` · ${d.city}` : ''}
                {d.active ? '' : ' (inactive)'}
              </option>
            ))}
          </select>
        </Field>
        {saved && <p className="text-sm text-genie-success-fg">{saved}</p>}
        {dealer && shownPacks.length === 0 && <KindNotice title="No packs yet" next="Next: add the LFP and NMC packs under Packs below." />}
        {dealer && shownPacks.length > 0 && (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="text-xs text-genie-text-secondary">
                  <tr>
                    <th className="py-2 pr-3 font-medium">Pack</th>
                    <th className="hidden py-2 pr-3 font-medium sm:table-cell">kWh</th>
                    <th className="py-2 pr-3 font-medium">Price before GST ₹</th>
                    <th className="hidden py-2 pr-3 text-right font-medium sm:table-cell">With GST</th>
                  </tr>
                </thead>
                <tbody>
                  {shownPacks.map((p) => {
                    const before = current.get(p.id);
                    const text = edits[p.id] ?? (before === undefined ? '' : String(before));
                    const typed = text.trim() === '' ? null : parsePrice(text);
                    const changed = (edits[p.id] !== undefined) && (text.trim() === '' ? before !== undefined : typed !== before);
                    return (
                      <tr key={p.id} className="border-t border-genie-border">
                        <td className="py-2 pr-3">
                          {packLabel(p)}
                          {!p.active && <span className="ml-2 text-xs text-genie-text-secondary">(inactive)</span>}
                        </td>
                        <td className="hidden py-2 pr-3 sm:table-cell">{packKwh(p)}</td>
                        <td className="py-2 pr-3">
                          <input
                            aria-label={`Price of ${packLabel(p)} before GST`}
                            className={`${field} w-full max-w-40 ${invalid.includes(p.id) ? 'border-genie-danger-fg' : changed ? 'border-genie-primary' : ''}`}
                            inputMode="decimal"
                            placeholder="No price"
                            value={text}
                            onChange={(e) => setEdits({ ...edits, [p.id]: e.target.value })}
                          />
                          {typed !== null && <span className="block text-xs text-genie-text-secondary sm:hidden">{inr(typed + gstOn(typed, p.gst_pct))} with GST</span>}
                          {changed && (
                            <span className="text-xs text-genie-text-secondary sm:ml-2">{text.trim() === '' ? 'will be removed' : before === undefined ? 'new' : `was ${inr(before)}`}</span>
                          )}
                        </td>
                        <td className="hidden py-2 pr-3 text-right sm:table-cell">{typed === null ? '—' : `${inr(typed + gstOn(typed, p.gst_pct))} (${p.gst_pct}%)`}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {invalid.length > 0 && <KindNotice title="Check the price" next="Next: type a number such as 25000 or 25000.50, or leave it empty for no price." />}
            <div className="flex flex-wrap gap-3">
              <button type="button" className="genie-btn-primary" disabled={busy || changes.length === 0 || invalid.length > 0} onClick={savePrices}>
                Save prices{changes.length ? ` (${changes.length})` : ''}
              </button>
              {Object.keys(edits).length > 0 && (
                <button type="button" className="genie-btn-secondary" disabled={busy} onClick={() => setEdits({})}>
                  Undo changes
                </button>
              )}
            </div>
          </>
        )}
      </section>

      {dealer && (
        <section className="genie-card">
          <h3 className="genie-card-title">Price history · {dealer.name}</h3>
          {history.length === 0 ? (
            <p className="text-sm text-genie-text-secondary">No price changes yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="text-xs text-genie-text-secondary">
                  <tr>
                    <th className="py-2 pr-3 font-medium">When</th>
                    <th className="py-2 pr-3 font-medium">Pack</th>
                    <th className="py-2 pr-3 text-right font-medium">Old</th>
                    <th className="py-2 pr-3 text-right font-medium">New</th>
                  </tr>
                </thead>
                <tbody>
                  {history.map((h) => {
                    const p = packById.get(h.pack_id);
                    return (
                      <tr key={h.id} className="border-t border-genie-border">
                        <td className="py-2 pr-3">{formatDateTime(h.changed_at)}</td>
                        <td className="py-2 pr-3">{p ? packLabel(p) : '—'}</td>
                        <td className="py-2 pr-3 text-right">{h.old_price === null ? '—' : inr(h.old_price)}</td>
                        <td className="py-2 pr-3 text-right">{h.new_price === null ? 'removed' : inr(h.new_price)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      <section className="genie-card">
        <h3 className="genie-card-title">Dealers</h3>
        {dealers.length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-xs text-genie-text-secondary">
                <tr>
                  <th className="py-2 pr-3 font-medium">Dealer</th>
                  <th className="py-2 pr-3 font-medium">City</th>
                  <th className="hidden py-2 pr-3 font-medium sm:table-cell">Phone</th>
                  <th className="py-2" />
                </tr>
              </thead>
              <tbody>
                {dealers.map((d) => (
                  <tr key={d.id} className="border-t border-genie-border">
                    <td className="py-2 pr-3">
                      {d.name}
                      {!d.active && <span className="ml-2 text-xs text-genie-text-secondary">(inactive)</span>}
                    </td>
                    <td className="py-2 pr-3">{d.city || '—'}</td>
                    <td className="hidden py-2 pr-3 sm:table-cell">{d.phone || '—'}</td>
                    <td className="py-2 text-right">
                      {d.active ? (
                        <ConfirmButton link danger disabled={busy} question={`Hide ${d.name} from the calculator?`} confirmLabel="Hide" onConfirm={() => run(async () => { await api.saveDealer({ ...d, active: false }); await loadLists(); })}>
                          Hide
                        </ConfirmButton>
                      ) : (
                        <LinkButton disabled={busy} onClick={() => run(async () => { await api.saveDealer({ ...d, active: true }); await loadLists(); })}>
                          Show again
                        </LinkButton>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="flex flex-wrap items-end gap-3">
          <Field label="Dealer name" className="basis-56 grow sm:grow-0">
            <input className={field} value={newDealer.name} onChange={(e) => setNewDealer({ ...newDealer, name: e.target.value })} />
          </Field>
          <Field label="City" className="basis-40 grow sm:grow-0">
            <input className={field} value={newDealer.city} onChange={(e) => setNewDealer({ ...newDealer, city: e.target.value })} />
          </Field>
          <Field label="Phone" className="basis-40 grow sm:grow-0">
            <input className={field} inputMode="tel" value={newDealer.phone} onChange={(e) => setNewDealer({ ...newDealer, phone: e.target.value })} />
          </Field>
          <button type="button" className="genie-btn-secondary" disabled={busy || !newDealer.name.trim()} onClick={addDealer}>
            Add dealer
          </button>
        </div>
      </section>

      <section className="genie-card">
        <div>
          <h3 className="genie-card-title">Packs</h3>
          <p className="text-xs text-genie-text-secondary">The LFP and NMC packs the sales team can price. A pack with prices cannot be deleted; hide it instead.</p>
        </div>
        {packs.length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-xs text-genie-text-secondary">
                <tr>
                  <th className="py-2 pr-3 font-medium">Pack</th>
                  <th className="py-2 pr-3 font-medium">kWh</th>
                  <th className="py-2 pr-3 font-medium">GST</th>
                  <th className="py-2" />
                </tr>
              </thead>
              <tbody>
                {packs.map((p) => (
                  <tr key={p.id} className="border-t border-genie-border">
                    <td className="py-2 pr-3">
                      {packLabel(p)}
                      {!p.active && <span className="ml-2 text-xs text-genie-text-secondary">(inactive)</span>}
                    </td>
                    <td className="py-2 pr-3">{packKwh(p)}</td>
                    <td className="py-2 pr-3">{p.gst_pct}%</td>
                    <td className="py-2 text-right">
                      {p.active ? (
                        <ConfirmButton link danger disabled={busy} question={`Hide ${packLabel(p)} from the calculator?`} confirmLabel="Hide" onConfirm={() => run(async () => { await api.savePack({ ...p, active: false }); await loadLists(); })}>
                          Hide
                        </ConfirmButton>
                      ) : (
                        <LinkButton disabled={busy} onClick={() => run(async () => { await api.savePack({ ...p, active: true }); await loadLists(); })}>
                          Show again
                        </LinkButton>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="flex flex-wrap items-end gap-3">
          <div className="flex flex-col gap-1">
            <span id="new-pack-chemistry" className="genie-label">Chemistry</span>
            <div role="radiogroup" aria-labelledby="new-pack-chemistry" className="grid grid-cols-2 gap-2">
              {CHEMISTRIES.map((c) => {
                const on = c === newPack.chemistry;
                return (
                  <button key={c} type="button" role="radio" aria-checked={on} className={`${on ? 'genie-choice-selected' : 'genie-choice'} min-w-0`} onClick={() => setNewPack({ ...newPack, chemistry: c })}>
                    {on && <span aria-hidden="true">✓</span>}
                    {c}
                  </button>
                );
              })}
            </div>
          </div>
          <Field label="Voltage (V)" className="basis-32 grow sm:grow-0">
            <input className={field} type="number" inputMode="decimal" min={0} step="0.1" value={newPack.voltage} onChange={(e) => setNewPack({ ...newPack, voltage: e.target.value })} placeholder="48" />
          </Field>
          <Field label="Capacity (Ah)" className="basis-32 grow sm:grow-0">
            <input className={field} type="number" inputMode="decimal" min={0} step="0.1" value={newPack.capacity} onChange={(e) => setNewPack({ ...newPack, capacity: e.target.value })} placeholder="30" />
          </Field>
          <Field label="GST %" className="basis-24 grow sm:grow-0">
            <input className={field} type="number" inputMode="decimal" min={0} max={100} step="0.01" value={newPack.gst} onChange={(e) => setNewPack({ ...newPack, gst: e.target.value })} />
          </Field>
          <button type="button" className="genie-btn-secondary" disabled={busy || !packValid} onClick={addPack}>
            Add pack
          </button>
        </div>
      </section>
    </div>
  );
}
