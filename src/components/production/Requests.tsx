import React, { useState } from 'react';
import type { PlanningData, WorkRequest } from '../../lib/materials/index.ts';
import { checkMaterials, materialRows } from '../../lib/materials/index.ts';
import { modelLabel } from '../../lib/production/index.ts';
import MaterialCheck from '../materials/MaterialCheck.tsx';
import { Field, KindNotice, field } from '../vehicleService/ui.tsx';
import type { ProductionApi } from './productionParts.tsx';
import { showDate } from './productionParts.tsx';

type Act = (fn: () => Promise<unknown>) => Promise<boolean>;

/** Work order requests still to release: from sales (an order that was short), or the planner's own waiting for material. */
export default function Requests({ api, planning, today, busy, act }: { api: ProductionApi; planning: PlanningData; today: string; busy: boolean; act: Act }) {
  const [openId, setOpenId] = useState<string | null>(null);
  const open = planning.requests
    .filter((r) => r.status === 'open')
    .sort((a, b) => (a.needed_on ?? '9999').localeCompare(b.needed_on ?? '9999') || a.created_at.localeCompare(b.created_at));
  if (!open.length) return null;
  return (
    <section className="genie-card">
      <h3 className="genie-card-title">Requests to release ({open.length})</h3>
      <ul className="flex flex-col divide-y divide-genie-border">
        {open.map((r) => (
          <Request key={r.id} request={r} api={api} planning={planning} today={today} busy={busy} act={act} open={openId === r.id} onToggle={() => setOpenId(openId === r.id ? null : r.id)} />
        ))}
      </ul>
    </section>
  );
}

function Request({ request: r, api, planning, today, busy, act, open, onToggle }: { request: WorkRequest; api: ProductionApi; planning: PlanningData; today: string; busy: boolean; act: Act; open: boolean; onToggle: () => void }) {
  const [promised, setPromised] = useState(r.needed_on && r.needed_on >= today ? r.needed_on : '');
  const [reason, setReason] = useState('');
  const [tried, setTried] = useState(false);
  const [refusing, setRefusing] = useState(false);
  const [why, setWhy] = useState('');
  const lines = planning.requestLines.filter((l) => l.request_id === r.id);
  const check = checkMaterials(lines, planning.recipe, materialRows(planning.materials, planning.stock));
  const short = check.short.length > 0;
  const askedBy = planning.progress.find((p) => p.request_id === r.id)?.asked_by;
  const problem = !promised ? 'Choose the promised delivery date.' : promised < today ? 'The promised date cannot be in the past.' : short && !reason.trim() ? 'Say why you release it although material is short.' : null;
  const what = lines
    .map((l) => {
      const m = planning.models.find((x) => x.id === l.pack_model_id);
      return `${l.quantity} × ${m ? modelLabel(m) : 'battery'}`;
    })
    .join(' · ');
  return (
    <li className="flex flex-col gap-3 py-3">
      <button type="button" className="flex w-full flex-col items-start gap-1 text-left" aria-expanded={open} onClick={onToggle}>
        <span className="flex w-full flex-wrap items-center justify-between gap-2">
          <span className="text-sm font-semibold">{r.customer_name ?? 'Stock'}</span>
          <span className={`genie-pill ${short ? 'border-genie-warning-border bg-genie-warning-bg text-genie-warning-fg' : 'border-genie-info-border bg-genie-info-bg text-genie-info-fg'}`}>{short ? 'Waiting for material' : 'Ready to release'}</span>
        </span>
        <span className="text-sm">{what}</span>
        <span className="text-xs text-genie-text-secondary">
          {r.number}
          {r.needed_on ? ` · needed by ${showDate(r.needed_on)}` : ''}
          {askedBy ? ` · ${askedBy}` : ''}
          {r.block_id ? ' (sales order)' : ''}
        </span>
      </button>
      {open && (
        <>
          {r.note && <p className="text-sm">{r.note}</p>}
          <MaterialCheck check={check} models={planning.models} />
          {short && <KindNotice title="Material is short." next="Buy it and enter it under Materials, Goods received. Or release now with a reason." />}
          <div className="flex flex-wrap gap-3">
            <Field label="Promised delivery date">
              <input className={field} type="date" min={today} value={promised} onChange={(e) => setPromised(e.target.value)} />
            </Field>
            {short && (
              <Field label="Why release it now?">
                <input className={field} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
              </Field>
            )}
          </div>
          {tried && problem && <KindNotice title="Not released yet." next={problem} />}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className={short ? 'genie-btn-secondary' : 'genie-btn-primary'}
              disabled={busy}
              onClick={() => {
                setTried(true);
                if (!problem) void act(() => api.releaseRequest(r.id, promised, short ? reason.trim() : ''));
              }}
            >
              {short ? 'Release anyway' : 'Release to assembly'}
            </button>
            {!refusing && (
              <button type="button" className="genie-btn-secondary" disabled={busy} onClick={() => setRefusing(true)}>
                Turn down
              </button>
            )}
          </div>
          {refusing && (
            <div className="flex flex-wrap items-end gap-2">
              <Field label={r.block_id ? 'Why? Sales sees this.' : 'Why?'}>
                <input className={field} maxLength={500} value={why} onChange={(e) => setWhy(e.target.value)} />
              </Field>
              <button type="button" className="genie-btn-secondary" disabled={busy || !why.trim()} onClick={() => act(() => api.cancelRequest(r.id, why.trim()))}>
                Turn it down
              </button>
              <button type="button" className="genie-btn-secondary" onClick={() => setRefusing(false)}>
                Back
              </button>
            </div>
          )}
        </>
      )}
    </li>
  );
}
