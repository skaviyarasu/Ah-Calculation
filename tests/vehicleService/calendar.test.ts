import { describe, expect, it } from 'vitest';
import {
  andonState,
  calendarFor,
  cardMeasure,
  contactTrigger,
  isoWeekday,
  phaseTimes,
  weeklyMinutes,
  workingInstantBefore,
  workingMinutes,
  zonedInstant,
} from '../../src/lib/vehicleService/index.ts';
import type { BoardItem, JobCard, ShopCalendar, ShopHours } from '../../src/lib/vehicleService/index.ts';

// India Standard Time is UTC+5:30. 7 Dec 2026 is a Monday.
const ist = (local: string) => new Date(`${local}+05:30`).toISOString();
const monSat = (extra: Partial<ShopHours> = {}): ShopHours[] => [1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, opens: '09:00:00', closes: '18:00:00', break_start: null, break_end: null, ...extra }));
const cal = (over: Partial<ShopCalendar> = {}): ShopCalendar => ({ id: 'default', branch_id: null, time_zone: 'Asia/Kolkata', hours: monSat(), holidays: [], ...over });

describe('time zone helpers', () => {
  it('finds the instant of a local time and the weekday of a date', () => {
    expect(new Date(zonedInstant('2026-12-07', '09:00', 'Asia/Kolkata')).toISOString()).toBe('2026-12-07T03:30:00.000Z');
    expect(isoWeekday('2026-12-07')).toBe(1);
    expect(isoWeekday('2026-12-13')).toBe(7);
  });
});

describe('working minutes', () => {
  it('skips the night', () => {
    expect(workingMinutes(cal(), ist('2026-12-07T17:00'), ist('2026-12-08T10:00'))).toBe(120);
    expect(workingMinutes(cal(), ist('2026-12-07T19:00'), ist('2026-12-08T08:00'))).toBe(0);
  });
  it('skips a closed Sunday and counts a whole week', () => {
    expect(workingMinutes(cal(), ist('2026-12-12T17:00'), ist('2026-12-14T10:00'))).toBe(120);
    expect(workingMinutes(cal(), ist('2026-12-07T00:00'), ist('2026-12-14T00:00'))).toBe(6 * 540);
  });
  it('leaves out the break', () => {
    const c = cal({ hours: monSat({ break_start: '13:00:00', break_end: '14:00:00' }) });
    expect(workingMinutes(c, ist('2026-12-07T12:00'), ist('2026-12-07T15:00'))).toBe(120);
    expect(workingMinutes(c, ist('2026-12-07T13:30'), ist('2026-12-07T15:00'))).toBe(60);
  });
  it('skips holidays', () => {
    const c = cal({ holidays: [{ holiday: '2026-12-08', name: 'Test' }] });
    expect(workingMinutes(c, ist('2026-12-07T17:00'), ist('2026-12-09T10:00'))).toBe(120);
  });
  it('is 0 for a reversed range and clock time without a calendar', () => {
    expect(workingMinutes(cal(), ist('2026-12-08T10:00'), ist('2026-12-08T09:00'))).toBe(0);
    expect(workingMinutes(null, ist('2026-12-07T17:00'), ist('2026-12-08T10:00'))).toBe(17 * 60);
  });
});

describe('working instant before', () => {
  it('counts back over the night and a closed Sunday', () => {
    expect(new Date(workingInstantBefore(cal(), ist('2026-12-08T11:00'), 240) as number).toISOString()).toBe(ist('2026-12-07T16:00'));
    expect(new Date(workingInstantBefore(cal(), ist('2026-12-14T10:00'), 240) as number).toISOString()).toBe(ist('2026-12-12T15:00'));
  });
  it('treats a promise after closing as the end of the day', () => {
    expect(new Date(workingInstantBefore(cal(), ist('2026-12-07T20:00'), 60) as number).toISOString()).toBe(ist('2026-12-07T17:00'));
  });
  it('is clock time without a calendar, and null when the calendar has no hours', () => {
    expect(workingInstantBefore(null, ist('2026-12-07T20:00'), 60)).toBe(Date.parse(ist('2026-12-07T19:00')));
    expect(workingInstantBefore(cal({ hours: [] }), ist('2026-12-07T20:00'), 60)).toBeNull();
  });
});

describe('calendar for a branch', () => {
  const branch = cal({ id: 'b1cal', branch_id: 'b1' });
  it('uses the branch calendar, else the default, else none', () => {
    expect(calendarFor([cal(), branch], 'b1')?.id).toBe('b1cal');
    expect(calendarFor([cal(), branch], 'b2')?.id).toBe('default');
    expect(calendarFor([cal(), branch], null)?.id).toBe('default');
    expect(calendarFor([], 'b1')).toBeNull();
  });
  it('sums weekly hours less breaks', () => {
    expect(weeklyMinutes(monSat({ break_start: '13:00', break_end: '14:00' }))).toBe(6 * 480);
  });
});

describe('timings in working hours', () => {
  const now = new Date(ist('2026-12-08T10:00'));
  const card = { id: 'jc', service_type_id: 't', branch_id: null, status: 'open', phase: 'quotation', received_at: ist('2026-12-07T10:00'), expected_delivery_at: null, revised_delivery_at: null, delivered_at: null } as unknown as JobCard;
  const item = (over: Partial<BoardItem> = {}): BoardItem => ({ card, stageLogs: [], problems: [], phaseEntry: null, unexplainedDeviations: 0, openCalls: [], lastRevisionAt: null, lastAndonAt: null, contacts: [], wait: null, ...over });
  const ctx = { stages: [], limits: [{ service_type_id: 't', phase: 'quotation' as const, limit_hours: 2 }], tolerancePct: 10, stageName: () => '', reasonName: () => '', now };

  it('does not count the night against a phase limit', () => {
    const entry = { phaseEntry: { id: 'p', job_card_id: 'jc', phase: 'quotation' as const, entered_at: ist('2026-12-07T17:00'), left_at: null } };
    expect(andonState(item(entry), ctx).level).toBe('red');
    const s = andonState(item(entry), { ...ctx, calendar: cal() });
    expect(s.level).toBe('amber');
    expect(s.signals[0].text).toMatch(/Quotation 2 h 00 min of 2 h 00 min/);
    expect(phaseTimes([entry.phaseEntry], ctx.limits, ['quotation'], now, cal())[0].actualMinutes).toBe(120);
  });
  it('warns 4 working hours before the promise', () => {
    // Promise Wednesday 11:00. At Tuesday 10:00 it is 8 h (rest of Tuesday) + 2 h = 10 working hours away: green.
    const promise = { card: { ...card, expected_delivery_at: ist('2026-12-09T11:00') } };
    expect(andonState(item(promise), { ...ctx, limits: [], calendar: cal() }).level).toBe('green');
    const at1630 = new Date(ist('2026-12-08T16:30'));
    // At Tuesday 16:30: 1.5 h left today + 2 h tomorrow = 3.5 working hours: amber, though 18.5 clock hours away.
    const soon = andonState(item(promise), { ...ctx, limits: [], now: at1630, calendar: cal() });
    expect(soon.level).toBe('amber');
    expect(soon.signals[0].text).toMatch(/3 h 30 min of working time/);
    expect(andonState(item(promise), { ...ctx, limits: [], now: at1630 }).level).toBe('green');
  });
  it('starts the due-soon contact prompt 4 working hours before the promise', () => {
    const c = { status: 'open' as const, expected_delivery_at: ist('2026-12-08T11:00'), revised_delivery_at: null, delivered_at: null };
    const events = { lastRevisionAt: null, lastAndonAt: null };
    expect(contactTrigger(c, events, new Date(ist('2026-12-07T16:30')), cal())).toEqual({ kind: 'due_soon', at: ist('2026-12-07T16:00') });
    expect(contactTrigger(c, events, new Date(ist('2026-12-07T16:30')))).toBeNull();
  });
  it('gives lead time, waiting and phase time in working hours', () => {
    const delivered = { ...card, delivered_at: ist('2026-12-08T12:00') };
    const m = cardMeasure({
      card: delivered,
      stageLogs: [{ id: 's', job_card_id: 'jc', stage_id: 'x', problem_id: null, technician_id: null, started_at: ist('2026-12-08T09:00'), ended_at: ist('2026-12-08T11:00'), notes: null }] as never,
      phaseLog: [{ id: 'p', job_card_id: 'jc', phase: 'quotation', entered_at: ist('2026-12-07T17:00'), left_at: ist('2026-12-08T10:00') }],
      calendar: cal(),
    });
    expect(m.leadMinutes).toBe(26 * 60);
    expect(m.workingLeadMinutes).toBe(8 * 60 + 3 * 60);
    expect(m.workingWaitingMinutes).toBe(9 * 60);
    expect(m.phaseMinutes.quotation).toBe(17 * 60);
    expect(m.workingPhaseMinutes.quotation).toBe(120);
  });
});
