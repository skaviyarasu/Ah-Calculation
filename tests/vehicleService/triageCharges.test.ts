import { describe, expect, it } from 'vitest';
import {
  analysisPending,
  analysisState,
  canEditCharges,
  chargeTotals,
  decideBlocker,
  deviationFigures,
  deviationSubject,
  issueBlocker,
  quoteVsActual,
} from '../../src/lib/vehicleService/index.ts';
import type { JobCard, JobCardBundle, Labour, Problem, Quotation, Spare, VehicleServiceAccess } from '../../src/lib/vehicleService/index.ts';

const access = (over: Partial<VehicleServiceAccess> = {}) =>
  ({ canManageJobCards: false, canRecordCharges: false, canView: true, canManageSetup: false, isAdmin: false, ...over }) as VehicleServiceAccess;
const problem = (id: string, over: Partial<Problem> = {}): Problem =>
  ({ id, job_card_id: 'jc', description: id, approval: 'approved', approval_quotation_id: 'q1', needs_analysis: false, analysis_started_at: null, analysis_done_at: null, problem_type_id: 'pt', ...over }) as Problem;
const spare = (problem_id: string, quantity: number, unit_price: number, gst_pct: number): Spare =>
  ({ id: `${problem_id}-${unit_price}`, job_card_id: 'jc', problem_id, description: 's', part_no: null, quantity, unit_price, gst_pct, item_id: null, location_id: null, inventory_transaction_id: null }) as Spare;
const labour = (problem_id: string, amount: number, gst_pct: number): Labour => ({ id: `${problem_id}-l${amount}`, job_card_id: 'jc', problem_id, description: 'l', hours: null, amount, gst_pct });
const quotation = (lines: Array<[string, number, number]>): Quotation =>
  ({
    id: 'q1',
    version: 1,
    problems: [{ id: 'p1', description: 'p1' }, { id: 'p2', description: 'p2' }],
    lines: lines.map(([problem_id, amount, gst_amount]) => ({ problem_id, kind: 'spare', description: 'x', part_no: null, quantity: 1, unit_price: amount, gst_pct: 18, amount, gst_amount })),
  }) as Quotation;

describe('triage before quoting', () => {
  it('tracks the analysis state', () => {
    expect(analysisState(problem('p'))).toBe('not_needed');
    expect(analysisState(problem('p', { needs_analysis: true }))).toBe('to_start');
    expect(analysisState(problem('p', { needs_analysis: true, analysis_started_at: 'x' }))).toBe('running');
    expect(analysisState(problem('p', { needs_analysis: true, analysis_started_at: 'x', analysis_done_at: 'y' }))).toBe('done');
    expect(analysisPending(problem('p', { needs_analysis: true, analysis_started_at: 'x' }))).toBe(true);
  });
  it('blocks issuing and approving until the analysis is finished', () => {
    const card = { id: 'jc', status: 'open', phase: 'quotation' } as JobCard;
    const waiting = problem('p1', { needs_analysis: true });
    const bundle = { card, problems: [waiting], quoteLines: [{}], quotations: [] } as unknown as JobCardBundle;
    expect(issueBlocker(bundle, access({ canManageJobCards: true }), 'x')).toMatch(/1 waiting/);
    const later = { card: { ...card, phase: 'in_service' }, quotations: [] } as unknown as JobCardBundle;
    expect(decideBlocker(later, waiting, access({ canManageJobCards: true }))).toMatch(/analysis/);
    expect(decideBlocker(later, problem('p2'), access({ canManageJobCards: true }))).toBeNull();
  });
});

describe('charges during the work', () => {
  it('lets the advisor or Accounts charge while open past quotation, Accounts after completion', () => {
    const advisor = access({ canManageJobCards: true });
    const accounts = access({ canRecordCharges: true });
    expect(canEditCharges('open', advisor, 'in_service')).toBe(true);
    expect(canEditCharges('open', accounts, 'planning')).toBe(true);
    expect(canEditCharges('open', advisor, 'quotation')).toBe(false);
    expect(canEditCharges('open', advisor)).toBe(false);
    expect(canEditCharges('completed', advisor, 'in_service')).toBe(false);
    expect(canEditCharges('completed', accounts)).toBe(true);
    expect(canEditCharges('closed', accounts, 'in_service')).toBe(false);
  });
  it('adds GST per line like the database', () => {
    const t = chargeTotals([spare('p1', 2, 450.5, 28)], [labour('p1', 600, 18)]);
    expect(t.byProblem.get('p1')).toEqual({ problemId: 'p1', spares: 901, labour: 600, total: 1501, gst: 360.28, grandTotal: 1861.28 });
    expect(t).toMatchObject({ gst: 360.28, grandTotal: 1861.28 });
  });
});

describe('quote vs actual', () => {
  const bundle = (spares: Spare[]) =>
    ({
      problems: [problem('p1'), problem('p2'), problem('p3', { approval: 'declined' }), problem('p4', { approval_quotation_id: null })],
      quotations: [quotation([['p1', 1000, 180], ['p2', 500, 90]])],
      spares,
      labour: [],
    }) as unknown as JobCardBundle;

  it('compares actual charges incl. GST with the quote per approved problem', () => {
    const r = quoteVsActual(bundle([spare('p1', 1, 1000, 18), spare('p2', 1, 600, 18)]), 10);
    expect(r.rows.map((x) => [x.problemId, x.quoted, x.actual, x.difference, x.over])).toEqual([
      ['p1', 1180, 1180, 0, false],
      ['p2', 590, 708, 118, true],
      ['p4', null, 0, null, false],
    ]);
    expect(r).toMatchObject({ quoted: 1770, actual: 1888, difference: 118 });
  });
  it('allows the tolerance before it is over the quote', () => {
    const r = quoteVsActual(bundle([spare('p2', 1, 545, 18)]), 10);
    expect(r.rows.find((x) => x.problemId === 'p2')).toMatchObject({ actual: 643.1, over: false });
  });
});

describe('new deviation kinds', () => {
  it('shows a quote deviation in rupees and an analysis deviation in time', () => {
    const fmt = (m: number) => `${m} min`;
    expect(deviationFigures({ kind: 'quote', planned_minutes: 0, actual_minutes: 0, over_minutes: 0, planned_amount: 590, actual_amount: 708 }, fmt)).toEqual({
      planned: '₹590.00',
      actual: '₹708.00',
      over: '₹118.00',
    });
    expect(deviationFigures({ kind: 'analysis', planned_minutes: 60, actual_minutes: 90, over_minutes: 30 }, fmt)).toEqual({ planned: '60 min', actual: '90 min', over: '30 min' });
    expect(deviationSubject({ kind: 'quote', stage_id: null, problem_id: 'p1', phase: null }, () => '', (id) => `#${id}`)).toBe('#p1');
  });
});
