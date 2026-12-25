import React, { useState } from 'react';
import type {
  ContactChannel,
  JobCardBundle,
  Problem,
  ProblemApproval,
  ProblemType,
  ProblemTypeSpare,
  Quotation,
  QuoteLine,
  QuoteLineKind,
  ServiceType,
  ShopCalendar,
  Vendor,
  VehicleServiceAccess,
  VehicleServiceApi,
} from '../../lib/vehicleService/index.ts';
import {
  APPROVAL_LABEL,
  ANALYSIS_LABEL,
  analysisPending,
  analysisState,
  APPROVAL_VIA_OPTIONS,
  CHANNEL_LABEL,
  DEFAULT_GST_PCT,
  QUOTE_KIND_LABEL,
  canEditQuote,
  confirmBlocker,
  currentExpected,
  decideBlocker,
  decisionAsked,
  issueBlocker,
  labourPricing,
  latestQuotation,
  partsText,
  suggestedDelivery,
  lineMoney,
  quoteChangedSinceIssue,
  quoteTotals,
  rupees,
  standardLines,
  vehicleNumber,
} from '../../lib/vehicleService/index.ts';
import { ConfirmButton, Field, LinkButton, field, formatDateTime, fromLocalInput, toLocalInput } from './ui.tsx';
import { SparesLimit } from './SparesLimit.tsx';
import { ReadinessPanel } from './ReadinessPanels.tsx';

export interface QuotationTabProps {
  bundle: JobCardBundle;
  access: VehicleServiceAccess;
  busy: boolean;
  run: (action: () => Promise<unknown>) => Promise<boolean>;
  api: VehicleServiceApi;
  serviceType: ServiceType | null;
  problemTypes: ProblemType[];
  problemTypeSpares: ProblemTypeSpare[];
  branchName: string | null;
  vendors?: Vendor[];
  calendar?: ShopCalendar | null;
}

export const APPROVAL_TONE: Record<ProblemApproval, string> = {
  pending: 'border-genie-warning-border bg-genie-warning-bg text-genie-warning-fg',
  approved: 'border-genie-success-border bg-genie-success-bg text-genie-success-fg',
  declined: 'border-genie-border bg-genie-muted text-genie-text-secondary',
};

export function ApprovalPill({ approval }: { approval: ProblemApproval }) {
  return <span className={`genie-pill ${APPROVAL_TONE[approval]}`}>{APPROVAL_LABEL[approval]}</span>;
}

/**
 * Quotation (KAN-91, TPS): lines per problem with GST, issued versions (QT-), the customer's decision
 * per problem (declined = advised work) and the firm promise that releases the approved work.
 */
export default function QuotationTab({ bundle, access, busy, run, api, serviceType, problemTypes, problemTypeSpares, branchName, vendors = [], calendar = null }: QuotationTabProps) {
  const { card, problems, quoteLines, quotations } = bundle;
  const editable = canEditQuote(bundle, access);
  const latest = latestQuotation(quotations);
  const changed = quoteChangedSinceIssue(bundle);
  const all = quoteTotals(quoteLines);
  const approvedIds = new Set(problems.filter((p) => p.approval === 'approved').map((p) => p.id));
  const approvedTotals = quoteTotals(latest ? latest.lines : quoteLines, approvedIds);
  const showDecisions = card.phase !== 'inspection' && (quotations.length > 0 || problems.some((p) => p.approval === 'pending'));

  return (
    <>
      <section className="genie-card">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="genie-card-title">Quotation lines</h3>
          {/* KAN-124: lines are a draft until a quotation (QT-) is issued. */}
          {quotations.length === 0 && problems.length > 0 && <span className="genie-pill border-genie-border text-genie-text-secondary">Draft – not issued yet</span>}
        </div>
        <p className="text-xs text-genie-text-secondary">
          {editable
            ? card.phase === 'inspection'
              ? 'Lines can be prepared now; the quotation is issued in the quotation phase.'
              : 'Spares are quantity × unit price; labour is hours × rate. GST is per line.'
            : 'Read-only: lines are prepared by a service advisor while the job card is in inspection or quotation.'}
          {serviceType?.spares_at_repair && ' Spares are not quoted: the technician picks them from the price list during the repair and they are billed after, up to the spares limit agreed below.'}
        </p>
        {problems.length === 0 && <p className="text-sm text-genie-text-secondary">Add problems first.</p>}
        {problems.map((p, i) => (
          <ProblemLines
            key={p.id}
            index={i}
            problem={p}
            lines={quoteLines.filter((l) => l.problem_id === p.id)}
            editable={editable}
            busy={busy}
            run={run}
            api={api}
            serviceType={serviceType}
            problemType={problemTypes.find((t) => t.id === p.problem_type_id) ?? null}
            spares={problemTypeSpares}
            decisionAsked={decisionAsked(bundle)}
          >
            {/* KAN-241: parts are checked before the quotation, so the promise holds. */}
            {(editable || p.spares_state !== 'not_checked') && (
              <ReadinessPanel
                stage="quote"
                sparesAtRepair={Boolean(serviceType?.spares_at_repair)}
                problem={p}
                editable={editable}
                busy={busy}
                run={run}
                api={api}
                vendors={vendors}
                problemType={problemTypes.find((t) => t.id === p.problem_type_id) ?? null}
              />
            )}
          </ProblemLines>
        ))}
        {quoteLines.length > 0 && <TotalsBlock title="All problems" totals={all} />}
      </section>

      {card.status === 'open' && card.phase === 'quotation' && access.canManageJobCards && <IssueSection bundle={bundle} busy={busy} run={run} api={api} access={access} latest={latest} changed={changed} suggestedAt={suggestedDelivery(problems, { now: Date.now(), calendar, problemTypes, vendors })} />}

      {quotations.length > 0 && (
        <section className="genie-card">
          <h3 className="genie-card-title">Issued quotations</h3>
          <div className="w-full overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="text-genie-text-secondary">
                  {['Quotation', 'Issued', 'Expected delivery', 'Total', ''].map((h, i) => (
                    <th key={h || i} className={`py-1 pr-4 font-medium ${i === 3 ? 'text-right' : ''}`}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {[...quotations].reverse().map((q) => (
                  <tr key={q.id} className="border-t border-genie-border">
                    <td className="py-1 pr-4 font-mono">
                      {q.quote_no}
                      {q.id === latest?.id ? <span className="ml-2 genie-pill border-genie-info-border bg-genie-info-bg text-genie-info-fg">latest</span> : ''}
                    </td>
                    <td className="whitespace-nowrap py-1 pr-4">{formatDateTime(q.issued_at)}</td>
                    <td className="whitespace-nowrap py-1 pr-4">{formatDateTime(q.expected_delivery_at)}</td>
                    <td className="py-1 pr-4 text-right tabular-nums">{rupees(q.total)}</td>
                    <td className="py-1 text-right">
                      <LinkButton onClick={() => printQuotation(q, bundle, serviceType, branchName)}>Print</LinkButton>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {serviceType?.spares_at_repair && card.phase !== 'inspection' && (
        <SparesLimit card={card} spares={bundle.spares} editable={access.canManageJobCards} busy={busy} run={run} api={api} />
      )}
      {showDecisions && (
        <section className="genie-card">
          <h3 className="genie-card-title">Customer decision</h3>
          <p className="text-xs text-genie-text-secondary">
            Record what the customer approved, problem by problem. Declined problems stay on the job card as advised work and are not planned.
            {card.phase === 'quotation' ? ' Issuing a new version asks for the decisions again.' : ' Problems found later are approved here before work starts.'}
          </p>
          <div className="flex flex-col gap-3">
            {problems.map((p, i) => (
              <DecisionRow key={p.id} index={i} problem={p} bundle={bundle} access={access} busy={busy} run={run} api={api} latest={latest} />
            ))}
          </div>
        </section>
      )}

      {card.status === 'open' && card.phase === 'quotation' && access.canManageJobCards && latest && (
        <ConfirmSection bundle={bundle} busy={busy} run={run} api={api} access={access} latest={latest} approvedTotals={approvedTotals} changed={changed} />
      )}

      {card.firm_delivery_at && (
        <section className="genie-card">
          <h3 className="genie-card-title">Firm promise</h3>
          <p className="text-sm text-genie-text">
            {formatDateTime(card.firm_delivery_at)}
            {card.firm_set_at && <span className="text-genie-text-secondary"> · confirmed {formatDateTime(card.firm_set_at)}</span>}
          </p>
          <p className="text-xs text-genie-text-secondary">On-time delivery is measured against this. Changes go through “Revise delivery date” with a reason.</p>
          {approvedIds.size > 0 && <TotalsBlock title="Approved work" totals={approvedTotals} />}
        </section>
      )}
    </>
  );
}

function TotalsBlock({ title, totals }: { title: string; totals: ReturnType<typeof quoteTotals> }) {
  return (
    <div className="ml-auto w-full max-w-sm text-sm">
      <p className="font-medium text-genie-text">{title}</p>
      <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 tabular-nums">
        <dt className="text-genie-text-secondary">Spares</dt>
        <dd className="text-right">{rupees(totals.spares)}</dd>
        <dt className="text-genie-text-secondary">Labour</dt>
        <dd className="text-right">{rupees(totals.labour)}</dd>
        {totals.byRate.map((r) => (
          <React.Fragment key={r.rate}>
            <dt className="text-genie-text-secondary">GST {r.rate}% on {rupees(r.taxable)}</dt>
            <dd className="text-right">{rupees(r.gst)}</dd>
          </React.Fragment>
        ))}
        <dt className="border-t border-genie-border pt-1 font-semibold text-genie-text">Total</dt>
        <dd className="border-t border-genie-border pt-1 text-right font-semibold text-genie-text">{rupees(totals.total)}</dd>
      </dl>
    </div>
  );
}

function ProblemLines({
  index,
  problem,
  lines,
  editable,
  busy,
  run,
  api,
  serviceType,
  problemType,
  spares,
  decisionAsked: asked,
  children,
}: {
  decisionAsked: boolean;
  children?: React.ReactNode;
  index: number;
  problem: Problem;
  lines: QuoteLine[];
  editable: boolean;
  busy: boolean;
  run: (action: () => Promise<unknown>) => Promise<boolean>;
  api: VehicleServiceApi;
  serviceType: ServiceType | null;
  problemType: ProblemType | null;
  spares: ProblemTypeSpare[];
}) {
  const labourGst = Number(serviceType?.labour_gst_pct ?? DEFAULT_GST_PCT);
  // KAN-122: labour from the problem type's fixed charge, else hours × the service type's rate.
  const labour = labourPricing(problem, problemType, serviceType);
  const blank = (kind: QuoteLineKind) => ({
    kind,
    description: kind === 'labour' ? (problemType ? `Labour – ${problemType.name}` : 'Labour') : '',
    part_no: '',
    quantity: kind === 'labour' ? String(labour?.quantity ?? 1) : '1',
    unit_price: kind === 'labour' && labour?.unit_price != null ? String(labour.unit_price) : '',
    gst_pct: String(kind === 'labour' ? labourGst : DEFAULT_GST_PCT),
  });
  const [draft, setDraft] = useState(() => blank('spare'));
  const prefill = standardLines(problem, problemType, spares, serviceType);
  const sorted = [...lines].sort((a, b) => (a.kind === b.kind ? a.sort_order - b.sort_order : a.kind === 'spare' ? -1 : 1));
  const subtotal = quoteTotals(lines);
  const draftError =
    !draft.description.trim() ? 'Describe the line.' : !(Number(draft.quantity) > 0) ? 'Quantity must be more than 0.' : !(Number(draft.unit_price) >= 0) || draft.unit_price === '' ? 'Enter a price.' : !(Number(draft.gst_pct) >= 0 && Number(draft.gst_pct) <= 100) ? 'GST must be 0–100 %.' : null;
  const nextSort = lines.reduce((m, l) => Math.max(m, l.sort_order), 0) + 10;
  const waitingAnalysis = analysisPending(problem);

  const saveField = (l: QuoteLine, changes: Partial<QuoteLine>) => run(() => api.saveQuoteLines([{ ...l, ...changes }]));

  return (
    <div className="flex flex-col gap-2 rounded-genie-md border border-genie-border p-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm font-medium text-genie-text">
          {index + 1}. {problem.description}
        </span>
        {problemType && <span className="text-xs text-genie-text-secondary">{problemType.name}</span>}
        {(problem.approval !== 'pending' || asked) && <ApprovalPill approval={problem.approval} />}
        {problem.needs_analysis && <span className="text-xs text-genie-text-secondary">{ANALYSIS_LABEL[analysisState(problem)]}</span>}
        <span className="ml-auto text-sm tabular-nums text-genie-text">{rupees(subtotal.total)}</span>
      </div>
      {problem.findings && <p className="text-xs text-genie-text-secondary">Findings: {problem.findings}</p>}
      {waitingAnalysis && <p className="text-xs text-genie-warning-fg">Finish the analysis in the Inspection phase before quoting this problem.</p>}
      {sorted.length > 0 && (
        <div className="w-full overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="text-genie-text-secondary">
                {['', 'Description', 'Part no', 'Qty / hours', 'Rate (₹)', 'GST %', 'Amount', 'GST', 'Total', ''].map((h, i) => (
                  <th key={i} className={`py-1 pr-2 font-medium ${i >= 6 && i <= 8 ? 'text-right' : ''}`}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {sorted.map((l) => {
                const m = lineMoney(l);
                const num = (key: 'quantity' | 'unit_price' | 'gst_pct', min: number, step: number, max?: number) => (
                  <input
                    key={`${l.id}-${key}-${l[key]}`}
                    className={`${field} w-24`}
                    type="number"
                    min={min}
                    max={max}
                    step={step}
                    defaultValue={l[key]}
                    disabled={!editable || busy}
                    onBlur={(e) => {
                      const v = Number(e.target.value);
                      const ok = e.target.value !== '' && v >= min && (max === undefined || v <= max) && (key !== 'quantity' || v > 0);
                      if (!ok) e.target.value = String(l[key]);
                      else if (v !== Number(l[key])) saveField(l, { [key]: v });
                    }}
                  />
                );
                return (
                  <tr key={l.id} className="border-t border-genie-border align-top">
                    <td className="py-1 pr-2 text-xs text-genie-text-secondary">{QUOTE_KIND_LABEL[l.kind]}</td>
                    <td className="py-1 pr-2">
                      <input
                        key={`${l.id}-d-${l.description}`}
                        className={`${field} min-w-[12rem]`}
                        defaultValue={l.description}
                        disabled={!editable || busy}
                        onBlur={(e) => {
                          const v = e.target.value.trim();
                          if (!v) e.target.value = l.description;
                          else if (v !== l.description) saveField(l, { description: v });
                        }}
                      />
                    </td>
                    <td className="py-1 pr-2">
                      <input
                        key={`${l.id}-p-${l.part_no}`}
                        className={`${field} w-28`}
                        defaultValue={l.part_no ?? ''}
                        disabled={!editable || busy || l.kind === 'labour'}
                        onBlur={(e) => e.target.value.trim() !== (l.part_no ?? '') && saveField(l, { part_no: e.target.value.trim() || null })}
                      />
                    </td>
                    <td className="py-1 pr-2">{num('quantity', 0, l.kind === 'labour' ? 0.25 : 1)}</td>
                    <td className="py-1 pr-2">{num('unit_price', 0, 0.01)}</td>
                    <td className="py-1 pr-2">{num('gst_pct', 0, 0.5, 100)}</td>
                    <td className="py-1 pr-2 text-right tabular-nums">{rupees(m.amount)}</td>
                    <td className="py-1 pr-2 text-right tabular-nums">{rupees(m.gst)}</td>
                    <td className="py-1 pr-2 text-right tabular-nums">{rupees(m.total)}</td>
                    <td className="py-1 text-right">{editable && <LinkButton danger disabled={busy} onClick={() => run(() => api.deleteQuoteLine(l.id))}>Remove</LinkButton>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {editable && !waitingAnalysis && (
        <div className="flex flex-wrap items-end gap-3">
          <Field label="Add" className="basis-28">
            <select className={field} value={draft.kind} onChange={(e) => setDraft(blank(e.target.value as QuoteLineKind))}>
              <option value="spare">Spare</option>
              <option value="labour">Labour</option>
            </select>
          </Field>
          <Field label="Description" className="min-w-[12rem] flex-1">
            <input className={field} value={draft.description} onChange={(e) => setDraft({ ...draft, description: e.target.value })} />
          </Field>
          {draft.kind === 'spare' && (
            <Field label="Part no" className="basis-28">
              <input className={field} value={draft.part_no} onChange={(e) => setDraft({ ...draft, part_no: e.target.value })} />
            </Field>
          )}
          <Field label={draft.kind === 'labour' ? 'Hours' : 'Qty'} className="basis-24">
            <input className={field} type="number" min={0} step={draft.kind === 'labour' ? 0.25 : 1} value={draft.quantity} onChange={(e) => setDraft({ ...draft, quantity: e.target.value })} />
          </Field>
          <Field label={draft.kind === 'labour' ? 'Rate / h (₹)' : 'Unit price (₹)'} className="basis-32">
            <input className={field} type="number" min={0} step={0.01} value={draft.unit_price} onChange={(e) => setDraft({ ...draft, unit_price: e.target.value })} />
          </Field>
          <Field label="GST %" className="basis-24">
            <input className={field} type="number" min={0} max={100} step={0.5} value={draft.gst_pct} onChange={(e) => setDraft({ ...draft, gst_pct: e.target.value })} />
          </Field>
          <button
            type="button"
            className="genie-btn-secondary"
            disabled={busy || draftError !== null}
            title={draftError ?? 'Add this line'}
            onClick={async () => {
              const ok = await run(() =>
                api.saveQuoteLines([
                  {
                    job_card_id: problem.job_card_id,
                    problem_id: problem.id,
                    kind: draft.kind,
                    description: draft.description,
                    part_no: draft.kind === 'spare' ? draft.part_no || null : null,
                    quantity: Number(draft.quantity),
                    unit_price: Number(draft.unit_price),
                    gst_pct: Number(draft.gst_pct),
                    sort_order: nextSort,
                  },
                ]),
              );
              if (ok) setDraft(blank(draft.kind));
            }}
          >
            Add line
          </button>
          {lines.length === 0 && prefill.length > 0 && (
            <button type="button" className="genie-btn-secondary" disabled={busy} title="Copy the problem type's standard spares and labour (hours × labour rate)" onClick={() => run(() => api.saveQuoteLines(prefill))}>
              Add standard lines ({prefill.length})
            </button>
          )}
        </div>
      )}
      {children}
    </div>
  );
}

function IssueSection({
  bundle,
  busy,
  run,
  api,
  access,
  latest,
  changed,
  suggestedAt,
}: {
  bundle: JobCardBundle;
  busy: boolean;
  run: (action: () => Promise<unknown>) => Promise<boolean>;
  api: VehicleServiceApi;
  access: VehicleServiceAccess;
  latest: Quotation | null;
  changed: boolean;
  /** KAN-241: last part's date plus the hours, in shop working time (null = spares not all checked). */
  suggestedAt: number | null;
}) {
  const [expected, setExpected] = useState(() => toLocalInput(latest?.expected_delivery_at ?? currentExpected(bundle.card)));
  const [notes, setNotes] = useState(latest?.notes ?? '');
  const expectedIso = fromLocalInput(expected);
  const why = issueBlocker(bundle, access, expectedIso);
  return (
    <section className="genie-card">
      <h3 className="genie-card-title">{latest ? 'Issue a new version' : 'Issue the quotation'}</h3>
      {latest && changed && (
        <p className="rounded-genie-md border border-genie-warning-border bg-genie-warning-bg px-3 py-2 text-sm text-genie-warning-fg">
          The lines or problems changed since {latest.quote_no}. Issue a new version before the customer decides.
        </p>
      )}
      <div className="flex flex-wrap items-end gap-4">
        <Field label="Expected delivery (date and time)" className="basis-60">
          <input className={field} type="datetime-local" value={expected} onChange={(e) => setExpected(e.target.value)} />
        </Field>
        <Field label="Notes on the quotation" className="min-w-[16rem] flex-1">
          <input className={field} value={notes} placeholder="e.g. Valid for 7 days" onChange={(e) => setNotes(e.target.value)} />
        </Field>
        {latest ? (
          <ConfirmButton
            className={changed ? 'genie-btn-primary' : 'genie-btn-secondary'}
            disabled={busy || why !== null}
            title={why ?? 'Number and save this version'}
            question={`Issue a new version after ${latest.quote_no}? The customer's decisions are asked again.`}
            confirmLabel="Issue new version"
            onConfirm={() => run(() => api.issueQuotation(bundle.card.id, expectedIso as string, notes))}
          >
            Issue new version
          </ConfirmButton>
        ) : (
          <button
            type="button"
            className="genie-btn-primary"
            disabled={busy || why !== null}
            title={why ?? 'Number and save this version'}
            onClick={() => run(() => api.issueQuotation(bundle.card.id, expectedIso as string, notes))}
          >
            Issue quotation
          </button>
        )}
      </div>
      {suggestedAt !== null && (
        <p className="text-xs text-genie-text-secondary">
          From the parts and the hours: ready by <span className="font-medium text-genie-text">{formatDateTime(new Date(suggestedAt).toISOString())}</span>.{' '}
          {expectedIso && Date.parse(expectedIso) < suggestedAt && <span className="text-genie-warning-fg">The date above is earlier than that. </span>}
          <LinkButton disabled={busy} onClick={() => setExpected(toLocalInput(new Date(suggestedAt).toISOString()))}>
            Use this date
          </LinkButton>
        </p>
      )}
      {why && <p className="text-xs text-genie-text-secondary">{why}</p>}
    </section>
  );
}

function DecisionRow({
  index,
  problem,
  bundle,
  access,
  busy,
  run,
  api,
  latest,
}: {
  index: number;
  problem: Problem;
  bundle: JobCardBundle;
  access: VehicleServiceAccess;
  busy: boolean;
  run: (action: () => Promise<unknown>) => Promise<boolean>;
  api: VehicleServiceApi;
  latest: Quotation | null;
}) {
  const [via, setVia] = useState<ContactChannel>('in_person');
  const [note, setNote] = useState('');
  const why = decideBlocker(bundle, problem, access);
  const quoted = latest ? quoteTotals(latest.lines, new Set([problem.id])).total : null;
  const decide = (d: ProblemApproval) => run(() => api.decideProblem(problem.id, d, d === 'pending' ? null : via, note)).then((ok) => ok && setNote(''));
  return (
    <div className="flex flex-wrap items-end gap-3 border-t border-genie-border pt-3">
      <div className="min-w-[14rem] flex-1">
        <p className="text-sm text-genie-text">
          {index + 1}. {problem.description} {quoted !== null && latest?.problems.some((x) => x.id === problem.id) && <span className="tabular-nums text-genie-text-secondary">· {rupees(quoted)}</span>}
        </p>
        <p className="flex flex-wrap items-center gap-2 text-xs text-genie-text-secondary">
          <ApprovalPill approval={problem.approval} />
          {problem.approval !== 'pending' && problem.approval_at && (
            <span>
              {problem.approval_via ? CHANNEL_LABEL[problem.approval_via] : ''} · {formatDateTime(problem.approval_at)}
              {problem.approval_note ? ` · “${problem.approval_note}”` : ''}
            </span>
          )}
        </p>
      </div>
      {why === null && (
        <>
          {problem.approval === 'pending' ? (
            <>
              <Field label="How" className="basis-32">
                <select className={field} value={via} onChange={(e) => setVia(e.target.value as ContactChannel)}>
                  {APPROVAL_VIA_OPTIONS.map((c) => (
                    <option key={c} value={c}>
                      {CHANNEL_LABEL[c]}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Note (optional)" className="basis-56">
                <input className={field} value={note} onChange={(e) => setNote(e.target.value)} />
              </Field>
              <button type="button" className="genie-btn-primary" disabled={busy} onClick={() => decide('approved')}>
                Approved
              </button>
              <button type="button" className="genie-btn-secondary" disabled={busy} onClick={() => decide('declined')}>
                Declined
              </button>
            </>
          ) : (
            <LinkButton disabled={busy} onClick={() => decide('pending')}>
              Change decision
            </LinkButton>
          )}
        </>
      )}
      {why !== null && problem.approval === 'pending' && <span className="text-xs text-genie-text-secondary">{why}</span>}
    </div>
  );
}

function ConfirmSection({
  bundle,
  busy,
  run,
  api,
  access,
  latest,
  approvedTotals,
  changed,
}: {
  bundle: JobCardBundle;
  busy: boolean;
  run: (action: () => Promise<unknown>) => Promise<boolean>;
  api: VehicleServiceApi;
  access: VehicleServiceAccess;
  latest: Quotation;
  approvedTotals: ReturnType<typeof quoteTotals>;
  changed: boolean;
}) {
  const [firm, setFirm] = useState(() => toLocalInput(latest.expected_delivery_at));
  const firmIso = fromLocalInput(firm);
  const why = confirmBlocker(bundle, access, firmIso);
  const approved = bundle.problems.filter((p) => p.approval === 'approved').length;
  const declined = bundle.problems.filter((p) => p.approval === 'declined').length;
  return (
    <section className="genie-card">
      <h3 className="genie-card-title">Confirm approval and firm promise</h3>
      <p className="text-xs text-genie-text-secondary">
        The firm promise is the delivery time agreed for the approved work. On-time delivery is measured against it; the intake promise was provisional.
      </p>
      <p className="text-sm text-genie-text">
        {approved} approved, {declined} declined (advised) · approved work {rupees(approvedTotals.total)} incl. GST
      </p>
      <div className="flex flex-wrap items-end gap-4">
        <Field label="Firm delivery (date and time)" className="basis-60">
          <input className={field} type="datetime-local" value={firm} onChange={(e) => setFirm(e.target.value)} />
        </Field>
        <button
          type="button"
          // KAN-240: a quotation changed since it was issued needs a new version first (that button is the main one then).
          className={changed ? 'genie-btn-secondary' : 'genie-btn-primary'}
          disabled={busy || why !== null}
          title={why ?? 'Set the firm promise and move on to planning'}
          onClick={() => run(() => api.confirmQuotation(bundle.card.id, firmIso as string))}
        >
          Confirm and move on →
        </button>
      </div>
      {why && <p className="text-xs text-genie-text-secondary">{why}</p>}
    </section>
  );
}

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/** Prints an issued quotation on A4 (hidden frame). */
export function printQuotation(q: Quotation, bundle: JobCardBundle, serviceType: ServiceType | null, branchName: string | null): void {
  const { card } = bundle;
  const totals = quoteTotals(q.lines);
  const item = [card.unit && `${card.unit.tag_no}${card.unit.description ? ` (${card.unit.description})` : ''}`, card.vehicle && vehicleNumber(card.vehicle), card.vehicle?.make_model].filter(Boolean).join(' · ');
  const rows = q.problems
    .map((p, i) => {
      const lines = q.lines.filter((l) => l.problem_id === p.id);
      const body = lines
        .map(
          (l) =>
            `<tr><td>${escapeHtml(QUOTE_KIND_LABEL[l.kind])}</td><td>${escapeHtml(l.description)}${l.part_no ? ` <span class="muted">(${escapeHtml(l.part_no)})</span>` : ''}</td><td class="r">${Number(l.quantity)}</td><td class="r">${rupees(l.unit_price)}</td><td class="r">${Number(l.gst_pct)}%</td><td class="r">${rupees(l.amount)}</td><td class="r">${rupees(l.gst_amount)}</td><td class="r">${rupees(Number(l.amount) + Number(l.gst_amount))}</td></tr>`,
        )
        .join('');
      const sub = quoteTotals(q.lines, new Set([p.id])).total;
      const avail = partsText(p, formatDateTime);
      return `<tr class="prob"><td colspan="7">${i + 1}. ${escapeHtml(p.description)}${avail ? `<div class="avail">${escapeHtml(avail)}</div>` : ''}</td><td class="r">${rupees(sub)}</td></tr>${body || '<tr><td></td><td class="muted" colspan="7">No charge</td></tr>'}`;
    })
    .join('');
  const gstRows = totals.byRate.map((r) => `<tr><td>GST ${r.rate}% on ${rupees(r.taxable)}</td><td class="r">${rupees(r.gst)}</td></tr>`).join('');
  const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${escapeHtml(q.quote_no)}</title><style>
    @page { size: A4; margin: 14mm; }
    body { font-family: Arial, sans-serif; font-size: 10pt; color: #111; }
    h1 { font-size: 16pt; margin: 0 0 2mm; }
    .head { display: flex; justify-content: space-between; gap: 8mm; margin-bottom: 6mm; }
    .muted { color: #666; }
    table { width: 100%; border-collapse: collapse; }
    th, td { padding: 1.5mm 2mm; border-bottom: 0.2mm solid #ddd; text-align: left; vertical-align: top; }
    th { font-size: 9pt; color: #444; border-bottom: 0.4mm solid #999; }
    .r { text-align: right; white-space: nowrap; }
    .prob td { font-weight: 700; background: #f4f4f4; }
    .avail { font-weight: 400; font-size: 9pt; color: #444; }
    .totals { width: 70mm; margin: 5mm 0 0 auto; }
    .totals td { border: 0; }
    .grand td { font-weight: 700; border-top: 0.4mm solid #111; }
    .sign { display: flex; justify-content: space-between; margin-top: 18mm; }
    .sign div { width: 70mm; border-top: 0.2mm solid #111; padding-top: 1.5mm; font-size: 9pt; }
  </style></head><body>
    <div class="head">
      <div><h1>Quotation</h1><div>${escapeHtml(q.quote_no)}</div><div class="muted">Issued ${escapeHtml(formatDateTime(q.issued_at))}</div></div>
      <div style="text-align:right">${branchName ? `<div><strong>${escapeHtml(branchName)}</strong></div>` : ''}${serviceType ? `<div>${escapeHtml(serviceType.name)}</div>` : ''}<div>Job card ${escapeHtml(card.job_card_no)}</div></div>
    </div>
    <div class="head">
      <div><div class="muted">Customer</div><div><strong>${escapeHtml(card.customer_name)}</strong></div>${card.customer_phone ? `<div>${escapeHtml(card.customer_phone)}</div>` : ''}</div>
      <div style="text-align:right">${item ? `<div class="muted">Vehicle / unit</div><div>${escapeHtml(item)}</div>` : ''}<div class="muted" style="margin-top:2mm">Expected delivery</div><div><strong>${escapeHtml(formatDateTime(q.expected_delivery_at))}</strong></div></div>
    </div>
    <div className="w-full overflow-x-auto">
      <table><thead><tr><th></th><th>Description</th><th class="r">Qty / h</th><th class="r">Rate</th><th class="r">GST</th><th class="r">Amount</th><th class="r">GST amt</th><th class="r">Total</th></tr></thead><tbody>${rows}</tbody></table>
    </div>
    <div className="w-full overflow-x-auto">
      <table class="totals"><tbody>
        <tr><td>Spares</td><td class="r">${rupees(totals.spares)}</td></tr>
        <tr><td>Labour</td><td class="r">${rupees(totals.labour)}</td></tr>
        ${gstRows}
        <tr class="grand"><td>Total</td><td class="r">${rupees(totals.total)}</td></tr>
      </tbody></table>
    </div>
    ${q.notes ? `<p>${escapeHtml(q.notes)}</p>` : ''}
    <p class="muted">Please approve or decline each problem. Work starts only on approved problems; declined problems are noted as advised work.</p>
    <div class="sign"><div>Customer signature &amp; date</div><div>For ${escapeHtml(branchName ?? 'the service centre')}</div></div>
  </body></html>`;
  const frame = document.createElement('iframe');
  frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0';
  document.body.appendChild(frame);
  const doc = frame.contentDocument!;
  doc.open();
  doc.write(html);
  doc.close();
  frame.contentWindow!.focus();
  frame.contentWindow!.print();
  setTimeout(() => frame.remove(), 60000);
}
