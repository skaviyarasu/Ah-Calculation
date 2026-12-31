import React, { useState } from 'react';
import type { Pack, StageLog, WorkOrderInput, WorkOrderView } from '../../lib/production/index.ts';
import { PACK_STATUS_LABEL, emptyWorkOrder, formatKwh, formatMinutes, inputTotals, modelLabel, workOrderLines, workOrderProblem } from '../../lib/production/index.ts';
import { workingMinutes, zonedDate } from '../../lib/vehicleService/calendar.ts';
import type { ShopCalendar } from '../../lib/vehicleService/types.ts';
import { ConfirmButton, ErrorBox, Field, KindNotice, LinkButton, errorText, field, fromLocalInput, toLocalInput } from '../vehicleService/ui.tsx';
import type { PlanningData, WorkRequest } from '../../lib/materials/index.ts';
import { checkMaterials, materialRows } from '../../lib/materials/index.ts';
import MaterialCheck from '../materials/MaterialCheck.tsx';
import Requests from './Requests.tsx';
import type { LineData, ProductionApi } from './productionParts.tsx';
import { OutlookPill, orderLabel, printPackLabels, showDate, showInstant } from './productionParts.tsx';

type Act = (fn: () => Promise<unknown>) => Promise<boolean>;

/**
 * KAN-231: work orders with the date promised to the customer. Open ones first, the earliest promise first, each with
 * its forecast finish from the stage times and the queue in front of its packs. The production admin opens, changes
 * (the original promise stays for on-time) and cancels work orders, prints the pack labels and corrects stage times.
 */
export default function WorkOrders({
  api,
  data,
  planning = null,
  planningError = null,
  views,
  isAdmin,
  canManage = isAdmin,
  busy,
  act,
  now,
  calendar,
}: {
  api: ProductionApi;
  data: LineData;
  /** requests, materials and recipes (planner or admin); null while loading or when it failed */
  planning?: PlanningData | null;
  planningError?: string | null;
  views: WorkOrderView[];
  /** production admin: corrects stage times */
  isAdmin: boolean;
  /** KAN-255: production planner or admin: new, change and cancel work orders */
  canManage?: boolean;
  busy: boolean;
  act: Act;
  now: number;
  calendar: ShopCalendar | null;
}) {
  const [show, setShow] = useState<'open' | 'finished'>('open');
  const [adding, setAdding] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const list = views.filter((v) => (show === 'open' ? v.order.status === 'open' : v.order.status !== 'open'));
  const open = views.filter((v) => v.order.status === 'open');
  const late = open.filter((v) => v.outlook === 'late').length;
  const today = zonedDate(now, calendar?.time_zone ?? 'Asia/Kolkata');

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-genie-text-secondary">
        {open.length} open · {formatKwh(open.reduce((s, v) => s + v.kwh, 0))}
        {late ? <span className="font-semibold text-genie-danger-fg"> · {late} will be late</span> : null}
      </p>
      {canManage && <ErrorBox message={planningError} />}
      {canManage && planning && <Requests api={api} planning={planning} today={today} busy={busy} act={act} />}
      {canManage && !adding && (
        <button type="button" className="genie-btn-primary self-start" onClick={() => setAdding(true)}>
          New work order
        </button>
      )}
      {adding && (
        <NewWorkOrder
          data={data}
          planning={planning}
          today={today}
          busy={busy}
          onWait={async (input) => {
            if (await act(() => api.keepWorkOrderWaiting({ ...input, lines: workOrderLines(input) }))) setAdding(false);
          }}
          onCancel={() => setAdding(false)}
          onSave={async (input, reason) => {
            let id = '';
            const ok = await act(async () => {
              id = await api.createWorkOrder({ ...input, lines: workOrderLines(input) }, reason);
            });
            if (ok) {
              setAdding(false);
              setShow('open');
              setOpenId(id);
            }
          }}
        />
      )}
      <div className="grid grid-cols-2 gap-2 md:max-w-md" role="radiogroup" aria-label="Work orders shown">
        {(['open', 'finished'] as const).map((s) => (
          <button key={s} type="button" role="radio" aria-checked={show === s} className={`${show === s ? 'genie-choice-selected' : 'genie-choice'} w-full`} onClick={() => setShow(s)}>
            {s === 'open' ? 'Open' : 'Done and cancelled'}
          </button>
        ))}
      </div>
      {list.length === 0 && <p className="text-sm text-genie-text-secondary">{show === 'open' ? 'No open work order.' : 'Nothing finished in the last 120 days.'}</p>}
      {list.map((v) => (
        <WorkOrderCard
          key={v.order.id}
          view={v}
          request={planning?.requests.find((r) => r.work_order_id === v.order.id)}
          orderCancelled={planning?.progress.some((p) => p.order_cancelled && p.work_order === v.order.number) ?? false}
          data={data}
          api={api}
          isAdmin={isAdmin}
          canManage={canManage}
          busy={busy}
          act={act}
          calendar={calendar}
          today={today}
          open={openId === v.order.id}
          onToggle={() => setOpenId(openId === v.order.id ? null : v.order.id)}
        />
      ))}
    </div>
  );
}

function NewWorkOrder({ data, planning, today, busy, onSave, onWait, onCancel }: { data: LineData; planning: PlanningData | null; today: string; busy: boolean; onSave: (input: WorkOrderInput, shortReason: string) => void; onWait: (input: WorkOrderInput) => void; onCancel: () => void }) {
  const [input, setInput] = useState<WorkOrderInput>(emptyWorkOrder);
  const [tried, setTried] = useState<'' | 'release' | 'wait'>('');
  const [reason, setReason] = useState('');
  const models = data.models.filter((m) => m.active);
  const ready = workOrderLines(input).filter((l) => l.pack_model_id && Number.isInteger(l.quantity) && l.quantity > 0);
  const check = planning && ready.length ? checkMaterials(ready, planning.recipe, materialRows(planning.materials, planning.stock)) : null;
  const short = !!check?.short.length;
  const inputProblem = workOrderProblem(input, today);
  const problem = inputProblem ?? (tried === 'release' && short && !reason.trim() ? 'Say why you release it although material is short.' : null);
  const totals = inputTotals(input, data.models);
  const setLine = (i: number, patch: Partial<WorkOrderInput['lines'][number]>) => setInput({ ...input, lines: input.lines.map((l, j) => (j === i ? { ...l, ...patch } : l)) });
  return (
    <section className="genie-card">
      <h3 className="genie-card-title">New work order</h3>
      <div className="grid grid-cols-2 gap-2 md:max-w-md" role="radiogroup" aria-label="For">
        {(['customer', 'stock'] as const).map((k) => (
          <button key={k} type="button" role="radio" aria-checked={input.kind === k} className={`${input.kind === k ? 'genie-choice-selected' : 'genie-choice'} w-full`} onClick={() => setInput({ ...input, kind: k })}>
            {k === 'customer' ? 'Customer' : 'Stock'}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap gap-3">
        <Field label={input.kind === 'customer' ? 'Customer name' : 'For (optional)'}>
          <input className={field} value={input.customer_name} maxLength={120} onChange={(e) => setInput({ ...input, customer_name: e.target.value })} />
        </Field>
        <Field label="Phone (optional)">
          <input className={field} inputMode="tel" value={input.customer_phone} onChange={(e) => setInput({ ...input, customer_phone: e.target.value })} />
        </Field>
        <Field label="Promised delivery date">
          <input className={field} type="date" min={today} value={input.promised_on} onChange={(e) => setInput({ ...input, promised_on: e.target.value })} />
        </Field>
      </div>
      <span className="genie-label">Batteries</span>
      {input.lines.map((l, i) => (
        <div key={i} className="flex flex-wrap items-end gap-3">
          <Field label="Battery" className="basis-64">
            <select className={field} value={l.pack_model_id} onChange={(e) => setLine(i, { pack_model_id: e.target.value })}>
              <option value="">Choose…</option>
              {models.map((m) => (
                <option key={m.id} value={m.id}>
                  {modelLabel(m)}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Quantity" className="basis-24">
            <input className={field} inputMode="numeric" value={l.quantity} onChange={(e) => setLine(i, { quantity: e.target.value.replace(/[^0-9]/g, '') })} />
          </Field>
          {input.lines.length > 1 && (
            <LinkButton danger onClick={() => setInput({ ...input, lines: input.lines.filter((_, j) => j !== i) })}>
              Remove
            </LinkButton>
          )}
        </div>
      ))}
      <div>
        <LinkButton onClick={() => setInput({ ...input, lines: [...input.lines, { pack_model_id: '', quantity: '1' }] })}>Add another battery</LinkButton>
      </div>
      {models.length === 0 && <KindNotice title="The pack list is empty." next="Add the pack models under Sales → Price per Wh first." />}
      <Field label="Note (optional)" className="basis-full">
        <textarea className={field} rows={2} maxLength={1000} value={input.note} onChange={(e) => setInput({ ...input, note: e.target.value })} />
      </Field>
      <p className="text-sm text-genie-text-secondary">
        {totals.packs} packs · {formatKwh(totals.kwh)}
      </p>
      {check && <MaterialCheck check={check} models={data.models} />}
      {short && (
        <>
          <KindNotice title="Material is short." next="Keep it waiting until the goods arrive, or release now with a reason." />
          <Field label="Why release it now?" className="basis-full">
            <input className={field} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
          </Field>
        </>
      )}
      {tried && problem && <KindNotice title="Not saved yet." next={problem} />}
      <div className="flex flex-wrap gap-2">
        {short && (
          <button
            type="button"
            className="genie-btn-primary"
            disabled={busy}
            onClick={() => {
              setTried('wait');
              if (!inputProblem) onWait(input);
            }}
          >
            Keep waiting for material
          </button>
        )}
        <button
          type="button"
          className="genie-btn-secondary"
          disabled={busy}
          onClick={() => {
            setTried('release');
            if (!inputProblem && (!short || reason.trim())) onSave(input, short ? reason.trim() : '');
          }}
        >
          {short ? 'Release anyway' : 'Save and release to assembly'}
        </button>
        <button type="button" className="genie-btn-secondary" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </section>
  );
}

function WorkOrderCard({
  view,
  request,
  orderCancelled,
  data,
  api,
  isAdmin,
  canManage,
  busy,
  act,
  calendar,
  today,
  open,
  onToggle,
}: {
  view: WorkOrderView;
  request?: WorkRequest;
  /** made for a sales order that sales cancelled after the release */
  orderCancelled: boolean;
  data: LineData;
  api: ProductionApi;
  isAdmin: boolean;
  canManage: boolean;
  busy: boolean;
  act: Act;
  calendar: ShopCalendar | null;
  today: string;
  open: boolean;
  onToggle: () => void;
}) {
  const o = view.order;
  const [editing, setEditing] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [reason, setReason] = useState('');
  const [printError, setPrintError] = useState<string | null>(null);
  const lines = data.lines.filter((l) => l.work_order_id === o.id);
  const needed = view.packs.filter((p) => p.status === 'in_line' || p.status === 'done').length;
  const stageName = (p: Pack) => data.stages.find((s) => s.id === p.stage_id)?.name;
  return (
    <section className="genie-card">
      <button type="button" className="flex w-full flex-col items-start gap-1 text-left" aria-expanded={open} onClick={onToggle}>
        <span className="flex w-full flex-wrap items-center justify-between gap-2">
          <span className="text-sm font-semibold">
            {o.number} · {orderLabel(o)}
          </span>
          <OutlookPill outlook={view.outlook} />
        </span>
        <span className="text-xs text-genie-text-secondary">
          Packed {view.packed} of {needed} · {formatKwh(view.kwh)} · promised {showDate(o.promised_on)}
          {o.promised_on !== o.original_promised_on ? ` (first ${showDate(o.original_promised_on)})` : ''}
          {view.forecast ? ` · expected ${showInstant(view.forecast)}` : ''}
        </span>
      </button>
      {orderCancelled && o.status === 'open' && <KindNotice title="Sales cancelled this order." next="Go on: the batteries go to free stock. Or cancel the work order." />}
      {open && (
        <div className="flex flex-col gap-3">
          {o.customer_phone && <p className="text-sm">Phone {o.customer_phone}</p>}
          {o.note && <p className="text-sm">{o.note}</p>}
          {request?.short_reason && <p className="text-sm">Released although material was short: {request.short_reason}</p>}
          {o.cancel_reason && <p className="text-sm">Cancelled: {o.cancel_reason}</p>}
          <p className="text-sm">{lines.map((l) => `${l.quantity} × ${modelLabel(l)}`).join(' · ')}</p>
          {view.outlook === 'late' && (
            <KindNotice title="This work order will miss its promised date at today's pace." next="Tell the customer now, or move people to the bottleneck stage." />
          )}
          <ul className="flex flex-col">
            {view.packs.map((p) => (
              <PackTimes key={p.id} pack={p} data={data} api={api} isAdmin={isAdmin} busy={busy} act={act} calendar={calendar} stageName={stageName(p)} />
            ))}
          </ul>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className="genie-btn-secondary"
              onClick={() => printPackLabels(view.packs.filter((p) => p.status === 'in_line'), o, lines).catch((e) => setPrintError(errorText(e)))}
              disabled={!view.packs.some((p) => p.status === 'in_line')}
            >
              Print pack labels
            </button>
            {canManage && o.status === 'open' && !editing && (
              <button type="button" className="genie-btn-secondary" onClick={() => setEditing(true)}>
                Change
              </button>
            )}
            {canManage && o.status === 'open' && !cancelling && (
              <button type="button" className="genie-btn-secondary" onClick={() => setCancelling(true)}>
                Cancel work order
              </button>
            )}
          </div>
          {printError && <KindNotice title="The labels could not be printed." next={printError} />}
          {editing && <EditWorkOrder view={view} today={today} busy={busy} onCancel={() => setEditing(false)} onSave={async (args) => (await act(() => api.updateWorkOrder(o.id, args))) && setEditing(false)} />}
          {cancelling && (
            <div className="flex flex-col gap-2">
              <Field label="Why is it cancelled?" className="basis-full">
                <input className={field} value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} />
              </Field>
              <div className="flex flex-wrap gap-2">
                <ConfirmButton question={`Cancel ${o.number}? Its packs come off the line.`} confirmLabel="Yes, cancel" disabled={busy || !reason.trim()} onConfirm={() => act(() => api.cancelWorkOrder(o.id, reason.trim()))}>
                  Cancel it
                </ConfirmButton>
                <button type="button" className="genie-btn-secondary" onClick={() => setCancelling(false)}>
                  Back
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}

function EditWorkOrder({ view, today, busy, onSave, onCancel }: { view: WorkOrderView; today: string; busy: boolean; onSave: (a: { customer_name: string; customer_phone: string; promised_on: string; note: string }) => void; onCancel: () => void }) {
  const o = view.order;
  const [v, setV] = useState({ customer_name: o.customer_name ?? '', customer_phone: o.customer_phone ?? '', promised_on: o.promised_on, note: o.note ?? '' });
  const problem = workOrderProblem({ kind: o.kind, ...v, lines: [{ pack_model_id: 'x', quantity: '1' }] }, v.promised_on === o.promised_on ? '0000-00-00' : today);
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-3">
        <Field label="Customer name">
          <input className={field} value={v.customer_name} maxLength={120} onChange={(e) => setV({ ...v, customer_name: e.target.value })} />
        </Field>
        <Field label="Phone">
          <input className={field} inputMode="tel" value={v.customer_phone} onChange={(e) => setV({ ...v, customer_phone: e.target.value })} />
        </Field>
        <Field label="Promised delivery date">
          <input className={field} type="date" value={v.promised_on} onChange={(e) => setV({ ...v, promised_on: e.target.value })} />
        </Field>
      </div>
      <Field label="Note" className="basis-full">
        <textarea className={field} rows={2} maxLength={1000} value={v.note} onChange={(e) => setV({ ...v, note: e.target.value })} />
      </Field>
      {v.promised_on !== o.promised_on && <p className="text-xs text-genie-text-secondary">On-time stays measured against the first promise, {showDate(o.original_promised_on)}.</p>}
      {problem && <p className="text-xs text-genie-warning-fg">{problem}</p>}
      <div className="flex flex-wrap gap-2">
        <button type="button" className="genie-btn-secondary" disabled={busy || !!problem} onClick={() => onSave(v)}>
          Save
        </button>
        <button type="button" className="genie-btn-secondary" onClick={onCancel}>
          Back
        </button>
      </div>
    </div>
  );
}

function PackTimes({ pack, data, api, isAdmin, busy, act, calendar, stageName }: { pack: Pack; data: LineData; api: ProductionApi; isAdmin: boolean; busy: boolean; act: Act; calendar: ShopCalendar | null; stageName?: string }) {
  const [open, setOpen] = useState(false);
  const logs = data.logs.filter((l) => l.pack_id === pack.id).sort((a, b) => a.started_at.localeCompare(b.started_at));
  const where = pack.status === 'in_line' || pack.status === 'dismantling' ? `${stageName ?? ''}${logs.some((l) => !l.ended_at) ? ' (working)' : ' (waiting)'}` : PACK_STATUS_LABEL[pack.status];
  return (
    <li className="border-t border-genie-border py-2 first:border-t-0">
      <button type="button" className="flex w-full flex-wrap items-center justify-between gap-2 text-left text-sm" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span className="font-semibold">{pack.number}</span>
        <span className="text-genie-text-secondary">{where}</span>
      </button>
      {pack.failed_reason && <p className="text-xs text-genie-warning-fg">Failed ageing: {pack.failed_reason}</p>}
      {open && (
        <ul className="mt-1 flex flex-col gap-1">
          {logs.length === 0 && <li className="text-xs text-genie-text-secondary">Not started yet.</li>}
          {logs.map((l) => (
            <LogRow key={l.id} log={l} data={data} api={api} isAdmin={isAdmin} busy={busy} act={act} calendar={calendar} />
          ))}
        </ul>
      )}
    </li>
  );
}

function LogRow({ log, data, api, isAdmin, busy, act, calendar }: { log: StageLog; data: LineData; api: ProductionApi; isAdmin: boolean; busy: boolean; act: Act; calendar: ShopCalendar | null }) {
  const [editing, setEditing] = useState(false);
  const [start, setStart] = useState(toLocalInput(log.started_at));
  const [end, setEnd] = useState(toLocalInput(log.ended_at));
  const stage = data.stages.find((s) => s.id === log.stage_id);
  const minutes = log.ended_at ? workingMinutes(calendar, log.started_at, log.ended_at) : null;
  return (
    <li className="text-xs">
      <span className="font-semibold">{stage?.name}</span>: {new Date(log.started_at).toLocaleString('en-IN')} → {log.ended_at ? new Date(log.ended_at).toLocaleString('en-IN') : 'working'}
      {minutes !== null ? ` · ${formatMinutes(minutes)}` : ''} · {data.names[log.started_by ?? ''] ?? 'team'}
      {log.note ? ` · ${log.note}` : ''}
      {isAdmin && !editing && (
        <span className="ml-2">
          <LinkButton onClick={() => setEditing(true)}>Correct time</LinkButton>
        </span>
      )}
      {editing && (
        <span className="mt-1 flex flex-wrap items-end gap-2">
          <Field label="Start" className="basis-48">
            <input className={field} type="datetime-local" value={start} onChange={(e) => setStart(e.target.value)} />
          </Field>
          {log.ended_at && (
            <Field label="Finish" className="basis-48">
              <input className={field} type="datetime-local" value={end} onChange={(e) => setEnd(e.target.value)} />
            </Field>
          )}
          <button
            type="button"
            className="genie-btn-secondary"
            disabled={busy || !start || (!!log.ended_at && !end)}
            onClick={async () => (await act(() => api.correctLog(log.id, fromLocalInput(start)!, log.ended_at ? fromLocalInput(end) : null))) && setEditing(false)}
          >
            Save
          </button>
          <button type="button" className="genie-btn-secondary" onClick={() => setEditing(false)}>
            Back
          </button>
        </span>
      )}
    </li>
  );
}
