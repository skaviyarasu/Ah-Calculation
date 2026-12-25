import { describe, expect, it } from 'vitest';
import { issueBlocker, partsText, phaseBlocker, problemReadiness, scheduleBlocker, suggestedDelivery } from '../../src/lib/vehicleService/index.ts';
import type { JobCard, JobCardBundle, Problem, ShopCalendar, ShopHours } from '../../src/lib/vehicleService/index.ts';

// KAN-241: spares checked before the quotation, "not available", hours required to plan.
// India Standard Time is UTC+5:30. 7 Dec 2026 is a Monday.
const ist = (local: string) => new Date(`${local}+05:30`).toISOString();
const monSat: ShopHours[] = [1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, opens: '09:00:00', closes: '18:00:00', break_start: null, break_end: null }));
const cal: ShopCalendar = { id: 'default', branch_id: null, time_zone: 'Asia/Kolkata', hours: monSat, holidays: [] };
const now = Date.parse(ist('2026-12-07T10:00'));

const problem = (over: Partial<Problem> = {}): Problem =>
  ({
    id: 'p1', job_card_id: 'jc', description: 'Battery weak', status: 'open', approval: 'approved', estimated_hours: 2, problem_type_id: null,
    needs_analysis: false, analysis_done_at: null, spares_state: 'in_hand', spares_eta: null, outsourced: false, outsource_vendor_id: null,
    outsource_sent_at: null, outsource_due_at: null, outsource_returned_at: null, planned_start_at: null, ...over,
  }) as Problem;
const card = (over: Partial<JobCard> = {}): JobCard => ({ id: 'jc', status: 'open', phase: 'quotation', ...over }) as JobCard;
const advisor = { canManageJobCards: true } as never;
const opts = { now, calendar: cal, problemTypes: [], vendors: [] };

describe('spares not available', () => {
  it('is its own readiness state and blocks the slot', () => {
    expect(problemReadiness(problem({ spares_state: 'not_available' }))).toBe('spares_not_available');
    expect(scheduleBlocker(problem({ spares_state: 'not_available' }))).toMatch(/not available/);
  });
});

describe('hours are required to plan', () => {
  it('refuses a slot without hours', () => {
    expect(scheduleBlocker(problem({ estimated_hours: null }))).toBe('Enter the hours first.');
    expect(scheduleBlocker(problem())).toBeNull();
  });
});

describe('quotation needs every spares check', () => {
  it('refuses to issue while a problem is not checked', () => {
    const b = { card: card(), quoteLines: [{}], problems: [problem({ problem_type_id: 't', spares_state: 'not_checked' }), problem({ id: 'p2', problem_type_id: 't' })] } as unknown as JobCardBundle;
    expect(issueBlocker(b, advisor, ist('2026-12-09T18:00'))).toBe('Check the spares of every problem first (1 not checked).');
    const ok = { ...b, problems: [problem({ problem_type_id: 't', spares_state: 'to_order' })] } as JobCardBundle;
    expect(issueBlocker(ok, advisor, ist('2026-12-09T18:00'))).toBeNull();
  });
});

describe('suggested delivery date', () => {
  it('is unknown while spares are not checked', () => {
    expect(suggestedDelivery([problem({ spares_state: 'not_checked' })], opts)).toBeNull();
  });
  it('starts when the last part arrives and adds every quoted problem’s hours in working time', () => {
    const ps = [
      problem({ spares_state: 'to_order', spares_eta: ist('2026-12-08T17:00') }),
      problem({ id: 'p2', estimated_hours: 1 }),
      problem({ id: 'p3', approval: 'declined', estimated_hours: 9 }),
      problem({ id: 'p4', spares_state: 'not_available', estimated_hours: 9 }),
    ];
    // Tue 17:00 + 3 h: 1 h on Tuesday, 2 h on Wednesday.
    expect(new Date(suggestedDelivery(ps, opts) as number).toISOString()).toBe(ist('2026-12-09T11:00'));
  });
  it('waits for outside work by the vendor’s usual days', () => {
    const ps = [problem({ outsourced: true, outsource_vendor_id: 'v1', estimated_hours: 1 })];
    const at = suggestedDelivery(ps, { ...opts, vendors: [{ id: 'v1', usual_days: 2 }] });
    expect(new Date(at as number).toISOString()).toBe(ist('2026-12-09T11:00'));
  });
});

describe('parts text on the quotation', () => {
  const fmt = (iso: string) => iso.slice(0, 10);
  it('tells the customer what to expect', () => {
    expect(partsText({ spares_state: 'in_hand' }, fmt)).toBe('Parts in stock / none needed');
    expect(partsText({ spares_state: 'to_order', spares_eta: '2026-12-28T04:30:00.000Z' }, fmt)).toBe('Parts arrive 2026-12-28');
    expect(partsText({ spares_state: 'not_available', outsourced: true }, fmt)).toBe('Parts not available · part of the work is done outside');
    expect(partsText({}, fmt)).toBeNull();
  });
});

describe('manual Next out of Planning', () => {
  it('waits until every approved problem has a slot', () => {
    const b = { card: card({ phase: 'planning' }), checks: [], problems: [problem(), problem({ id: 'p2', planned_start_at: ist('2026-12-08T10:00') }), problem({ id: 'p3', approval: 'declined' })] } as unknown as JobCardBundle;
    expect(phaseBlocker(b, advisor)).toBe('Plan every approved problem first (1 without a technician and slot).');
    const done = { ...b, problems: [problem({ planned_start_at: ist('2026-12-08T10:00') })] } as JobCardBundle;
    expect(phaseBlocker(done, advisor)).toBeNull();
  });
});
