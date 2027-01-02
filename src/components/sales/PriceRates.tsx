import React, { useCallback, useEffect, useMemo, useState } from 'react';
import type { Chemistry, Pack, RateChange, Warranty, WarrantyDraft } from '../../lib/priceCalculator/index.ts';
import { CHEMISTRIES, cleanWarranty, defaultWarranty, gstOn, inr, inrRate, monthsText, packPrice, packWh, parseRate, rateMap, sortPacks, warrantyProblem, whText } from '../../lib/priceCalculator/index.ts';
import { ConfirmButton, ErrorBox, Field, KindNotice, LinkButton, errorText, field, formatDateTime } from '../vehicleService/ui.tsx';
import type { PriceCalculatorApi } from './PriceCalculator.tsx';

export interface PriceRatesApi extends PriceCalculatorApi {
  savePack(pack: Partial<Pack> & Pick<Pack, 'chemistry' | 'voltage_v' | 'capacity_ah' | 'active'>): Promise<Pack>;
  listGst(): Promise<{ chemistry: Chemistry; gst_pct: number; updated_at: string }[]>;
  setGst(chemistry: Chemistry, gstPct: number): Promise<unknown>;
  /** KAN-272: sell a pack with a warranty option, or hide it for that option only. */
  setPackOffered(warrantyId: string, packId: string, offered: boolean): Promise<void>;
  setWarrantyRate(warrantyId: string, chemistry: Chemistry, ratePerWh: number | null): Promise<unknown>;
  saveWarranty(w: { id?: string; name: string; months: number | null; terms: string | null; seq?: number; active?: boolean }): Promise<unknown>;
  setDefaultWarranty(id: string): Promise<void>;
  listRateHistory(): Promise<RateChange[]>;
}

const key = (warrantyId: string, c: Chemistry) => `${warrantyId}:${c}`;
const emptyDraft: WarrantyDraft = { name: '', months: '', terms: '' };

/**
 * KAN-139 / KAN-140: the admin keeps a separate list of packs (voltage, Ah) for each chemistry and the GST % per
 * chemistry. KAN-232: warranty options (name, months, terms printed on the price list) each with its own price
 * per Wh for LFP and NMC; the salesperson picks the warranty and the price follows. One option is the default:
 * the Price calculator and pipeline estimates use it. An option is retired, never deleted. KAN-272: a pack can be
 * hidden for chosen warranty options only, or for all.
 */
export default function PriceRates({ api, initial }: { api: PriceRatesApi; /** UI audit: open with this pack's warranties shown. */ initial?: { packId?: string } }) {
  const [packs, setPacks] = useState<Pack[]>([]);
  const [warranties, setWarranties] = useState<Warranty[]>([]);
  const [gst, setGst] = useState<{ chemistry: Chemistry; gst_pct: number; updated_at: string }[]>([]);
  const [history, setHistory] = useState<RateChange[]>([]);
  const [rateDrafts, setRateDrafts] = useState<Record<string, string>>({});
  const [gstDrafts, setGstDrafts] = useState<Partial<Record<Chemistry, string>>>({});
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState<WarrantyDraft>(emptyDraft);
  const [tried, setTried] = useState(false);
  const [showRetired, setShowRetired] = useState(false);
  const [newPack, setNewPack] = useState<Record<Chemistry, { voltage: string; capacity: string }>>({ LFP: { voltage: '', capacity: '' }, NMC: { voltage: '', capacity: '' } });
  const [openPack, setOpenPack] = useState<string | null>(initial?.packId ?? null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const [p, w, g, h] = await Promise.all([api.listPacks(), api.listWarranties(), api.listGst(), api.listRateHistory()]);
    setPacks(sortPacks(p));
    setWarranties(w);
    setGst(g.map((x) => ({ ...x, gst_pct: Number(x.gst_pct) })));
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

  const active = warranties.filter((w) => w.active);
  const retired = warranties.filter((w) => !w.active);
  const def = defaultWarranty(warranties);
  const defRates = useMemo(() => rateMap(def?.rates ?? []), [def]);
  const names = new Map(warranties.map((w) => [w.id, w.name]));
  const nowRate = (w: Warranty, c: Chemistry) => w.rates.find((r) => r.chemistry === c)?.rate_per_wh ?? null;
  const rateText = (w: Warranty, c: Chemistry) => rateDrafts[key(w.id, c)] ?? (nowRate(w, c) === null ? '' : String(nowRate(w, c)));

  const rateChanges = Object.entries(rateDrafts).filter(([k, text]) => {
    const [id, c] = k.split(':') as [string, Chemistry];
    const w = warranties.find((x) => x.id === id);
    if (!w) return false;
    const now = nowRate(w, c);
    return text.trim() === '' ? now !== null : parseRate(text) !== now;
  });
  const badRates = rateChanges.filter(([, text]) => text.trim() !== '' && parseRate(text) === null);

  const saveRates = () =>
    run(async () => {
      for (const [k, text] of rateChanges) {
        const [id, c] = k.split(':') as [string, Chemistry];
        await api.setWarrantyRate(id, c, text.trim() === '' ? null : (parseRate(text) as number));
      }
      await load();
      setRateDrafts({});
      setSaved('Prices saved. The sales team sees them from their next load.');
    });

  const gstOf = (c: Chemistry) => gst.find((g) => g.chemistry === c)?.gst_pct ?? null;
  const gstText = (c: Chemistry) => gstDrafts[c] ?? String(gstOf(c) ?? 18);
  const gstParsed = (c: Chemistry) => {
    const t = gstText(c).trim();
    const n = Number(t);
    return t !== '' && n >= 0 && n <= 100 ? n : null;
  };
  const gstChanges = CHEMISTRIES.filter((c) => gstDrafts[c] !== undefined && gstParsed(c) !== null && gstParsed(c) !== gstOf(c));
  const gstBad = CHEMISTRIES.some((c) => gstDrafts[c] !== undefined && gstParsed(c) === null);
  const saveGst = () =>
    run(async () => {
      for (const c of gstChanges) await api.setGst(c, gstParsed(c) as number);
      await load();
      setGstDrafts({});
      setSaved('GST saved.');
    });

  const problem = editing !== null ? warrantyProblem(draft, warranties, editing === 'new' ? undefined : editing) : null;
  const saveWarranty = () => {
    setTried(true);
    if (problem || editing === null) return;
    const base = warranties.find((w) => w.id === editing);
    return run(async () => {
      await api.saveWarranty({ ...(base ? { id: base.id } : { seq: (Math.max(0, ...warranties.map((w) => w.seq)) || 0) + 10 }), ...cleanWarranty(draft) });
      await load();
      setEditing(null);
      setTried(false);
      setSaved(base ? 'Warranty option saved.' : 'Warranty option added: set its prices below.');
    }, `"${draft.name.trim()}"`);
  };
  const startEdit = (w: Warranty | null) => {
    setTried(false);
    setEditing(w ? w.id : 'new');
    setDraft(w ? { name: w.name, months: w.months ? String(w.months) : '', terms: w.terms ?? '' } : emptyDraft);
  };
  const move = (w: Warranty, dir: -1 | 1) => {
    const i = active.findIndex((x) => x.id === w.id);
    const other = active[i + dir];
    if (!other) return;
    return run(async () => {
      const a = w.seq === other.seq ? w.seq + dir : other.seq;
      await api.saveWarranty({ id: w.id, name: w.name, months: w.months, terms: w.terms, seq: a });
      await api.saveWarranty({ id: other.id, name: other.name, months: other.months, terms: other.terms, seq: w.seq });
      await load();
    });
  };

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
  const setActive = (p: Pack, on: boolean) =>
    run(async () => {
      await api.savePack({ ...p, active: on });
      await load();
    });

  const setOffered = (w: Warranty, p: Pack, on: boolean) =>
    run(async () => {
      await api.setPackOffered(w.id, p.id, on);
      await load();
    });
  const isHiddenFor = (p: Pack, w: Warranty) => (w.hidden_pack_ids ?? []).includes(p.id);

  const warrantyForm = (
    <div className="flex flex-col gap-3 rounded-genie-md border border-genie-border p-3">
      <div className="flex flex-wrap items-end gap-3">
        <Field label="Warranty name" className="basis-56 grow">
          <input className={field} maxLength={60} autoComplete="off" placeholder="3 years" value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
        </Field>
        <Field label="Months (optional)" className="basis-32">
          <input className={field} inputMode="numeric" autoComplete="off" placeholder="36" value={draft.months} onChange={(e) => setDraft({ ...draft, months: e.target.value })} />
        </Field>
      </div>
      <Field label="Terms printed on the price list (optional)" className="w-full">
        <textarea className={`${field} min-h-24`} maxLength={600} value={draft.terms} onChange={(e) => setDraft({ ...draft, terms: e.target.value })} />
      </Field>
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className="genie-btn-secondary" disabled={busy} onClick={saveWarranty}>
          {editing === 'new' ? 'Add warranty option' : 'Save warranty option'}
        </button>
        <LinkButton onClick={() => setEditing(null)}>Cancel</LinkButton>
      </div>
      {tried && problem && <KindNotice title="Not saved yet" next={problem} />}
    </div>
  );

  const warrantyRow = (w: Warranty, i: number) => (
    <li key={w.id} className="flex flex-col gap-3 py-3">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
        <div className="min-w-0">
          <span className="flex flex-wrap items-center gap-2 font-medium text-genie-text">
            {w.name}
            {w.is_default && <span className="genie-pill border-genie-info-border bg-genie-info-bg text-genie-info-fg">Default</span>}
            {!w.active && <span className="genie-pill border-genie-border bg-genie-muted text-genie-text-secondary">Retired</span>}
          </span>
          <span className="block text-xs text-genie-text-secondary">
            {monthsText(w.months) ?? 'No length set'}
            {w.terms ? ` · ${w.terms.length > 90 ? `${w.terms.slice(0, 90)}…` : w.terms}` : ' · no terms'}
          </span>
        </div>
        <div className="flex flex-wrap gap-x-3">
          {w.active && i > 0 && (
            <LinkButton disabled={busy} onClick={() => move(w, -1)}>
              Up
            </LinkButton>
          )}
          {w.active && i < active.length - 1 && (
            <LinkButton disabled={busy} onClick={() => move(w, 1)}>
              Down
            </LinkButton>
          )}
          <LinkButton disabled={busy} onClick={() => startEdit(w)}>
            Change
          </LinkButton>
          {w.active && !w.is_default && (
            <LinkButton disabled={busy} onClick={() => run(async () => { await api.setDefaultWarranty(w.id); await load(); setSaved(`${w.name} is now the default.`); })}>
              Make default
            </LinkButton>
          )}
          {w.active && !w.is_default && (
            <ConfirmButton link danger disabled={busy} question={`Retire ${w.name}? It is no longer offered; price lists and orders already made keep it.`} confirmLabel="Retire" onConfirm={() => run(async () => { await api.saveWarranty({ id: w.id, name: w.name, months: w.months, terms: w.terms, active: false }); await load(); })}>
              Retire
            </ConfirmButton>
          )}
          {!w.active && (
            <LinkButton disabled={busy} onClick={() => run(async () => { await api.saveWarranty({ id: w.id, name: w.name, months: w.months, terms: w.terms, active: true }); await load(); })}>
              Use again
            </LinkButton>
          )}
        </div>
      </div>
      {editing === w.id && warrantyForm}
      {w.active && (
        <div className="flex flex-wrap items-end gap-3">
          {CHEMISTRIES.map((c) => {
            const t = rateText(w, c);
            const bad = t.trim() !== '' && parseRate(t) === null;
            const changed = rateChanges.some(([k]) => k === key(w.id, c));
            return (
              <Field key={c} label={`${c} price per Wh ₹`} className="basis-40 grow sm:grow-0">
                <input
                  className={`${field} ${bad ? 'border-genie-danger-fg' : changed ? 'border-genie-primary' : ''}`}
                  inputMode="decimal"
                  autoComplete="off"
                  placeholder="Not set"
                  value={t}
                  onChange={(e) => setRateDrafts({ ...rateDrafts, [key(w.id, c)]: e.target.value })}
                />
              </Field>
            );
          })}
        </div>
      )}
    </li>
  );

  return (
    <div className="flex flex-col gap-6">
      <ErrorBox message={error} />

      <section className="genie-card">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h3 className="genie-card-title">Warranty options and price per Wh</h3>
            <p className="text-xs text-genie-text-secondary">
              Before GST, the same for every dealer. Pack price = V × Ah × price per Wh of the warranty chosen. The sales team picks the warranty on the price list; they cannot change prices. The default is used by the Price calculator.
            </p>
          </div>
          {editing !== 'new' && (
            <button type="button" className="genie-btn-secondary" disabled={busy} onClick={() => startEdit(null)}>
              New warranty option
            </button>
          )}
        </div>
        {editing === 'new' && warrantyForm}
        {active.length === 0 ? <p className="text-sm text-genie-text-secondary">No warranty option in use.</p> : <ul className="flex flex-col divide-y divide-genie-border">{active.map(warrantyRow)}</ul>}
        {badRates.length > 0 && <KindNotice title="Check the price" next="Next: type a number such as 11.9 or 11.95 (up to 4 decimals), or leave it empty for no price." />}
        {saved && <p className="text-sm text-genie-success-fg">{saved}</p>}
        <div className="flex flex-wrap gap-3">
          <button type="button" className="genie-btn-primary" disabled={busy || rateChanges.length === 0 || badRates.length > 0} onClick={saveRates}>
            Save prices
          </button>
          {Object.keys(rateDrafts).length > 0 && (
            <button type="button" className="genie-btn-secondary" disabled={busy} onClick={() => setRateDrafts({})}>
              Undo changes
            </button>
          )}
        </div>
        {retired.length > 0 && (
          <div>
            <LinkButton onClick={() => setShowRetired(!showRetired)}>{showRetired ? 'Hide retired options' : `Retired options (${retired.length})`}</LinkButton>
            {showRetired && <ul className="flex flex-col divide-y divide-genie-border">{retired.map(warrantyRow)}</ul>}
          </div>
        )}
      </section>

      <section className="genie-card">
        <div>
          <h3 className="genie-card-title">GST %</h3>
          <p className="text-xs text-genie-text-secondary">For each chemistry, whatever the warranty. A chemistry without GST has no price on the price list.</p>
        </div>
        <div className="flex flex-wrap items-end gap-3">
          {CHEMISTRIES.map((c) => (
            <Field key={c} label={`${c} GST %`} className="basis-28 grow sm:grow-0">
              <input className={field} type="number" inputMode="decimal" min={0} max={100} step="0.01" value={gstText(c)} onChange={(e) => setGstDrafts({ ...gstDrafts, [c]: e.target.value })} />
            </Field>
          ))}
          <button type="button" className="genie-btn-secondary" disabled={busy || gstChanges.length === 0 || gstBad} onClick={saveGst}>
            Save GST
          </button>
        </div>
        {gstBad && <KindNotice title="Check the GST" next="Next: GST from 0 to 100." />}
      </section>

      {CHEMISTRIES.map((c) => {
        const list = packs.filter((p) => p.chemistry === c);
        const r = defRates.get(c);
        const np = newPack[c];
        const valid = Number(np.voltage) > 0 && Number(np.capacity) > 0;
        return (
          <section key={c} className="genie-card">
            <div>
              <h3 className="genie-card-title">{c} packs</h3>
              <p className="text-xs text-genie-text-secondary">
                The {c} voltages and capacities the sales team can pick. Use Warranties to choose which warranty options a pack is sold with; Hide for all removes it from every one. Prices shown{def ? ` with ${def.name}` : ''}.
              </p>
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
                      const hiddenFor = p.active ? active.filter((w) => isHiddenFor(p, w)) : [];
                      const open = openPack === p.id && p.active;
                      return (
                        <React.Fragment key={p.id}>
                        <tr className={`border-t border-genie-border ${p.active ? '' : 'text-genie-text-secondary'}`}>
                          <td className="py-2 pr-3">{Number(p.voltage_v)} V</td>
                          <td className="py-2 pr-3">
                            {Number(p.capacity_ah)} Ah{!p.active && <span className="ml-2 text-xs">(hidden)</span>}
                            {hiddenFor.length > 0 && (
                              <span className="block text-xs text-genie-warning-fg">{hiddenFor.length === active.length ? 'Hidden for every warranty' : `Hidden for ${hiddenFor.map((w) => w.name).join(', ')}`}</span>
                            )}
                          </td>
                          <td className="hidden py-2 pr-3 sm:table-cell">{whText(packWh(p))}</td>
                          <td className="py-2 pr-3 text-right">{price === null ? '—' : inr(price)}</td>
                          <td className="hidden py-2 pr-3 text-right sm:table-cell">{price === null || !r ? '—' : inr(price + gstOn(price, r.gst_pct))}</td>
                          <td className="py-2 text-right">
                            {p.active && active.length > 0 && (
                              <LinkButton disabled={busy} onClick={() => setOpenPack(open ? null : p.id)}>
                                {open ? 'Close' : 'Warranties'}
                              </LinkButton>
                            )}
                            {p.active ? (
                              <ConfirmButton link danger disabled={busy} question={`Hide ${c} ${Number(p.voltage_v)} V ${Number(p.capacity_ah)} Ah for every warranty option?`} confirmLabel="Hide" onConfirm={() => setActive(p, false)}>
                                Hide for all
                              </ConfirmButton>
                            ) : (
                              <LinkButton disabled={busy} onClick={() => setActive(p, true)}>
                                Show again
                              </LinkButton>
                            )}
                          </td>
                        </tr>
                        {open && (
                          <tr>
                            <td colSpan={6} className="pb-3">
                              <fieldset className="rounded-genie-md border border-genie-border p-3" disabled={busy}>
                                <legend className="px-1 text-xs text-genie-text-secondary">
                                  {c} {Number(p.voltage_v)} V {Number(p.capacity_ah)} Ah is sold with
                                </legend>
                                <div className="grid gap-x-4 sm:grid-cols-2 lg:grid-cols-3">
                                  {active.map((w) => (
                                    <label key={w.id} className="flex min-h-12 cursor-pointer items-center gap-3">
                                      <input type="checkbox" className="h-5 w-5 shrink-0 accent-genie-primary" checked={!isHiddenFor(p, w)} onChange={(e) => setOffered(w, p, e.target.checked)} />
                                      <span className="min-w-0 break-words">{w.name}</span>
                                    </label>
                                  ))}
                                </div>
                              </fieldset>
                            </td>
                          </tr>
                        )}
                        </React.Fragment>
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
                  <th className="py-2 pr-3 font-medium">What</th>
                  <th className="py-2 pr-3 text-right font-medium">Old</th>
                  <th className="py-2 pr-3 text-right font-medium">New</th>
                </tr>
              </thead>
              <tbody>
                {history.map((h) => {
                  // warranty_id null = a GST change (rate changes before KAN-232 were given the default warranty)
                  const isGst = !h.warranty_id;
                  return (
                    <tr key={h.id} className="border-t border-genie-border">
                      <td className="py-2 pr-3">{formatDateTime(h.changed_at)}</td>
                      <td className="py-2 pr-3">
                        {h.chemistry} {isGst ? 'GST' : `per Wh${h.warranty_id ? ` · ${names.get(h.warranty_id) ?? 'warranty'}` : ''}`}
                      </td>
                      <td className="py-2 pr-3 text-right">{isGst ? (h.old_gst_pct === null ? '—' : `${h.old_gst_pct}%`) : h.old_rate === null ? '—' : inrRate(h.old_rate)}</td>
                      <td className="py-2 pr-3 text-right">{isGst ? (h.new_gst_pct === null ? 'removed' : `${h.new_gst_pct}%`) : h.new_rate === null ? 'removed' : inrRate(h.new_rate)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
