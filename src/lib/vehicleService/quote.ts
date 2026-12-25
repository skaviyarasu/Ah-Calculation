/**
 * Quotation and customer approval (KAN-91, TPS: only approved work is released, against a firm promise).
 * Mirrors vs_issue_quotation / vs_decide_problem / vs_confirm_quotation so the screens explain what is
 * missing before the call. Money in rupees, rounded to paise like the database.
 */
import { chargeTotals, formatMoney } from './totals.ts';
import { untypedProblems } from './phase.ts';
import type { ContactChannel, JobCardBundle, Problem, ProblemApproval, ProblemType, ProblemTypeSpare, Quotation, QuoteLine, QuoteLineKind, ServiceType, VehicleServiceAccess } from './types.ts';

export const APPROVAL_LABEL: Record<ProblemApproval, string> = {
  pending: 'Awaiting decision',
  approved: 'Approved',
  declined: 'Declined – advised',
};

export const QUOTE_KIND_LABEL: Record<QuoteLineKind, string> = { spare: 'Spare', labour: 'Labour' };

export const DEFAULT_GST_PCT = 18;

/** Round to paise. */
export const paise = (n: number): number => Math.round((n + Number.EPSILON) * 100) / 100;

export interface LineMoney {
  amount: number;
  gst: number;
  total: number;
}

export function lineMoney(line: Pick<QuoteLine, 'quantity' | 'unit_price' | 'gst_pct'>): LineMoney {
  const amount = paise(Number(line.quantity) * Number(line.unit_price));
  const gst = paise((amount * Number(line.gst_pct)) / 100);
  return { amount, gst, total: paise(amount + gst) };
}

export interface QuoteTotals {
  spares: number;
  labour: number;
  subtotal: number;
  gst: number;
  total: number;
  /** GST per rate, for the printed summary: rate → { taxable, gst }. */
  byRate: Array<{ rate: number; taxable: number; gst: number }>;
}

/** Totals of lines, optionally only those of some problems (e.g. the approved ones). */
export function quoteTotals(lines: Array<Pick<QuoteLine, 'problem_id' | 'kind' | 'quantity' | 'unit_price' | 'gst_pct'>>, problemIds?: Set<string>): QuoteTotals {
  const rates = new Map<number, { taxable: number; gst: number }>();
  let spares = 0;
  let labour = 0;
  let gst = 0;
  for (const l of lines) {
    if (problemIds && !problemIds.has(l.problem_id)) continue;
    const m = lineMoney(l);
    if (l.kind === 'spare') spares += m.amount;
    else labour += m.amount;
    gst += m.gst;
    const r = rates.get(Number(l.gst_pct)) ?? { taxable: 0, gst: 0 };
    rates.set(Number(l.gst_pct), { taxable: paise(r.taxable + m.amount), gst: paise(r.gst + m.gst) });
  }
  const subtotal = paise(spares + labour);
  return {
    spares: paise(spares),
    labour: paise(labour),
    subtotal,
    gst: paise(gst),
    total: paise(subtotal + gst),
    byRate: [...rates.entries()].sort(([a], [b]) => a - b).map(([rate, v]) => ({ rate, ...v })),
  };
}

/**
 * The labour line's quantity and unit price for a problem: the problem type's fixed labour charge
 * (1 × charge, KAN-122) when it has one, otherwise estimated (or standard) hours × the service type's rate.
 */
export function labourPricing(
  problem: Pick<Problem, 'estimated_hours'>,
  problemType: Pick<ProblemType, 'standard_hours' | 'labour_charge'> | null,
  serviceType: Pick<ServiceType, 'labour_rate'> | null,
): { quantity: number; unit_price: number | null } | null {
  if (problemType?.labour_charge != null) return { quantity: 1, unit_price: Number(problemType.labour_charge) };
  const hours = problem.estimated_hours ?? problemType?.standard_hours ?? null;
  if (!hours || hours <= 0) return null;
  return { quantity: Number(hours), unit_price: serviceType?.labour_rate == null ? null : Number(serviceType.labour_rate) };
}

/** Lines to add for a problem from the catalog: the problem type's standard spares and labour (fixed charge, or hours × rate). */
export function standardLines(
  problem: Pick<Problem, 'id' | 'job_card_id' | 'estimated_hours' | 'problem_type_id'>,
  problemType: Pick<ProblemType, 'id' | 'name' | 'standard_hours' | 'labour_charge'> | null,
  spares: ProblemTypeSpare[],
  serviceType: (Pick<ServiceType, 'labour_rate' | 'labour_gst_pct'> & { spares_at_repair?: boolean }) | null,
): Array<Pick<QuoteLine, 'job_card_id' | 'problem_id' | 'kind' | 'description' | 'part_no' | 'quantity' | 'unit_price' | 'gst_pct' | 'sort_order'>> {
  const out: ReturnType<typeof standardLines> = [];
  // KAN-123: with spares at repair the customer approves labour; spares are fitted from the price list and billed after.
  if (problemType && !serviceType?.spares_at_repair) {
    spares
      .filter((s) => s.problem_type_id === problemType.id)
      .sort((a, b) => a.sort_order - b.sort_order)
      .forEach((s, i) =>
        out.push({ job_card_id: problem.job_card_id, problem_id: problem.id, kind: 'spare', description: s.description, part_no: s.part_no, quantity: Number(s.quantity), unit_price: Number(s.unit_price), gst_pct: Number(s.gst_pct), sort_order: (i + 1) * 10 }),
      );
  }
  const labour = labourPricing(problem, problemType, serviceType);
  if (labour) {
    out.push({
      job_card_id: problem.job_card_id,
      problem_id: problem.id,
      kind: 'labour',
      description: problemType ? `Labour – ${problemType.name}` : 'Labour',
      part_no: null,
      quantity: labour.quantity,
      unit_price: labour.unit_price ?? 0,
      gst_pct: Number(serviceType?.labour_gst_pct ?? DEFAULT_GST_PCT),
      sort_order: 1000,
    });
  }
  return out;
}

export const latestQuotation = (quotations: Quotation[]): Quotation | null => quotations.reduce<Quotation | null>((a, q) => (!a || q.version > a.version ? q : a), null);

/** The lines changed since the latest version was issued (so a new version is needed before the customer decides). */
export function quoteChangedSinceIssue(bundle: Pick<JobCardBundle, 'quoteLines' | 'quotations' | 'problems'>): boolean {
  const q = latestQuotation(bundle.quotations);
  if (!q) return bundle.quoteLines.length > 0;
  if (bundle.problems.some((p) => !q.problems.some((x) => x.id === p.id))) return true;
  const key = (l: { problem_id: string; kind: string; description: string; part_no: string | null; quantity: number; unit_price: number; gst_pct: number }) =>
    [l.problem_id, l.kind, l.description.trim(), l.part_no ?? '', Number(l.quantity).toFixed(2), Number(l.unit_price).toFixed(2), Number(l.gst_pct).toFixed(2)].join('|');
  const issued = q.lines.map(key).sort().join('\n');
  const now = bundle.quoteLines.map(key).sort().join('\n');
  return issued !== now;
}

/** Lines can be prepared while the card is open and in inspection or quotation. */
export const canEditQuote = (bundle: Pick<JobCardBundle, 'card'>, access: VehicleServiceAccess): boolean =>
  access.canManageJobCards && bundle.card.status === 'open' && (bundle.card.phase === 'inspection' || bundle.card.phase === 'quotation');

/** Why a quotation can't be issued now (null = it can). */
export function issueBlocker(bundle: Pick<JobCardBundle, 'card' | 'quoteLines'> & Partial<Pick<JobCardBundle, 'problems'>>, access: VehicleServiceAccess, expectedAt: string | null): string | null {
  if (!access.canManageJobCards) return 'Only a service advisor can issue a quotation.';
  if (bundle.card.status !== 'open' || bundle.card.phase !== 'quotation') return 'Move the job card to the quotation phase first.';
  const untyped = untypedProblems(bundle.problems ?? []);
  if (untyped > 0) return `Give every problem a problem type first (${untyped} without a type).`;
  const waiting = (bundle.problems ?? []).filter(analysisPending).length;
  if (waiting > 0) return `Finish the analysis of every problem that needs one first (${waiting} waiting).`;
  // KAN-241: know the parts before the promise (mirrors vs_issue_quotation).
  const unchecked = (bundle.problems ?? []).filter((p) => p.spares_state === 'not_checked').length;
  if (unchecked > 0) return `Check the spares of every problem first (${unchecked} not checked).`;
  if (bundle.quoteLines.length === 0) return 'Add at least one line first.';
  if (!expectedAt) return 'Enter the expected delivery date and time.';
  return null;
}

/** Why the customer's decision on a problem can't be recorded now (null = it can). */
export function decideBlocker(bundle: Pick<JobCardBundle, 'card' | 'quotations'>, problem: Pick<Problem, 'id'> & Partial<Pick<Problem, 'needs_analysis' | 'analysis_done_at'>>, access: VehicleServiceAccess): string | null {
  if (!access.canManageJobCards) return 'Only a service advisor can record the customer’s decision.';
  if (bundle.card.status !== 'open') return 'The job card is not open.';
  if (bundle.card.phase === 'inspection') return 'Issue a quotation first.';
  if (bundle.card.phase === 'quotation') {
    const q = latestQuotation(bundle.quotations);
    if (!q) return 'Issue a quotation first.';
    if (!q.problems.some((x) => x.id === problem.id)) return 'Not on the latest quotation; issue a new version first.';
  }
  if (analysisPending(problem)) return 'Finish the analysis first.';
  return null;
}

/** Why the approval can't be confirmed with a firm promise yet (null = it can). */
export function confirmBlocker(bundle: Pick<JobCardBundle, 'card' | 'problems' | 'quotations'>, access: VehicleServiceAccess, firmAt: string | null): string | null {
  if (!access.canManageJobCards) return 'Only a service advisor can confirm the quotation.';
  if (bundle.card.status !== 'open' || bundle.card.phase !== 'quotation') return 'The job card must be in the quotation phase.';
  const q = latestQuotation(bundle.quotations);
  if (!q) return 'Issue a quotation first.';
  if (bundle.problems.some((p) => !q.problems.some((x) => x.id === p.id))) return 'Some problems are not on the latest quotation; issue a new version first.';
  const untyped = untypedProblems(bundle.problems);
  if (untyped > 0) return `Give every problem a problem type first (${untyped} without a type).`;
  const pending = bundle.problems.filter((p) => p.approval === 'pending').length;
  if (pending > 0) return `Record the customer’s decision on every problem first (${pending} awaiting).`;
  if (!bundle.problems.some((p) => p.approval === 'approved')) return 'The customer approved no problem; nothing to plan.';
  if (!firmAt) return 'Enter the firm delivery date and time agreed with the customer.';
  return null;
}

/** Problems found after the quotation phase that still need the customer's decision. */
export const awaitingDecision = (bundle: Pick<JobCardBundle, 'card' | 'problems'>): Problem[] =>
  bundle.card.status === 'open' && bundle.card.phase !== 'inspection' && bundle.card.phase !== 'quotation' ? bundle.problems.filter((p) => p.approval === 'pending') : [];

/**
 * KAN-124: the customer has been asked to decide: a quotation was issued, or the card is past the quotation
 * phase (problems found later are approved there). Before that, "Awaiting decision" would only confuse.
 */
export const decisionAsked = (bundle: Pick<JobCardBundle, 'card' | 'quotations'>): boolean =>
  bundle.card.phase !== 'inspection' && (bundle.card.phase !== 'quotation' || bundle.quotations.length > 0);

/** KAN-124: show a problem's approval pill only once a decision was asked for (or recorded). */
export const showApproval = (problem: Pick<Problem, 'approval'>, bundle: Pick<JobCardBundle, 'card' | 'quotations'>): boolean =>
  problem.approval !== 'pending' || decisionAsked(bundle);

export const APPROVAL_VIA_OPTIONS: ContactChannel[] =['in_person', 'phone', 'whatsapp', 'sms', 'email'];

/** "₹1,234.50" (Indian grouping). */
export const rupees = (n: number): string => `₹${formatMoney(Number(n))}`;

// ---------------------------------------------------------------------------------------------
// KAN-103: triage before quoting, quote vs actual

/** The problem needs an analysis that isn't finished, so it can't be quoted or approved yet. */
export const analysisPending = (p: Partial<Pick<Problem, 'needs_analysis' | 'analysis_done_at'>>): boolean => Boolean(p.needs_analysis) && !p.analysis_done_at;

export type AnalysisState = 'not_needed' | 'to_start' | 'running' | 'done';
export const analysisState = (p: Pick<Problem, 'needs_analysis' | 'analysis_started_at' | 'analysis_done_at'>): AnalysisState =>
  !p.needs_analysis ? 'not_needed' : p.analysis_done_at ? 'done' : p.analysis_started_at ? 'running' : 'to_start';

export const ANALYSIS_LABEL: Record<AnalysisState, string> = {
  not_needed: 'No analysis',
  to_start: 'Analysis to do',
  running: 'Analysis running',
  done: 'Analysed',
};

export interface QuoteVsActualRow {
  problemId: string;
  /** Quoted total incl. GST on the quotation the problem was approved on; null = not quoted. */
  quoted: number | null;
  /** Actual charges incl. GST. */
  actual: number;
  /** actual − quoted (null when not quoted). */
  difference: number | null;
  /** Over the quote by more than the tolerance: a 'quote' deviation (same rule as the database). */
  over: boolean;
}

/** Quote vs actual per approved problem and in total (incl. GST). */
export function quoteVsActual(
  bundle: Pick<JobCardBundle, 'problems' | 'quotations' | 'spares' | 'labour'>,
  tolerancePct = 0,
): { rows: QuoteVsActualRow[]; quoted: number; actual: number; difference: number } {
  // KAN-123: spares fitted from the price list at repair are covered by the spares limit, not the quote.
  const charges = chargeTotals(bundle.spares.filter((s) => !s.price_list_id), bundle.labour);
  const factor = 1 + tolerancePct / 100;
  const rows: QuoteVsActualRow[] = [];
  for (const p of bundle.problems) {
    if (p.approval !== 'approved') continue;
    const q = bundle.quotations.find((x) => x.id === p.approval_quotation_id);
    const onQuote = q?.problems.some((x) => x.id === p.id) ?? false;
    const quoted = q && onQuote ? paise(q.lines.filter((l) => l.problem_id === p.id).reduce((s, l) => s + Number(l.amount) + Number(l.gst_amount), 0)) : null;
    const actual = charges.byProblem.get(p.id)?.grandTotal ?? 0;
    rows.push({ problemId: p.id, quoted, actual, difference: quoted === null ? null : paise(actual - quoted), over: quoted !== null && actual > paise(quoted * factor) });
  }
  const quoted = paise(rows.reduce((s, r) => s + (r.quoted ?? 0), 0));
  const actual = paise(rows.reduce((s, r) => s + r.actual, 0));
  return { rows, quoted, actual, difference: paise(actual - quoted) };
}
