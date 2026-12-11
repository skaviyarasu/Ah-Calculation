/**
 * Shop calendar (KAN-100): opening hours per weekday with an optional break, holidays and a time zone.
 * One default calendar (branch_id null) for all branches; a branch calendar replaces it for that branch.
 * Mirrors vs_working_minutes in the database, which phase deviations use.
 */
import type { ShopCalendar, ShopHours } from './types.ts';

export const WEEKDAY_LABEL: Record<number, string> = { 1: 'Monday', 2: 'Tuesday', 3: 'Wednesday', 4: 'Thursday', 5: 'Friday', 6: 'Saturday', 7: 'Sunday' };

/** The calendar for a branch: its own, else the default; null when none is loaded (callers then use clock time). */
export function calendarFor(calendars: ShopCalendar[], branchId: string | null | undefined): ShopCalendar | null {
  return (branchId ? calendars.find((c) => c.branch_id === branchId) : undefined) ?? calendars.find((c) => c.branch_id === null) ?? null;
}

const formatters = new Map<string, Intl.DateTimeFormat>();
function formatter(timeZone: string): Intl.DateTimeFormat {
  let f = formatters.get(timeZone);
  if (!f) {
    f = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });
    formatters.set(timeZone, f);
  }
  return f;
}

/** Wall-clock parts of an instant in a time zone. */
function wallClock(ms: number, timeZone: string) {
  const p = Object.fromEntries(formatter(timeZone).formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
  return { y: Number(p.year), m: Number(p.month), d: Number(p.day), h: Number(p.hour) % 24, mi: Number(p.minute), s: Number(p.second) };
}

/** Milliseconds the zone is ahead of UTC at an instant. */
function offsetAt(ms: number, timeZone: string): number {
  const w = wallClock(ms, timeZone);
  return Date.UTC(w.y, w.m - 1, w.d, w.h, w.mi, w.s) - Math.floor(ms / 1000) * 1000;
}

/** The instant of a wall-clock date ('YYYY-MM-DD') and time ('HH:MM[:SS]') in a time zone. */
export function zonedInstant(date: string, time: string, timeZone: string): number {
  const [y, m, d] = date.split('-').map(Number);
  const [h, mi, s = 0] = time.split(':').map(Number);
  const guess = Date.UTC(y, m - 1, d, h, mi, s);
  const first = offsetAt(guess, timeZone);
  const second = offsetAt(guess - first, timeZone);
  return guess - second;
}

/** The wall-clock date of an instant in a time zone, 'YYYY-MM-DD'. */
export function zonedDate(ms: number, timeZone: string): string {
  const w = wallClock(ms, timeZone);
  return `${w.y}-${String(w.m).padStart(2, '0')}-${String(w.d).padStart(2, '0')}`;
}

function addDays(date: string, days: number): string {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

/** ISO weekday of a date: 1 = Monday … 7 = Sunday. */
export function isoWeekday(date: string): number {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay() || 7;
}

/** Working intervals of one day as [start, end] instants: open → close, minus the break; none when closed. */
export function dayIntervals(calendar: ShopCalendar, date: string): Array<[number, number]> {
  if (calendar.holidays.some((h) => h.holiday === date)) return [];
  const hours = calendar.hours.find((h) => h.weekday === isoWeekday(date));
  if (!hours) return [];
  const at = (time: string) => zonedInstant(date, time, calendar.time_zone);
  const spans: Array<[string, string]> =
    hours.break_start && hours.break_end
      ? [
          [hours.opens, hours.break_start],
          [hours.break_end, hours.closes],
        ]
      : [[hours.opens, hours.closes]];
  return spans.map(([a, b]) => [at(a), at(b)] as [number, number]).filter(([a, b]) => b > a);
}

/** Days to look through at most (about ten years), so a calendar with no hours cannot loop forever. */
const MAX_DAYS = 3700;

/** Working minutes between two times; clock minutes when there is no calendar. Never negative. */
export function workingMinutes(calendar: ShopCalendar | null, from: string | number | Date, to: string | number | Date): number {
  const a = new Date(from).getTime();
  const b = new Date(to).getTime();
  if (!(b > a)) return 0;
  if (!calendar) return (b - a) / 60000;
  let total = 0;
  const last = zonedDate(b, calendar.time_zone);
  let day = zonedDate(a, calendar.time_zone);
  for (let i = 0; i < MAX_DAYS && day <= last; i += 1, day = addDays(day, 1)) {
    for (const [s, e] of dayIntervals(calendar, day)) total += Math.max(0, Math.min(b, e) - Math.max(a, s));
  }
  return total / 60000;
}

/**
 * The instant that lies `minutes` working minutes before `at` (e.g. 4 working hours before a promise).
 * Clock time when there is no calendar; null when the calendar has no working time in reach.
 */
export function workingInstantBefore(calendar: ShopCalendar | null, at: string | number | Date, minutes: number): number | null {
  const end = new Date(at).getTime();
  if (!calendar) return end - minutes * 60000;
  let remaining = minutes * 60000;
  if (remaining <= 0) return end;
  let day = zonedDate(end, calendar.time_zone);
  for (let i = 0; i < MAX_DAYS; i += 1, day = addDays(day, -1)) {
    const spans = dayIntervals(calendar, day).reverse();
    for (const [s, e0] of spans) {
      const e = Math.min(e0, end);
      if (e <= s) continue;
      if (remaining <= e - s) return e - remaining;
      remaining -= e - s;
    }
  }
  return null;
}

/** The instant `minutes` of shop working time after `from` (clock time without a calendar). */
export function workingInstantAfter(calendar: ShopCalendar | null, from: string | number | Date, minutes: number): number | null {
  const start = new Date(from).getTime();
  if (!calendar) return start + minutes * 60000;
  let remaining = minutes * 60000;
  if (remaining <= 0) return start;
  let day = zonedDate(start, calendar.time_zone);
  for (let i = 0; i < MAX_DAYS; i += 1, day = addDays(day, 1)) {
    for (const [s0, e] of dayIntervals(calendar, day)) {
      const s = Math.max(s0, start);
      if (e <= s) continue;
      if (remaining <= e - s) return s + remaining;
      remaining -= e - s;
    }
  }
  return null;
}

/** Weekly working minutes, for the set-up screen. */
export function weeklyMinutes(hours: ShopHours[]): number {
  const t = (time: string) => {
    const [h, m] = time.split(':').map(Number);
    return h * 60 + m;
  };
  return hours.reduce((sum, h) => sum + t(h.closes) - t(h.opens) - (h.break_start && h.break_end ? t(h.break_end) - t(h.break_start) : 0), 0);
}

/** "09:00:00" → "09:00". */
export const shortTime = (time: string | null) => (time ? time.slice(0, 5) : '');
