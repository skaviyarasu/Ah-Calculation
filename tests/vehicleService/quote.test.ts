import { describe, expect, it } from 'vitest';
import {
  awaitingDecision,
  baselinePromise,
  cardMeasure,
  confirmBlocker,
  currentExpected,
  decideBlocker,
  deliveryInfo,
  issueBlocker,
  lineMoney,
  quoteChangedSinceIssue,
  quoteTotals,
  rupees,
  standardLines,
  labourPricing,
  problemTypesFor,
  fitsUnitKind,
  componentLabel,
  decisionAsked,
  showApproval,
} from '../../src/lib/vehicleService/index.ts';
import type { JobCard, JobCardBundle, Problem, ProblemApproval, Quotation, QuoteLine, VehicleServiceAccess } from '../../src/lib/vehicleService/index.ts';

const advisor = { canManageJobCards: true, canRecordCharges: false, canView: true, canManageSetup: false, isAdmin: false } as VehicleServiceAccess;
const line = (problem_id: string, kind: QuoteLine['kind'], quantity: number, unit_price: number, gst_pct: number, description = 'x'): QuoteLine => ({
  id: `${problem_id}-${description}-${quantity}`,
  job_card_id: 'jc',
  problem_id,
  kind,
  description,
  part_no: null,
  quantity,
  unit_price,
  gst_pct,
  amount: Math.round(quantity * unit_price * 100) / 100,
  sort_order: 0,
});
const problem = (id: string, approval: ProblemApproval = 'pending'): Problem =>
  ({ id, job_card_id: 'jc', description: id, approval, estimated_hours: null, problem_type_id: 'pt' }) as Problem;
const card = (over: Partial<JobCard> = {}) => ({ id: 'jc', status: 'open', phase: 'quotation', ...over }) as JobCard;
const quotation = (problems: string[], lines: QuoteLine[] = [], version = 1): Quotation => ({
  id: `q${version}`,
  job_card_id: 'jc',
  version,
  quote_no: `QT-VS-2026-0001${version > 1 ? `/${version}` : ''}`,
  expected_delivery_at: '2026-12-13T11:30:00Z',
  notes: null,
  problems: problems.map((id) => ({ id, description: id })),
  lines: lines.map(({ problem_id, kind, description, part_no, quantity, unit_price, gst_pct, amount }) => ({ problem_id, kind, description, part_no, quantity, unit_price, gst_pct, amount, gst_amount: 0 })),
  subtotal: 0,
  gst_total: 0,
  total: 0,
  issued_at: '2026-12-11T05:00:00Z',
});

describe('quote money', () => {
  it('rounds each line to paise and adds GST per line (same as the database)', () => {
    expect(lineMoney({ quantity: 2, unit_price: 450.5, gst_pct: 28 })).toEqual({ amount: 901, gst: 252.28, total: 1153.28 });
    expect(lineMoney({ quantity: 1.5, unit_price: 400, gst_pct: 18 })).toEqual({ amount: 600, gst: 108, total: 708 });
  });
  it('totals spares, labour and GST by rate, optionally only for some problems', () => {
    const lines = [line('p1', 'spare', 2, 450.5, 28), line('p1', 'labour', 1.5, 400, 18), line('p2', 'spare', 1, 5000, 28)];
    const all = quoteTotals(lines);
    expect(all).toMatchObject({ spares: 5901, labour: 600, subtotal: 6501, gst: 1760.28, total: 8261.28 });
    expect(all.byRate).toEqual([
      { rate: 18, taxable: 600, gst: 108 },
      { rate: 28, taxable: 5901, gst: 1652.28 },
    ]);
    expect(quoteTotals(lines, new Set(['p1']))).toMatchObject({ subtotal: 1501, gst: 360.28, total: 1861.28 });
    expect(rupees(8261.28)).toBe('₹8,261.28');
  });
});

describe('standard lines from the catalog', () => {
  const spares = [
    { id: 's2', problem_type_id: 'pt', description: 'Brake fluid', part_no: null, quantity: 1, unit_price: 300, gst_pct: 18, sort_order: 20 },
    { id: 's1', problem_type_id: 'pt', description: 'Brake pads', part_no: 'BP-1', quantity: 2, unit_price: 450, gst_pct: 28, sort_order: 10 },
    { id: 'sx', problem_type_id: 'other', description: 'Other', part_no: null, quantity: 1, unit_price: 1, gst_pct: 18, sort_order: 10 },
  ];
  it('copies the type’s spares in order and adds labour = hours × rate', () => {
    const lines = standardLines({ id: 'p1', job_card_id: 'jc', estimated_hours: 1.5, problem_type_id: 'pt' }, { id: 'pt', name: 'Brakes', standard_hours: 2, labour_charge: null }, spares, { labour_rate: 400, labour_gst_pct: 18 });
    expect(lines.map((l) => [l.kind, l.description, l.quantity, l.unit_price, l.gst_pct])).toEqual([
      ['spare', 'Brake pads', 2, 450, 28],
      ['spare', 'Brake fluid', 1, 300, 18],
      ['labour', 'Labour – Brakes', 1.5, 400, 18],
    ]);
  });
  it('uses standard hours when the problem has no estimate, and no labour without hours', () => {
    expect(standardLines({ id: 'p1', job_card_id: 'jc', estimated_hours: null, problem_type_id: 'pt' }, { id: 'pt', name: 'Brakes', standard_hours: 2, labour_charge: null }, [], null)).toEqual([
      expect.objectContaining({ kind: 'labour', quantity: 2, unit_price: 0, gst_pct: 18 }),
    ]);
    expect(standardLines({ id: 'p1', job_card_id: 'jc', estimated_hours: null, problem_type_id: null }, null, spares, null)).toEqual([]);
  });
});

describe('electronics components (KAN-122)', () => {
  it('prices labour from the problem type\u2019s fixed charge when it has one', () => {
    expect(labourPricing({ estimated_hours: 3 }, { standard_hours: 2, labour_charge: 450 }, { labour_rate: 400 })).toEqual({ quantity: 1, unit_price: 450 });
    const lines = standardLines({ id: 'p1', job_card_id: 'jc', estimated_hours: 3, problem_type_id: 'pt' }, { id: 'pt', name: 'Charger - no output', standard_hours: 2, labour_charge: 450 }, [], { labour_rate: 400, labour_gst_pct: 18 });
    expect(lines).toEqual([expect.objectContaining({ kind: 'labour', quantity: 1, unit_price: 450, gst_pct: 18 })]);
  });
  it('falls back to hours \u00d7 rate, and to no labour without hours or charge', () => {
    expect(labourPricing({ estimated_hours: null }, { standard_hours: 2, labour_charge: null }, { labour_rate: 400 })).toEqual({ quantity: 2, unit_price: 400 });
    expect(labourPricing({ estimated_hours: null }, { standard_hours: 2, labour_charge: null }, { labour_rate: null })).toEqual({ quantity: 2, unit_price: null });
    expect(labourPricing({ estimated_hours: null }, null, { labour_rate: 400 })).toBeNull();
  });
  it('offers a job card only its service type\u2019s problem types for its unit\u2019s kind or for every kind', () => {
    const types = [
      { id: 'c', service_type_id: 'es', unit_kind: 'charger' as const },
      { id: 'm', service_type_id: 'es', unit_kind: 'motor' as const },
      { id: 'a', service_type_id: 'es', unit_kind: null },
      { id: 'v', service_type_id: 'vs', unit_kind: null },
    ];
    expect(problemTypesFor(types, 'es', 'charger').map((t) => t.id)).toEqual(['c', 'a']);
    expect(problemTypesFor(types, 'es', null).map((t) => t.id)).toEqual(['a']);
    expect(fitsUnitKind({ unit_kind: null }, 'motor')).toBe(true);
    expect(componentLabel('charger')).toBe('Charger');
    expect(componentLabel(null)).toBe('All components');
  });
});

describe('quotation steps', () => {
  const bundle = (over: Partial<JobCardBundle> = {}) =>
    ({ card: card(), problems: [problem('p1'), problem('p2')], quoteLines: [line('p1', 'spare', 1, 100, 18)], quotations: [], ...over }) as JobCardBundle;

  it('issues only in the quotation phase, with lines and an expected date', () => {
    expect(issueBlocker(bundle({ card: card({ phase: 'inspection' }) }), advisor, '2026-12-13T11:30:00Z')).toMatch(/quotation phase/);
    expect(issueBlocker(bundle({ quoteLines: [] }), advisor, '2026-12-13T11:30:00Z')).toMatch(/at least one line/);
    expect(issueBlocker(bundle(), advisor, null)).toMatch(/expected delivery/);
    expect(issueBlocker(bundle(), advisor, '2026-12-13T11:30:00Z')).toBeNull();
  });

  it('issues and confirms only when every problem has a problem type (KAN-113)', () => {
    const untyped = { ...problem('p2', 'approved'), problem_type_id: null };
    expect(issueBlocker(bundle({ problems: [problem('p1'), untyped] }), advisor, '2026-12-13T11:30:00Z')).toMatch(/1 without a type/);
    const q = [{ id: 'q1', version: 1, problems: [{ id: 'p1' }, { id: 'p2' }] }] as unknown as JobCardBundle['quotations'];
    expect(confirmBlocker(bundle({ quotations: q, problems: [problem('p1', 'approved'), untyped] }), advisor, 'x')).toMatch(/1 without a type/);
  });
  it('records decisions only for problems on the latest quotation (any problem after the quotation phase)', () => {
    expect(decideBlocker(bundle(), problem('p1'), advisor)).toMatch(/Issue a quotation/);
    const quoted = bundle({ quotations: [quotation(['p1'])] });
    expect(decideBlocker(quoted, problem('p1'), advisor)).toBeNull();
    expect(decideBlocker(quoted, problem('p2'), advisor)).toMatch(/new version/);
    expect(decideBlocker(bundle({ card: card({ phase: 'in_service' }) }), problem('p3'), advisor)).toBeNull();
  });
  it('confirms only when every problem is decided, one is approved and a firm date is given', () => {
    const q = [quotation(['p1', 'p2'])];
    expect(confirmBlocker(bundle({ quotations: q }), advisor, 'x')).toMatch(/2 awaiting/);
    expect(confirmBlocker(bundle({ quotations: q, problems: [problem('p1', 'declined'), problem('p2', 'declined')] }), advisor, 'x')).toMatch(/approved no problem/);
    expect(confirmBlocker(bundle({ quotations: q, problems: [problem('p1', 'approved'), problem('p2', 'declined')] }), advisor, null)).toMatch(/firm delivery/);
    expect(confirmBlocker(bundle({ quotations: q, problems: [problem('p1', 'approved'), problem('p2', 'declined')] }), advisor, '2026-12-13T11:30:00Z')).toBeNull();
    expect(confirmBlocker(bundle({ quotations: [quotation(['p1'])], problems: [problem('p1', 'approved'), problem('p2', 'declined')] }), advisor, 'x')).toMatch(/not on the latest/);
  });
  it('sees when the lines changed after issuing', () => {
    const lines = [line('p1', 'spare', 1, 100, 18)];
    expect(quoteChangedSinceIssue({ quoteLines: lines, quotations: [], problems: [problem('p1')] })).toBe(true);
    expect(quoteChangedSinceIssue({ quoteLines: lines, quotations: [quotation(['p1'], lines)], problems: [problem('p1')] })).toBe(false);
    expect(quoteChangedSinceIssue({ quoteLines: [line('p1', 'spare', 2, 100, 18)], quotations: [quotation(['p1'], lines)], problems: [problem('p1')] })).toBe(true);
    expect(quoteChangedSinceIssue({ quoteLines: lines, quotations: [quotation(['p1'], lines)], problems: [problem('p1'), problem('p2')] })).toBe(true);
  });
  it('lists problems found later that still need a decision', () => {
    expect(awaitingDecision({ card: card({ phase: 'in_service' }), problems: [problem('p1', 'approved'), problem('p9')] }).map((p) => p.id)).toEqual(['p9']);
    expect(awaitingDecision({ card: card(), problems: [problem('p9')] })).toEqual([]);
  });
});

describe('firm promise', () => {
  const dates = { expected_delivery_at: '2026-12-12T12:30:00Z', firm_delivery_at: '2026-12-13T11:30:00Z', revised_delivery_at: null, delivered_at: null };
  it('is the promise in force until revised, and the baseline for on-time', () => {
    expect(currentExpected(dates)).toBe('2026-12-13T11:30:00Z');
    expect(currentExpected({ ...dates, revised_delivery_at: '2026-12-14T06:30:00Z' })).toBe('2026-12-14T06:30:00Z');
    expect(baselinePromise(dates)).toBe('2026-12-13T11:30:00Z');
    expect(baselinePromise({ ...dates, firm_delivery_at: null })).toBe('2026-12-12T12:30:00Z');
  });
  it('counts on time against the firm promise, not the provisional one', () => {
    const delivered = { ...dates, delivered_at: '2026-12-13T10:30:00Z' };
    expect(deliveryInfo(delivered).state).toBe('on_time');
    expect(deliveryInfo(delivered).vsOriginal).toBe(-60);
    const m = cardMeasure({ card: { ...delivered, id: 'jc', received_at: '2026-12-11T04:30:00Z' } as JobCard, stageLogs: [], phaseLog: [] });
    expect(m.onTimeOriginal).toBe(true);
    expect(m.slipped).toBe(false);
    const moved = cardMeasure({ card: { ...delivered, revised_delivery_at: '2026-12-14T06:30:00Z', delivered_at: '2026-12-14T06:00:00Z', id: 'jc', received_at: '2026-12-11T04:30:00Z' } as JobCard, stageLogs: [], phaseLog: [] });
    expect(moved).toMatchObject({ onTimeOriginal: false, onTimeLatest: true, moved: true, slipped: true });
  });
});

describe('when the customer is asked to decide (KAN-124)', () => {
  const q = quotation(['p1']);
  it('not while the card is in inspection, even with draft lines', () => {
    expect(decisionAsked({ card: card({ phase: 'inspection' }), quotations: [] })).toBe(false);
    expect(showApproval(problem('p1'), { card: card({ phase: 'inspection' }), quotations: [] })).toBe(false);
  });
  it('in the quotation phase only once a quotation is issued', () => {
    expect(decisionAsked({ card: card(), quotations: [] })).toBe(false);
    expect(decisionAsked({ card: card(), quotations: [q] })).toBe(true);
    expect(showApproval(problem('p1'), { card: card(), quotations: [q] })).toBe(true);
  });
  it('past the quotation phase, for problems found later', () => {
    expect(decisionAsked({ card: card({ phase: 'in_service' }), quotations: [] })).toBe(true);
  });
  it('a recorded decision always shows', () => {
    expect(showApproval(problem('p1', 'declined'), { card: card({ phase: 'inspection' }), quotations: [] })).toBe(true);
  });
});
