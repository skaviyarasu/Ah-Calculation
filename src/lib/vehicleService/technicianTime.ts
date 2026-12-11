/**
 * Technician time and cost (KAN-111): hours available (shop hours minus leave), productive hours (job
 * stages and inspections), non-productive hours by reason, not recorded, and, for Admin and Accounts,
 * cost per hour, earnings and earned vs cost. TPS: non-productive time is waste to remove, not a mark
 * against the person; there is no ranking (NFR-APP-009 rule 17f).
 */
import { dayIntervals, zonedDate } from './calendar.ts';
import type { ShopCalendar } from './types.ts';

export interface TechnicianCost {
  id: string;
  technician_id: string;
  monthly_cost: number;
  /** YYYY-MM-DD */
  effective_from: string;
  note: string | null;
  set_at: string;
}

export interface TechnicianLeave {
  id: string;
  technician_id: string;
  /** YYYY-MM-DD */
  day: string;
  portion: 'full' | 'half';
  note: string | null;
}

export interface NonProductiveReason {
  id: string;
  name: string;
  sort_order: number;
  active: boolean;
}

export interface TechnicianActivity {
  id: string;
  technician_id: string;
  reason_id: string;
  note: string | null;
  started_at: string;
  ended_at: string | null;
}

/** A share of a billed labour line, dated by the work (vs_technician_labour). amount is null without the cost permission. */
export interface LabourShare {
  technician_id: string | null;
  worked_at: string;
  hours: number;
  amount: number | null;
}

/** A stage log reduced to who and when (job stages and inspections). */
export interface TimeLog {
  technician_id: string | null;
  started_at: string;
  ended_at: string | null;
}

export interface TechnicianTimeData {
  logs: TimeLog[];
  activities: TechnicianActivity[];
  leave: TechnicianLeave[];
  labour: LabourShare[];
}

export interface TechnicianDayRow {
  date: string;
  /** Shop minutes minus leave. */
  availableMinutes: number;
  /** Of those, the minutes up to now (all for past days, none for future days). */
  availableSoFarMinutes: number;
  leave: TechnicianLeave['portion'] | null;
  /** Job time inside shop hours. */
  productiveMinutes: number;
  /** Job time outside shop hours (overtime), not part of the split. */
  outsideMinutes: number;
  /** Non-productive minutes inside shop hours, by reason id. */
  nonProductive: Record<string, number>;
  nonProductiveMinutes: number;
  notRecordedMinutes: number;
  billedHours: number;
  /** null without the cost permission. */
  earned: number | null;
  /** Share of the monthly cost for the hours available so far; null without a cost or the permission. */
  cost: number | null;
}

export interface TechnicianMonth {
  days: TechnicianDayRow[];
  /** The whole month, for cost per hour. */
  availableMinutes: number;
  /** Up to now: the base of utilisation, not recorded and cost. */
  availableSoFarMinutes: number;
  productiveMinutes: number;
  outsideMinutes: number;
  nonProductive: Record<string, number>;
  nonProductiveMinutes: number;
  notRecordedMinutes: number;
  billedHours: number;
  earned: number | null;
  /** Cost to date. */
  cost: number | null;
  /** Latest monthly cost in the month ÷ the month's hours available; null without a cost. */
  costPerHour: number | null;
  /** productive ÷ available so far; null when nothing is available yet. */
  utilisation: number | null;
  /** billed hours ÷ all job hours (inside and outside shop hours); null without job time. */
  efficiency: number | null;
  /** earned ÷ cost; null without both. */
  earnedVsCost: number | null;
}

const MINUTE = 60_000;
const DEFAULT_ZONE = 'Asia/Kolkata';

/** All dates of a month, 'YYYY-MM' → ['YYYY-MM-01', …]. */
export function monthDays(month: string): string[] {
  const [y, m] = month.split('-').map(Number);
  const count = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return Array.from({ length: count }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`);
}

/** Minutes of [from, to] that fall inside the intervals. */
export function overlapMinutes(intervals: Array<[number, number]>, from: number, to: number): number {
  let ms = 0;
  for (const [a, b] of intervals) ms += Math.max(0, Math.min(b, to) - Math.max(a, from));
  return ms / MINUTE;
}

/** The monthly cost effective on a date: the latest effective_from on or before it, newest entry first. */
export function costOn(costs: TechnicianCost[], technicianId: string, date: string): TechnicianCost | null {
  let best: TechnicianCost | null = null;
  for (const c of costs) {
    if (c.technician_id !== technicianId || c.effective_from > date) continue;
    if (!best || c.effective_from > best.effective_from || (c.effective_from === best.effective_from && c.set_at > best.set_at)) best = c;
  }
  return best;
}

/** End of a log or activity: when it ended, or now while running; never after now. */
const end = (iso: string | null, now: number) => Math.min(iso ? Date.parse(iso) : now, now);

/** One technician's days and totals for a month ('YYYY-MM'). Costs empty or labour amounts null = no money shown. */
export function technicianMonth(args: {
  technicianId: string;
  calendar: ShopCalendar | null;
  month: string;
  data: TechnicianTimeData;
  costs: TechnicianCost[];
  showMoney: boolean;
  now: number;
}): TechnicianMonth {
  const { technicianId, calendar, month, data, costs, showMoney, now } = args;
  const zone = calendar?.time_zone ?? DEFAULT_ZONE;
  const logs = data.logs.filter((l) => l.technician_id === technicianId);
  const acts = data.activities.filter((a) => a.technician_id === technicianId);
  const leaveByDay = new Map(data.leave.filter((l) => l.technician_id === technicianId).map((l) => [l.day, l]));
  const labour = data.labour.filter((l) => l.technician_id === technicianId);
  const today = zonedDate(now, zone);

  const days: TechnicianDayRow[] = monthDays(month).map((date) => {
    const leave = leaveByDay.get(date) ?? null;
    const intervals = calendar && leave?.portion !== 'full' ? dayIntervals(calendar, date) : [];
    const shop = intervals.reduce((s, [a, b]) => s + (b - a) / MINUTE, 0);
    const factor = leave?.portion === 'half' ? 0.5 : 1;
    const availableMinutes = shop * factor;
    const availableSoFarMinutes = date < today ? availableMinutes : date === today ? overlapMinutes(intervals, -Infinity, now) * factor : 0;
    let productiveMinutes = 0;
    let allJobMinutes = 0;
    for (const l of logs) {
      const from = Date.parse(l.started_at);
      const to = end(l.ended_at, now);
      productiveMinutes += overlapMinutes(intervals, from, to);
      if (zonedDate(from, zone) === date) allJobMinutes += Math.max(0, to - from) / MINUTE;
    }
    const nonProductive: Record<string, number> = {};
    for (const a of acts) {
      const m = overlapMinutes(intervals, Date.parse(a.started_at), end(a.ended_at, now));
      if (m > 0) nonProductive[a.reason_id] = (nonProductive[a.reason_id] ?? 0) + m;
    }
    const nonProductiveMinutes = Object.values(nonProductive).reduce((s, m) => s + m, 0);
    const dayLabour = labour.filter((l) => zonedDate(Date.parse(l.worked_at), zone) === date);
    return {
      date,
      availableMinutes,
      availableSoFarMinutes,
      leave: leave?.portion ?? null,
      productiveMinutes,
      outsideMinutes: Math.max(0, allJobMinutes - productiveMinutes),
      nonProductive,
      nonProductiveMinutes,
      notRecordedMinutes: Math.max(0, availableSoFarMinutes - productiveMinutes - nonProductiveMinutes),
      billedHours: dayLabour.reduce((s, l) => s + Number(l.hours), 0),
      earned: showMoney ? dayLabour.reduce((s, l) => s + Number(l.amount ?? 0), 0) : null,
      cost: null,
    };
  });

  const availableMinutes = days.reduce((s, d) => s + d.availableMinutes, 0);
  if (showMoney && availableMinutes > 0) {
    for (const d of days) {
      const c = costOn(costs, technicianId, d.date);
      d.cost = c ? (Number(c.monthly_cost) * d.availableSoFarMinutes) / availableMinutes : null;
    }
  }
  const sum = (f: (d: TechnicianDayRow) => number) => days.reduce((s, d) => s + f(d), 0);
  const nonProductive: Record<string, number> = {};
  for (const d of days) for (const [k, m] of Object.entries(d.nonProductive)) nonProductive[k] = (nonProductive[k] ?? 0) + m;
  const productiveMinutes = sum((d) => d.productiveMinutes);
  const outsideMinutes = sum((d) => d.outsideMinutes);
  const billedHours = sum((d) => d.billedHours);
  const earned = showMoney ? sum((d) => d.earned ?? 0) : null;
  const anyCost = days.some((d) => d.cost !== null);
  const cost = showMoney && anyCost ? sum((d) => d.cost ?? 0) : null;
  const latest = showMoney ? costOn(costs, technicianId, days[days.length - 1].date) : null;
  const jobMinutes = productiveMinutes + outsideMinutes;
  const availableSoFarMinutes = sum((d) => d.availableSoFarMinutes);
  return {
    days,
    availableMinutes,
    availableSoFarMinutes,
    productiveMinutes,
    outsideMinutes,
    nonProductive,
    nonProductiveMinutes: sum((d) => d.nonProductiveMinutes),
    notRecordedMinutes: sum((d) => d.notRecordedMinutes),
    billedHours,
    earned,
    cost,
    costPerHour: latest && availableMinutes > 0 ? Number(latest.monthly_cost) / (availableMinutes / 60) : null,
    utilisation: availableSoFarMinutes > 0 ? productiveMinutes / availableSoFarMinutes : null,
    efficiency: jobMinutes > 0 ? (billedHours * 60) / jobMinutes : null,
    earnedVsCost: earned !== null && cost ? earned / cost : null,
  };
}

/** Labour not shared to any technician (problem with no logs and no technician) in a period. */
export function unassignedLabour(labour: LabourShare[]): { hours: number; amount: number | null } {
  const rows = labour.filter((l) => !l.technician_id);
  const money = rows.some((l) => l.amount !== null);
  return { hours: rows.reduce((s, l) => s + Number(l.hours), 0), amount: money ? rows.reduce((s, l) => s + Number(l.amount ?? 0), 0) : null };
}

/** 'YYYY-MM' of an instant in a time zone. */
export const monthOf = (ms: number, timeZone = DEFAULT_ZONE) => zonedDate(ms, timeZone).slice(0, 7);

/** The UTC range that covers a month in a zone, with a day of margin each side (zone offsets). */
export function monthRange(month: string): { from: string; to: string } {
  const [y, m] = month.split('-').map(Number);
  return { from: new Date(Date.UTC(y, m - 1, 1) - 86_400_000).toISOString(), to: new Date(Date.UTC(y, m, 1) + 86_400_000).toISOString() };
}

/** Minutes as hours and minutes, never days: 1450 → '24 h 10 min'. */
export function formatHoursMinutes(minutes: number): string {
  const total = Math.max(0, Math.round(minutes));
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (h === 0) return `${m} min`;
  return m ? `${h} h ${String(m).padStart(2, '0')} min` : `${h} h`;
}

/** Rupees, whole. */
export const wholeRupees = (n: number | null) => (n === null ? '—' : `₹${Math.round(n).toLocaleString('en-IN')}`);
