/**
 * KAN-244: production output in kWh per day, the key measure for batteries (north star = kWh).
 * Output = the kWh of packs packed (status done) on a shop day, in the shop calendar's time zone.
 * A pack that failed ageing is never packed, so it never counts; its replacement counts when packed.
 */
import type { ShopCalendar } from '../vehicleService/types.ts';
import { dayIntervals, isoWeekday, zonedDate } from '../vehicleService/calendar.ts';
import type { Pack, WorkOrderLine } from './index.ts';

export interface OutputDay {
  date: string;
  kwh: number;
  packs: number;
  /** kWh per chemistry (LFP, NMC). */
  byChemistry: Record<string, number>;
  /** The shop is closed this day (holiday or no hours). Always false without a calendar. */
  closed: boolean;
}

export interface OutputSummary {
  today: OutputDay;
  yesterday: OutputDay;
  week: { kwh: number; packs: number };
  month: { kwh: number; packs: number; byChemistry: Record<string, number> };
  /** Average kWh per working day over the last `usualDays` days before today, from the first day with output; null with none. */
  usualPerDay: number | null;
  usualDays: number;
  /** Newest first: today and the days before it. */
  days: OutputDay[];
}

/** The calendar date `n` days after `date` (negative = before). */
export function addDays(date: string, n: number): string {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

const round2 = (x: number) => Math.round(x * 100) / 100;

/** kWh and packs packed per shop day, newest first, for `count` days ending today. */
export function outputByDay(packs: Pack[], lines: WorkOrderLine[], calendar: ShopCalendar | null, now: number, count: number): OutputDay[] {
  const timeZone = calendar?.time_zone ?? 'Asia/Kolkata';
  const today = zonedDate(now, timeZone);
  const chemistryOf = new Map(lines.map((l) => [l.id, l.chemistry]));
  const days = new Map<string, OutputDay>();
  for (let i = 0; i < count; i++) {
    const date = addDays(today, -i);
    days.set(date, { date, kwh: 0, packs: 0, byChemistry: {}, closed: calendar ? dayIntervals(calendar, date).length === 0 : false });
  }
  for (const p of packs) {
    if (p.status !== 'done' || !p.done_at) continue;
    const day = days.get(zonedDate(new Date(p.done_at).getTime(), timeZone));
    if (!day) continue;
    const kwh = Number(p.kwh) || 0;
    const chem = chemistryOf.get(p.line_id) ?? 'Other';
    day.kwh += kwh;
    day.packs += 1;
    day.byChemistry[chem] = (day.byChemistry[chem] ?? 0) + kwh;
  }
  return [...days.values()].map((d) => ({ ...d, kwh: round2(d.kwh), byChemistry: Object.fromEntries(Object.entries(d.byChemistry).map(([k, v]) => [k, round2(v)])) }));
}

/** Today, yesterday, this week (Monday to today), this month, the usual per working day and the day-by-day list. */
export function outputSummary(packs: Pack[], lines: WorkOrderLine[], calendar: ShopCalendar | null, now: number, usualDays = 30): OutputSummary {
  const days = outputByDay(packs, lines, calendar, now, Math.max(usualDays + 1, 32));
  const today = days[0];
  const weekStart = addDays(today.date, 1 - isoWeekday(today.date));
  const monthStart = `${today.date.slice(0, 7)}-01`;
  const sum = (from: string) => days.filter((d) => d.date >= from);
  const week = sum(weekStart);
  const month = sum(monthStart);
  const byChemistry: Record<string, number> = {};
  for (const d of month) for (const [k, v] of Object.entries(d.byChemistry)) byChemistry[k] = round2((byChemistry[k] ?? 0) + v);
  // Usual per working day: the days before today (today is not finished), from the first day with output (days before
  // the line started do not count), closed days left out unless packs were made.
  const before = days.slice(1, usualDays + 1);
  let first = -1;
  before.forEach((d, i) => { if (d.packs > 0) first = i; });
  const past = before.slice(0, first + 1).filter((d) => !d.closed || d.packs > 0);
  return {
    today,
    yesterday: days[1],
    week: { kwh: round2(week.reduce((s, d) => s + d.kwh, 0)), packs: week.reduce((s, d) => s + d.packs, 0) },
    month: { kwh: round2(month.reduce((s, d) => s + d.kwh, 0)), packs: month.reduce((s, d) => s + d.packs, 0), byChemistry },
    usualPerDay: past.length ? round2(past.reduce((s, d) => s + d.kwh, 0) / past.length) : null,
    usualDays,
    days,
  };
}
