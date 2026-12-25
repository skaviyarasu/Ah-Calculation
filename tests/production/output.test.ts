import { describe, expect, it } from 'vitest';
import { addDays, outputByDay, outputSummary } from '../../src/lib/production/output.ts';
import type { Pack, WorkOrderLine } from '../../src/lib/production/index.ts';
import type { ShopCalendar } from '../../src/lib/vehicleService/types.ts';

// Thu 24 Dec 2026, 14:00 IST.
const NOW = Date.parse('2026-12-24T08:30:00Z');
const lines = [
  { id: 'lf', work_order_id: 'w', pack_model_id: 'm1', chemistry: 'LFP', voltage_v: 51.2, capacity_ah: 100, quantity: 9 },
  { id: 'nm', work_order_id: 'w', pack_model_id: 'm2', chemistry: 'NMC', voltage_v: 48, capacity_ah: 30, quantity: 9 },
] as WorkOrderLine[];
const pack = (id: string, line: string, kwh: number, doneAt: string | null, status: Pack['status'] = 'done'): Pack => ({
  id, number: id, work_order_id: 'w', line_id: line, stage_id: null, status, kwh, replaces_pack_id: null, failed_reason: null, created_at: '2026-12-01T00:00:00Z', done_at: doneAt,
});
const packs = [
  pack('a', 'lf', 5.12, '2026-12-24T05:00:00Z'), // today 10:30 IST
  pack('b', 'nm', 1.44, '2026-12-23T19:00:00Z'), // today 00:30 IST (still 23rd in UTC)
  pack('c', 'lf', 5.12, '2026-12-23T10:00:00Z'), // yesterday
  pack('d', 'lf', 5.12, '2026-12-21T10:00:00Z'), // Monday this week
  pack('e', 'lf', 5.12, '2026-12-20T10:00:00Z'), // Sunday, last week
  pack('f', 'lf', 5.12, '2026-11-30T10:00:00Z'), // last month
  pack('x', 'lf', 5.12, null, 'dismantled'), // failed ageing: never counts
  pack('y', 'lf', 5.12, null, 'in_line'),
];
const calendar = {
  time_zone: 'Asia/Kolkata',
  hours: [1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, opens: '09:00', closes: '18:00', break_start: null, break_end: null })),
  holidays: [{ holiday: '2026-12-22', name: 'Holiday' }],
} as unknown as ShopCalendar;

describe('KAN-244 production output per day', () => {
  it('adds days across months', () => {
    expect(addDays('2026-12-01', -1)).toBe('2026-11-30');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
  });

  it('counts packed packs on the shop day in the shop time zone, by chemistry', () => {
    const days = outputByDay(packs, lines, null, NOW, 3);
    expect(days.map((d) => d.date)).toEqual(['2026-12-24', '2026-12-23', '2026-12-22']);
    expect(days[0]).toMatchObject({ kwh: 6.56, packs: 2, byChemistry: { LFP: 5.12, NMC: 1.44 } });
    expect(days[1]).toMatchObject({ kwh: 5.12, packs: 1 });
  });

  it('never counts packs that are not packed', () => {
    const days = outputByDay(packs, lines, null, NOW, 40);
    expect(days.reduce((s, d) => s + d.packs, 0)).toBe(6);
  });

  it('gives today, yesterday, week from Monday, month and the usual per working day', () => {
    const o = outputSummary(packs, lines, calendar, NOW, 30);
    expect(o.today.kwh).toBe(6.56);
    expect(o.yesterday.kwh).toBe(5.12);
    expect(o.week).toEqual({ kwh: 16.8, packs: 4 });
    expect(o.month).toEqual({ kwh: 21.92, packs: 5, byChemistry: { LFP: 20.48, NMC: 1.44 } });
    // 30 days before today: Sundays and the holiday are closed and left out, but Sunday 20 Dec had a pack so it counts.
    const d = o.days.find((x) => x.date === '2026-12-22');
    expect(d?.closed).toBe(true);
    // Mon 30 Nov (first output) to Wed 23 Dec = 24 days, less Sun 6 and 13 Dec and the 22nd holiday = 21 days (Sun 20 Dec had a pack), 20.48 kWh.
    expect(o.usualPerDay).toBe(Math.round((20.48 / 21) * 100) / 100);
  });

  it('works out the usual per working day from the working days only', () => {
    const o = outputSummary([pack('c', 'lf', 6, '2026-12-23T10:00:00Z')], lines, calendar, NOW, 2);
    // Days before today: 23 Dec (working, 6 kWh) and 22 Dec (holiday, nothing) -> 6 / 1.
    expect(o.usualPerDay).toBe(6);
  });
});
