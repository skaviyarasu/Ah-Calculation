import React, { useEffect, useState } from 'react';
import type { JobCardBundle, Problem, ProblemType, ShopCalendar, SparesState, Vendor, VehicleServiceAccess, VehicleServiceApi, WaitingReason } from '../../lib/vehicleService/index.ts';
import { PRIORITY_LABEL, READINESS_LABEL, SPARES_STATE_LABEL, actionItems, formatMinutes, problemReadiness, projectCard, waitingInfo } from '../../lib/vehicleService/index.ts';
import type { PriorityStatus, ReadinessState } from '../../lib/vehicleService/index.ts';
import { Field, KindNotice, LinkButton, field, formatDateTime, fromLocalInput, toLocalInput } from './ui.tsx';

type Run = (action: () => Promise<unknown>) => Promise<boolean>;

export const PRIORITY_TONE: Record<PriorityStatus, string> = {
  action: 'border-[rgba(211,47,47,0.4)] bg-[#fdecec] text-genie-danger-fg',
  late: 'border-[rgba(211,47,47,0.4)] bg-[#fdecec] text-genie-danger-fg',
  will_be_late: 'border-[rgba(211,47,47,0.4)] bg-[#fdecec] text-genie-danger-fg',
  at_risk: 'border-genie-warning-border bg-genie-warning-bg text-genie-warning-fg',
  blocked: 'border-genie-warning-border bg-genie-warning-bg text-genie-warning-fg',
  on_track: 'border-genie-success-border bg-genie-success-bg text-genie-success-fg',
  no_promise: 'border-genie-border bg-genie-muted text-genie-text-secondary',
};

export function PriorityPill({ status }: { status: PriorityStatus }) {
  return <span className={`genie-pill ${PRIORITY_TONE[status]}`}>{PRIORITY_LABEL[status]}</span>;
}

const READY_TONE = (s: ReadinessState) =>
  s === 'ready'
    ? 'border-genie-success-border bg-genie-success-bg text-genie-success-fg'
    : s === 'spares_ordered' || s === 'at_vendor'
      ? 'border-genie-info-border bg-genie-info-bg text-genie-info-fg'
      : 'border-genie-warning-border bg-genie-warning-bg text-genie-warning-fg';

export function ReadinessPill({ problem }: { problem: Problem }) {
  const s = problemReadiness(problem);
  if (s === null) return null;
  return <span className={`genie-pill ${READY_TONE(s)}`}>{READINESS_LABEL[s]}</span>;
}

/** "2 h 30 min ahead" / "1 h 15 min behind". */
export const slackText = (minutes: number | null) => (minutes === null ? 'unknown' : minutes >= 0 ? `${formatMinutes(Math.round(minutes))} spare` : `${formatMinutes(Math.round(-minutes))} short`);

/** Readiness of one problem (KAN-92): spares by hand, outsourced work sent and back. */
export function ReadinessPanel({
  problem,
  editable,
  busy,
  run,
  api,
  vendors,
  problemType,
  stage = 'follow',
  sparesAtRepair = false,
}: {
  problem: Problem;
  editable: boolean;
  busy: boolean;
  run: Run;
  api: VehicleServiceApi;
  vendors: Vendor[];
  problemType: ProblemType | null;
  /** KAN-241: quote = check the parts before quoting; plan = order them (Planning step 2); follow = wait for them (Scheduled). */
  stage?: 'quote' | 'plan' | 'follow';
  /** KAN-123: the technician picks spares at repair, so only outside work is asked. */
  sparesAtRepair?: boolean;
}) {
  const [eta, setEta] = useState(toLocalInput(problem.spares_eta));
  const [vendorId, setVendorId] = useState(problem.outsource_vendor_id ?? '');
  const [due, setDue] = useState(toLocalInput(problem.outsource_due_at));
  useEffect(() => {
    setEta(toLocalInput(problem.spares_eta));
    setVendorId(problem.outsource_vendor_id ?? '');
    setDue(toLocalInput(problem.outsource_due_at));
  }, [problem.spares_eta, problem.outsource_vendor_id, problem.outsource_due_at]);
  if (problem.approval === 'declined') return null;
  const vendor = vendors.find((v) => v.id === problem.outsource_vendor_id);
  const sent = problem.outsource_sent_at !== null;
  const quote = stage === 'quote';
  const setSpares = (state: SparesState) => {
    const iso = fromLocalInput(eta);
    if (state === 'ordered') {
      if (!iso) return run(async () => Promise.reject(new Error('Enter the date the spares are expected, then choose Ordered.')));
      return run(() => api.updateProblem(problem.id, { spares_state: state, spares_eta: iso }));
    }
    // KAN-241: "to order" keeps the expected date the customer is told in the quotation.
    return run(() => api.updateProblem(problem.id, { spares_state: state, spares_eta: state === 'to_order' ? iso : null }));
  };
  const choices = (Object.keys(SPARES_STATE_LABEL) as SparesState[]).filter((s) => !quote || s !== 'ordered' || problem.spares_state === 'ordered');
  const usualDays = vendors.find((v) => v.id === (vendorId || problem.outsource_vendor_id))?.usual_days ?? problemType?.outsource_days ?? null;
  const suggestDue = (id: string) => {
    const days = vendors.find((v) => v.id === id)?.usual_days ?? problemType?.outsource_days ?? null;
    if (days && !due) setDue(toLocalInput(new Date(Date.now() + days * 86400000).toISOString()));
  };
  return (
    <div className="mt-3 flex flex-col gap-2 border-t border-genie-border pt-3 text-sm">
      <div className="flex flex-wrap items-end gap-4">
        <span className="pb-2 font-medium text-genie-text">{quote ? 'Parts' : stage === 'plan' ? '2. Parts and outside work' : 'Ready to start'}</span>
        {!quote && (
          <span className="pb-1">
            <ReadinessPill problem={problem} />
          </span>
        )}
        {!sparesAtRepair && <Field label="Spares" className="basis-60">
          <select className={field} value={problem.spares_state} disabled={!editable || busy} onChange={(e) => setSpares(e.target.value as SparesState)}>
            {choices.map((s) => (
              <option key={s} value={s}>
                {SPARES_STATE_LABEL[s]}
              </option>
            ))}
          </select>
        </Field>}
        {!sparesAtRepair && (problem.spares_state === 'to_order' || problem.spares_state === 'ordered') && (
          <Field label="Spares expected" className="basis-56">
            <input
              className={field}
              type="datetime-local"
              value={eta}
              disabled={!editable || busy}
              onChange={(e) => setEta(e.target.value)}
              onBlur={() => {
                const iso = fromLocalInput(eta);
                if (iso && iso !== problem.spares_eta && (problem.spares_state === 'ordered' || problem.spares_state === 'to_order')) run(() => api.updateProblem(problem.id, { spares_eta: iso }));
              }}
            />
          </Field>
        )}
        {editable && !quote && problem.spares_state === 'to_order' && (
          <button type="button" className="genie-btn-secondary" disabled={busy || !fromLocalInput(eta)} title={fromLocalInput(eta) ? 'The spares were ordered; work can be planned from the expected date' : 'Enter the expected date first'} onClick={() => setSpares('ordered')}>
            Mark ordered
          </button>
        )}
        {editable && stage === 'follow' && problem.spares_state === 'ordered' && (
          <button type="button" className="genie-btn-secondary" disabled={busy} onClick={() => setSpares('in_hand')}>
            Spares arrived
          </button>
        )}
        <label className="flex items-center gap-2 pb-2">
          <input type="checkbox" checked={problem.outsourced} disabled={!editable || busy || sent} onChange={(e) => run(() => api.updateProblem(problem.id, { outsourced: e.target.checked }))} />
          Outsourced
        </label>
      </div>
      {problem.spares_state === 'not_available' && (
        <p className="text-xs text-genie-warning-fg">
          {quote ? 'The quotation tells the customer; they can decline this problem, or quote a substitute part instead.' : 'Not planned or started while the spares are not available: quote a substitute, or record the customer’s decline.'}
        </p>
      )}
      {problem.outsourced && quote && (
        <div className="flex flex-wrap items-end gap-4">
          <Field label="Vendor" className="basis-56">
            <select
              className={field}
              value={vendorId}
              disabled={!editable || busy || sent}
              onChange={(e) => {
                setVendorId(e.target.value);
                run(() => api.updateProblem(problem.id, { outsource_vendor_id: e.target.value || null }));
              }}
            >
              <option value="">— Choose —</option>
              {vendors.filter((v) => v.active || v.id === vendorId).map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name}
                </option>
              ))}
            </select>
          </Field>
          <span className="pb-2 text-xs text-genie-text-secondary">{usualDays ? `Usually back in ${usualDays} day${usualDays === 1 ? '' : 's'}; the suggested delivery date allows for it.` : 'Sent to the vendor in Planning.'}</span>
        </div>
      )}
      {problem.outsourced && !quote && (
        <div className="flex flex-wrap items-end gap-4">
          {!sent ? (
            <>
              <Field label="Vendor" className="basis-56">
                <select
                  className={field}
                  value={vendorId}
                  disabled={!editable || busy}
                  onChange={(e) => {
                    setVendorId(e.target.value);
                    suggestDue(e.target.value);
                  }}
                >
                  <option value="">— Choose —</option>
                  {vendors.filter((v) => v.active || v.id === vendorId).map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.name}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Due back" className="basis-56">
                <input className={field} type="datetime-local" value={due} disabled={!editable || busy} onChange={(e) => setDue(e.target.value)} />
              </Field>
              {editable && (
                <button
                  type="button"
                  className="genie-btn-secondary"
                  disabled={busy || !vendorId || !fromLocalInput(due)}
                  title={!vendorId ? 'Choose the vendor' : !fromLocalInput(due) ? 'Enter when it is due back' : 'Record that the work went out now'}
                  onClick={() => run(() => api.updateProblem(problem.id, { outsource_vendor_id: vendorId, outsource_sent_at: new Date().toISOString(), outsource_due_at: fromLocalInput(due) }))}
                >
                  Sent to vendor
                </button>
              )}
              {vendors.length === 0 && <span className="pb-2 text-xs text-genie-text-secondary">Add vendors under Service set-up.</span>}
            </>
          ) : (
            <>
              <span className="pb-2 text-genie-text">
                {vendor?.name ?? 'Vendor'}
                {vendor?.phone ? ` (${vendor.phone})` : ''} · sent {formatDateTime(problem.outsource_sent_at)} · due {formatDateTime(problem.outsource_due_at)}
                {problem.outsource_returned_at && ` · back ${formatDateTime(problem.outsource_returned_at)}`}
              </span>
              {editable && !problem.outsource_returned_at && (
                <button type="button" className="genie-btn-secondary" disabled={busy} onClick={() => run(() => api.updateProblem(problem.id, { outsource_returned_at: new Date().toISOString() }))}>
                  Back from vendor
                </button>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}

/** Projection, slack and why the job card is waiting (KAN-92). */
export function FlowPanel({
  bundle,
  access,
  busy,
  run,
  api,
  calendar,
  problemTypes,
  bufferHours,
  reasons,
  now,
}: {
  bundle: JobCardBundle;
  access: VehicleServiceAccess;
  busy: boolean;
  run: Run;
  api: VehicleServiceApi;
  calendar: ShopCalendar | null;
  problemTypes: ProblemType[];
  bufferHours: number;
  reasons: WaitingReason[];
  now: Date;
}) {
  const { card } = bundle;
  const [reasonId, setReasonId] = useState('');
  const [note, setNote] = useState('');
  if (card.status !== 'open') return null;
  const projection = projectCard(card, bundle.problems, bundle.stageLogs, { now: now.getTime(), calendar, problemTypes, bufferHours });
  const openWait = bundle.waits.find((w) => !w.ended_at) ?? null;
  const waiting = waitingInfo({ card, problems: bundle.problems, stageLogs: bundle.stageLogs, wait: openWait }, reasons);
  const canRecord = access.canManageJobCards && !bundle.stageLogs.some((l) => !l.ended_at);
  return (
    <div className="flex flex-col gap-2 rounded-genie-md border border-genie-border px-4 py-3 text-sm">
      <div className="flex flex-wrap items-center gap-3">
        <PriorityPill status={projection.status} />
        <span className="text-genie-text-secondary">
          Projected finish{' '}
          <span className="font-medium text-genie-text">{projection.finishAt === null ? 'unknown until spares and outsourced work have dates' : formatDateTime(new Date(projection.finishAt).toISOString())}</span>
          {projection.promiseAt !== null && (
            <>
              {' '}
              · promise {formatDateTime(new Date(projection.promiseAt).toISOString())} · slack <span className="font-medium text-genie-text">{slackText(projection.slackMinutes)}</span> (working time)
            </>
          )}
        </span>
      </div>
      {projection.actionNeeded && (
        // KAN-104: say which problem needs what, so "Blocked: action needed" is not a riddle.
        <KindNotice title="Someone needs to act before work can start">
          <ul className="flex flex-col gap-1">
            {actionItems(bundle.problems).map((a) => (
              <li key={a.problemId}>
                Problem {a.number}. {a.description}: <span className="font-semibold">{a.action}</span>
              </li>
            ))}
          </ul>
        </KindNotice>
      )}
      {(projection.status === 'will_be_late' || projection.status === 'at_risk' || projection.status === 'late') && (
        <p className="text-xs text-genie-text-secondary">
          Act now: speed it up (another technician, a faster vendor) or revise the delivery date with a reason on the Details tab, and tell the customer.
        </p>
      )}
      <div className="flex flex-wrap items-end gap-3">
        <span className="pb-2 text-genie-text-secondary">
          {waiting.reason === null ? (
            bundle.stageLogs.some((l) => !l.ended_at) ? (
              'Being worked on.'
            ) : (
              'Not waiting on anything recorded.'
            )
          ) : (
            <>
              Waiting: <span className="font-medium text-genie-text">{waiting.reason}</span>
              {waiting.since && ` since ${formatDateTime(waiting.since)}`}
              {openWait?.note && !waiting.derived && ` · ${openWait.note}`}
            </>
          )}
        </span>
        {canRecord && waiting.derived && (
          <>
            <Field label="Waiting because" className="basis-64">
              <select className={field} value={reasonId} onChange={(e) => setReasonId(e.target.value)}>
                <option value="">— Choose —</option>
                {reasons.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Note (optional)" className="basis-56">
              <input className={field} value={note} onChange={(e) => setNote(e.target.value)} />
            </Field>
            <button
              type="button"
              className="genie-btn-secondary"
              disabled={busy || !reasonId}
              onClick={() => run(() => api.setWaitingReason(card.id, reasonId, note)).then((ok) => ok && (setReasonId(''), setNote('')))}
            >
              Record waiting
            </button>
          </>
        )}
        {canRecord && openWait && !waiting.derived && (
          <LinkButton disabled={busy} onClick={() => run(() => api.setWaitingReason(card.id, null, ''))}>
            No longer waiting
          </LinkButton>
        )}
      </div>
    </div>
  );
}
