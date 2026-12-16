import React, { useState } from 'react';
import type { Chemistry, Pack, Rate } from '../../lib/priceCalculator/index.ts';
import { CHEMISTRIES, inr, packLabel } from '../../lib/priceCalculator/index.ts';
import { kwhText } from '../../lib/energy/index.ts';
import type { Lead } from '../../lib/salesLeads/index.ts';
import type { Chances, LeadNeed, LeadType, NeedInput, NeedRow, Stage, StageChance, StatusInput, StatusRow } from '../../lib/salesLeads/needs.ts';
import {
  EMPTY_NEED,
  LEAD_TYPES,
  STAGES,
  cleanNeed,
  cleanStatus,
  leadTotals,
  monthOf,
  needFigures,
  needProblem,
  stageLabel,
  statusProblem,
  suggestPacks,
  weighted,
} from '../../lib/salesLeads/needs.ts';
import { ConfirmButton, Field, KindNotice, LinkButton, errorText, field, formatDateTime } from '../vehicleService/ui.tsx';
import VoiceInput from '../VoiceInput.tsx';

/** KAN-144: what the lead screens need besides the KAN-141 lead calls. */
export interface LeadNeedsApi {
  setLeadStatus(id: string, status: StatusRow): Promise<Lead>;
  addNeed(leadId: string, need: NeedRow): Promise<LeadNeed>;
  updateNeed(id: string, change: { pack_id: string | null }): Promise<LeadNeed>;
  removeNeed(id: string): Promise<void>;
  addLeadPack(leadId: string, packId: string): Promise<void>;
  listStageChances(): Promise<StageChance[]>;
  setStageChance(stage: Stage, chancePct: number): Promise<void>;
}

const num = (n: number) => Number(n).toLocaleString('en-IN', { maximumFractionDigits: 1 });
const needSpec = (n: Pick<LeadNeed, 'voltage_v' | 'capacity_ah'>) => `${num(n.voltage_v)} V ${num(n.capacity_ah)} Ah`;

/** Stage as a small pill: grey for lead, navy text for open stages, green for customer, red text for lost. */
export function StagePill({ stage }: { stage: Stage }) {
  const look =
    stage === 'customer'
      ? 'border-genie-success-border bg-genie-success-bg text-genie-success-fg'
      : stage === 'lost'
        ? 'border-genie-border bg-genie-muted text-genie-danger-fg'
        : stage === 'lead'
          ? 'border-genie-border bg-genie-muted text-genie-text-secondary'
          : 'border-genie-info-border bg-genie-info-bg text-genie-info-fg';
  return <span className={`genie-pill ${look}`}>{stageLabel(stage)}</span>;
}

function useRun(onError: (m: string | null) => void) {
  const [busy, setBusy] = useState(false);
  const run = async (f: () => Promise<void>) => {
    setBusy(true);
    onError(null);
    try {
      await f();
    } catch (e) {
      onError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  return { busy, run };
}

const toStatus = (l: Lead): StatusInput => ({
  lead_type: l.lead_type ?? 'end_customer',
  stage: l.stage ?? 'lead',
  lost_reason: l.lost_reason ?? '',
  month: monthOf(l.expected_close),
});

/** Type (end customer or dealer), stage with its chance of closing, lost reason and the expected close month. */
export function LeadStatusCard({ api, lead, chances, onChanged, onError }: { api: LeadNeedsApi; lead: Lead; chances: Chances; onChanged: (lead: Lead) => void; onError: (m: string | null) => void }) {
  const [draft, setDraft] = useState<StatusInput>(toStatus(lead));
  const { busy, run } = useRun(onError);
  const problem = statusProblem(draft);
  const changed = JSON.stringify(draft) !== JSON.stringify(toStatus(lead));
  const save = () => run(async () => onChanged({ ...(await api.setLeadStatus(lead.id, cleanStatus(draft))), needs: lead.needs, pack_ids: lead.pack_ids }));

  return (
    <section className="genie-card">
      <div>
        <h3 className="genie-card-title">Stage</h3>
        <p className="text-xs text-genie-text-secondary">
          {stageLabel(lead.stage ?? 'lead')} since {formatDateTime(lead.stage_changed_at ?? lead.created_at)} · chance of closing {chances[lead.stage ?? 'lead']} %
        </p>
      </div>
      <div role="radiogroup" aria-label="Type of lead" className="grid max-w-md grid-cols-2 gap-2">
        {LEAD_TYPES.map((t) => {
          const on = draft.lead_type === t.id;
          return (
            <button key={t.id} type="button" role="radio" aria-checked={on} className={`${on ? 'genie-choice-selected' : 'genie-choice'} w-full min-w-0`} onClick={() => setDraft({ ...draft, lead_type: t.id as LeadType })}>
              {on && <span aria-hidden="true">✓</span>}
              {t.label}
            </button>
          );
        })}
      </div>
      <div role="radiogroup" aria-label="Stage" className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
        {STAGES.map((s) => {
          const on = draft.stage === s.id;
          return (
            <button key={s.id} type="button" role="radio" aria-checked={on} title={`${s.hint} · chance of closing ${chances[s.id]} %`} className={`${on ? 'genie-choice-selected' : 'genie-choice'} w-full min-w-0`} onClick={() => setDraft({ ...draft, stage: s.id })}>
              {on && <span aria-hidden="true">✓</span>}
              {s.label}
            </button>
          );
        })}
      </div>
      <div className="flex flex-wrap items-end gap-3">
        {draft.stage === 'lost' && (
          <Field label="Why lost" className="basis-72 grow">
            <VoiceInput voiceLabel="Lost reason" english value={draft.lost_reason} maxLength={300} autoComplete="off" placeholder="Price, competitor, no budget…" onValueChange={(v) => setDraft({ ...draft, lost_reason: v })} />
          </Field>
        )}
        <Field label="Order expected in (optional)" className="basis-48">
          <input className={field} type="month" value={draft.month} onChange={(e) => setDraft({ ...draft, month: e.target.value })} />
        </Field>
        <button type="button" className="genie-btn-secondary" disabled={busy || !changed || !!problem} onClick={save}>
          Save stage
        </button>
      </div>
      {changed && problem && <KindNotice title="Not saved yet" next={problem} />}
    </section>
  );
}

/**
 * What the customer asks for, as they say it (48 V 31.5 Ah × 20), turned into kWh; matched to one of our
 * packs, kWh and the expected revenue (before GST) come from our pack and its price per Wh.
 */
export function NeedsCard({
  api,
  lead,
  packs,
  rates,
  chances,
  onChanged,
  onError,
}: {
  api: LeadNeedsApi;
  lead: Lead;
  packs: Pack[];
  rates: Rate[];
  chances: Chances;
  onChanged: (lead: Lead) => void;
  onError: (m: string | null) => void;
}) {
  const [draft, setDraft] = useState<NeedInput>(EMPTY_NEED);
  const [tried, setTried] = useState(false);
  const { busy, run } = useRun(onError);
  const needs = lead.needs ?? [];
  const dealer = (lead.lead_type ?? 'end_customer') === 'dealer';
  const stage = lead.stage ?? 'lead';
  const totals = leadTotals(needs, packs, rates);
  const problem = needProblem(draft);
  const typed = problem ? null : cleanNeed(draft);

  const add = () => {
    setTried(true);
    if (problem) return;
    return run(async () => {
      const need = await api.addNeed(lead.id, cleanNeed(draft));
      onChanged({ ...lead, needs: [...needs, need] });
      setDraft({ ...EMPTY_NEED, chemistry: draft.chemistry });
      setTried(false);
    });
  };
  const match = (need: LeadNeed, pack: Pack | null) =>
    run(async () => {
      const saved = await api.updateNeed(need.id, { pack_id: pack?.id ?? null });
      let packIds = lead.pack_ids;
      if (pack && !packIds.includes(pack.id)) {
        await api.addLeadPack(lead.id, pack.id); // the matched pack goes on the lead's price list too
        packIds = [...packIds, pack.id];
      }
      onChanged({ ...lead, pack_ids: packIds, needs: needs.map((n) => (n.id === need.id ? saved : n)) });
    });
  const remove = (need: LeadNeed) =>
    run(async () => {
      await api.removeNeed(need.id);
      onChanged({ ...lead, needs: needs.filter((n) => n.id !== need.id) });
    });

  return (
    <section className="genie-card">
      <div>
        <h3 className="genie-card-title">What {lead.name} needs</h3>
        <p className="text-xs text-genie-text-secondary">
          Type what the customer asks for, in volts, Ah and how many{dealer ? ' per month' : ''}. kWh = V × Ah ÷ 1000 × quantity. Choose one of our packs for each line to use our pack's kWh and price.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="genie-kpi">
          <p className="text-sm font-medium text-genie-text-secondary">{dealer ? 'kWh per month' : 'kWh'}</p>
          <p className="break-words text-[28px] font-semibold text-genie-text">{kwhText(totals.kwh)}</p>
          <p className="min-h-[17px] text-xs text-genie-text-secondary">
            {stage === 'lost' ? 'lost' : `${kwhText(weighted(totals.kwh, stage, chances))} at ${chances[stage]} % chance`}
          </p>
        </div>
        <div className="genie-kpi">
          <p className="text-sm font-medium text-genie-text-secondary">Expected revenue (before GST)</p>
          <p className="break-words text-[28px] font-semibold text-genie-text">{inr(totals.revenue)}</p>
          <p className="min-h-[17px] text-xs text-genie-text-secondary">{totals.unpriced ? `${totals.unpriced} ${totals.unpriced === 1 ? 'line' : 'lines'} without a price: choose the chemistry or a pack` : dealer ? 'per month' : ''}</p>
        </div>
      </div>

      {needs.length === 0 ? (
        <p className="text-sm text-genie-text-secondary">Nothing recorded yet. Add what the customer asked for below.</p>
      ) : (
        <ul className="flex flex-col divide-y divide-genie-border">
          {needs.map((n) => {
            const f = needFigures(n, packs, rates);
            const offers = f.pack ? [] : suggestPacks(n, packs);
            return (
              <li key={n.id} className="flex flex-col gap-2 py-3">
                <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                  <span className="font-medium text-genie-text">
                    {needSpec(n)} × {n.quantity}
                    {dealer ? ' a month' : ''}
                    <span className="font-normal text-genie-text-secondary">
                      {n.chemistry ? ` · ${n.chemistry}` : ''}
                      {n.use_for ? ` · ${n.use_for}` : ''}
                    </span>
                  </span>
                  <span className="text-sm text-genie-text">
                    <span className="font-semibold">{kwhText(f.kwh)}</span>
                    {f.revenue !== null ? ` · ${inr(f.revenue)}` : ''}
                  </span>
                </div>
                {f.pack ? (
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-genie-text-secondary">
                    <span>
                      Our pack: <span className="font-medium text-genie-text">{packLabel(f.pack)}</span> ({kwhText(f.kwhEach)} each)
                    </span>
                    <LinkButton disabled={busy} onClick={() => match(n, null)}>
                      Change pack
                    </LinkButton>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center gap-2">
                    {offers.length === 0 ? (
                      <span className="text-sm text-genie-text-secondary">No pack of ours near {needSpec(n)}{n.chemistry ? ` ${n.chemistry}` : ''}; the customer's spec counts.</span>
                    ) : (
                      <>
                        <span className="text-sm text-genie-text-secondary">Our nearest:</span>
                        {offers.map((p) => (
                          <button key={p.id} type="button" className="genie-btn-secondary" disabled={busy} onClick={() => match(n, p)}>
                            Use {packLabel(p)}
                          </button>
                        ))}
                      </>
                    )}
                  </div>
                )}
                <div>
                  <ConfirmButton link danger question={`Remove ${needSpec(n)} × ${n.quantity}?`} confirmLabel="Remove" disabled={busy} onConfirm={() => remove(n)}>
                    Remove
                  </ConfirmButton>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <div className="flex flex-col gap-3 rounded-genie-md border border-genie-border p-3">
        <p className="text-sm font-medium text-genie-text">Add what the customer asks for</p>
        <div className="flex flex-wrap items-end gap-3">
          <Field label="Volts (V)" className="basis-28 grow">
            <input className={field} inputMode="decimal" autoComplete="off" placeholder="48" value={draft.voltage} onChange={(e) => setDraft({ ...draft, voltage: e.target.value })} />
          </Field>
          <Field label="Ah" className="basis-28 grow">
            <input className={field} inputMode="decimal" autoComplete="off" placeholder="31.5" value={draft.ah} onChange={(e) => setDraft({ ...draft, ah: e.target.value })} />
          </Field>
          <Field label={dealer ? 'How many a month' : 'How many'} className="basis-28 grow">
            <input className={field} inputMode="numeric" autoComplete="off" placeholder="20" value={draft.quantity} onChange={(e) => setDraft({ ...draft, quantity: e.target.value })} />
          </Field>
          <Field label="Chemistry" className="basis-32 grow">
            <select className={field} value={draft.chemistry} onChange={(e) => setDraft({ ...draft, chemistry: e.target.value as '' | Chemistry })}>
              <option value="">Not said</option>
              {CHEMISTRIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Used for (optional)" className="basis-44 grow">
            <VoiceInput voiceLabel="Used for" english maxLength={80} autoComplete="off" placeholder="E-rickshaw, scooter, inverter…" value={draft.use} onValueChange={(v) => setDraft({ ...draft, use: v })} />
          </Field>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" className="genie-btn-secondary" disabled={busy} onClick={add}>
            Add need
          </button>
          {typed && (
            <span className="text-sm text-genie-text-secondary">
              {needSpec(typed)} × {typed.quantity} = <span className="font-semibold text-genie-text">{kwhText(needFigures({ ...typed, id: '', lead_id: '', pack_id: null, created_at: '' }, packs, rates).kwh)}</span>
            </span>
          )}
        </div>
        {tried && problem && <KindNotice title="Not added yet" next={problem} />}
      </div>
    </section>
  );
}

/** Admin: chance of closing per stage (weights the kWh of open leads). */
export function StageChancesCard({ api, chances, onSaved, onError }: { api: LeadNeedsApi; chances: Chances; onSaved: (c: Chances) => void; onError: (m: string | null) => void }) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<Record<Stage, string>>(() => Object.fromEntries(STAGES.map((s) => [s.id, String(chances[s.id])])) as Record<Stage, string>);
  const { busy, run } = useRun(onError);
  const parsed = STAGES.map((s) => ({ stage: s.id, text: draft[s.id].trim(), value: Number(draft[s.id]) }));
  const bad = parsed.find((p) => !/^\d{1,3}(\.\d{1,2})?$/.test(p.text) || p.value > 100);
  const changed = parsed.filter((p) => !bad && p.value !== chances[p.stage]);
  const save = () =>
    run(async () => {
      for (const p of changed) await api.setStageChance(p.stage, p.value);
      onSaved({ ...chances, ...Object.fromEntries(changed.map((p) => [p.stage, p.value])) });
    });

  return (
    <section className="genie-card">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="genie-card-title">Chance of closing per stage</h3>
          <p className="text-xs text-genie-text-secondary">{STAGES.map((s) => `${s.label} ${chances[s.id]} %`).join(' · ')}</p>
        </div>
        <LinkButton onClick={() => setOpen(!open)}>{open ? 'Close' : 'Change'}</LinkButton>
      </div>
      {open && (
        <>
          <div className="flex flex-wrap items-end gap-3">
            {STAGES.map((s) => (
              <Field key={s.id} label={`${s.label} %`} className="basis-28 grow">
                <input className={field} inputMode="decimal" autoComplete="off" value={draft[s.id]} onChange={(e) => setDraft({ ...draft, [s.id]: e.target.value })} />
              </Field>
            ))}
          </div>
          <div>
            <button type="button" className="genie-btn-secondary" disabled={busy || !!bad || changed.length === 0} onClick={save}>
              Save chances
            </button>
          </div>
          {bad && <KindNotice title="Not saved yet" next={`${stageLabel(bad.stage)}: type a chance from 0 to 100.`} />}
        </>
      )}
    </section>
  );
}
