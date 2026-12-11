import { describe, expect, it } from 'vitest';
import { costOn, formatHoursMinutes, monthDays, overlapMinutes, technicianMonth, unassignedLabour } from '../../src/lib/vehicleService/index.ts';
import type { ShopCalendar, TechnicianCost, TechnicianTimeData } from '../../src/lib/vehicleService/index.ts';

// KAN-111. India Standard Time is UTC+5:30. December 2026: 1 Dec is a Tuesday; Sundays 6, 13, 20, 27.
const ist = (local: string) => new Date(`${local}+05:30`).toISOString();
const day = { opens: '09:00:00', closes: '18:00:00', break_start: '13:00:00', break_end: '14:00:00' };
const cal: ShopCalendar = {
  id: 'c',
  branch_id: null,
  time_zone: 'Asia/Kolkata',
  hours: [1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, ...day })),
  holidays: [{ holiday: '2026-12-25', name: 'Christmas' }],
};
const costs: TechnicianCost[] = [
  { id: 'k1', technician_id: 'ravi', monthly_cost: 26000, effective_from: '2026-11-01', note: null, set_at: '2026-11-01T00:00:00Z' },
  { id: 'k2', technician_id: 'ravi', monthly_cost: 30000, effective_from: '2026-12-01', note: 'typo', set_at: '2026-12-01T00:00:00Z' },
  { id: 'k3', technician_id: 'ravi', monthly_cost: 31360, effective_from: '2026-12-01', note: null, set_at: '2026-12-02T00:00:00Z' },
];
const data: TechnicianTimeData = {
  logs: [
    { technician_id: 'ravi', started_at: ist('2026-12-08T09:00:00'), ended_at: ist('2026-12-08T11:00:00') },
    // 17:00–19:00: one hour inside shop hours, one outside.
    { technician_id: 'ravi', started_at: ist('2026-12-08T17:00:00'), ended_at: ist('2026-12-08T19:00:00') },
    { technician_id: 'mani', started_at: ist('2026-12-08T09:00:00'), ended_at: ist('2026-12-08T17:00:00') },
  ],
  activities: [
    { id: 'a1', technician_id: 'ravi', reason_id: 'training', note: null, started_at: ist('2026-12-08T11:00:00'), ended_at: ist('2026-12-08T12:30:00') },
    { id: 'a2', technician_id: 'ravi', reason_id: 'waiting', note: null, started_at: ist('2026-12-08T14:00:00'), ended_at: ist('2026-12-08T15:00:00') },
  ],
  leave: [
    { id: 'v1', technician_id: 'ravi', day: '2026-12-09', portion: 'full', note: null },
    { id: 'v2', technician_id: 'ravi', day: '2026-12-10', portion: 'half', note: null },
  ],
  labour: [
    { technician_id: 'ravi', worked_at: ist('2026-12-08T10:00:00'), hours: 2.5, amount: 1625 },
    { technician_id: 'mani', worked_at: ist('2026-12-08T10:00:00'), hours: 4, amount: 2600 },
    { technician_id: null, worked_at: ist('2026-12-08T12:00:00'), hours: 1, amount: 500 },
  ],
};
const now = Date.parse(ist('2026-12-08T20:00:00'));
const month = (showMoney: boolean) => technicianMonth({ technicianId: 'ravi', calendar: cal, month: '2026-12', data, costs, showMoney, now });

describe('helpers', () => {
  it('lists the days of a month', () => {
    expect(monthDays('2026-12')).toHaveLength(31);
    expect(monthDays('2027-02').at(-1)).toBe('2027-02-28');
  });
  it('counts overlap with working intervals', () => {
    expect(overlapMinutes([[0, 60_000 * 60]], 30 * 60_000, 120 * 60_000)).toBe(30);
  });
  it('takes the latest cost effective on a day, newest entry for the same date', () => {
    expect(costOn(costs, 'ravi', '2026-11-30')?.id).toBe('k1');
    expect(costOn(costs, 'ravi', '2026-12-05')?.id).toBe('k3');
    expect(costOn(costs, 'ravi', '2026-10-31')).toBeNull();
  });
  it('shows hours, never days', () => {
    expect(formatHoursMinutes(1450)).toBe('24 h 10 min');
    expect(formatHoursMinutes(120)).toBe('2 h');
    expect(formatHoursMinutes(45)).toBe('45 min');
  });
  it('labour with no technician is shown as not assigned', () => {
    expect(unassignedLabour(data.labour)).toEqual({ hours: 1, amount: 500 });
  });
});

describe('a technician month', () => {
  it('hours available = shop hours minus leave and holidays', () => {
    const m = month(true);
    // 26 working days × 8 h, minus a full and a half day of leave.
    expect(m.availableMinutes / 60).toBe(208 - 8 - 4);
    // Up to now (8 Dec, after closing): 1–5 and 7–8 Dec.
    expect(m.availableSoFarMinutes / 60).toBe(7 * 8);
    expect(m.days.find((d) => d.date === '2026-12-09')!.availableSoFarMinutes).toBe(0);
    expect(m.days.find((d) => d.date === '2026-12-09')).toMatchObject({ availableMinutes: 0, leave: 'full' });
    expect(m.days.find((d) => d.date === '2026-12-10')).toMatchObject({ availableMinutes: 240, leave: 'half' });
  });
  it('splits a day into productive, non-productive by reason and not recorded', () => {
    const d = month(true).days.find((x) => x.date === '2026-12-08')!;
    expect(d).toMatchObject({ availableMinutes: 480, productiveMinutes: 180, outsideMinutes: 60, nonProductiveMinutes: 150, notRecordedMinutes: 150 });
    expect(d.nonProductive).toEqual({ training: 90, waiting: 60 });
  });
  it('works out cost per hour, earned, efficiency and earned vs cost', () => {
    const m = month(true);
    expect(m.costPerHour).toBe(160);
    // Cost to date: 56 of 196 hours available this month.
    expect(m.cost).toBeCloseTo((31360 * 56) / 196);
    expect(m.days.find((x) => x.date === '2026-12-08')!.cost).toBeCloseTo(1280);
    expect(m.days.find((x) => x.date === '2026-12-15')!.cost).toBe(0);
    expect(m.earned).toBe(1625);
    expect(m.billedHours).toBe(2.5);
    expect(m.efficiency).toBeCloseTo(150 / 240);
    expect(m.earnedVsCost).toBeCloseTo(1625 / 8960);
    expect(m.utilisation).toBeCloseTo(180 / (56 * 60));
  });
  it('shows no money without the permission', () => {
    const m = month(false);
    expect([m.earned, m.cost, m.costPerHour, m.earnedVsCost]).toEqual([null, null, null, null]);
    expect(m.billedHours).toBe(2.5);
  });
  it('today counts only up to now; not recorded stops at now', () => {
    const at15 = technicianMonth({ technicianId: 'ravi', calendar: cal, month: '2026-12', data, costs, showMoney: false, now: Date.parse(ist('2026-12-08T15:00:00')) });
    const d = at15.days.find((x) => x.date === '2026-12-08')!;
    // 9–13 and 14–15: 300 min so far; 120 on a job and 150 not on a job by 15:00.
    expect(d.availableSoFarMinutes).toBe(300);
    expect(d.notRecordedMinutes).toBe(30);
  });
  it('a day without shop hours has nothing available', () => {
    const m = technicianMonth({ technicianId: 'ravi', calendar: null, month: '2026-12', data, costs, showMoney: true, now });
    expect(m.availableMinutes).toBe(0);
    expect(m.utilisation).toBeNull();
    expect(m.cost).toBeNull();
  });
});
