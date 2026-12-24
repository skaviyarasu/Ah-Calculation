/**
 * KAN-231: tactical production tracking (PR-MFG-01). Work orders with a promised date, one pack per battery,
 * start and finish per pack per stage. This file holds the pure rules the screen uses:
 * - stage statistics: working time, waiting before the stage, packs and kWh waiting / working now (KPI-MFG-16),
 *   passing time = working time / people or machines in parallel; the bottleneck = the longest passing time;
 * - line time in working hours, without the wait in the pack supermarket (KPI-MFG-02, CR-MFG-22, CR-MFG-27);
 * - a forecast finish per pack and per work order, against the promised date.
 * Times are in working minutes of the shop calendar (clock minutes when none is set).
 */
import type { ShopCalendar } from '../vehicleService/types.ts';
import { workingInstantAfter, workingMinutes, zonedDate } from '../vehicleService/calendar.ts';

export type StageCode = 'assembly' | 'welding' | 'bms' | 'ageing' | 'packing' | 'dismantling';

export interface Stage {
  id: string;
  code: StageCode;
  name: string;
  seq: number;
  on_line: boolean;
  /** Stage time budget in working minutes (null = not set yet). */
  budget_minutes: number | null;
  /** People or machines working on packs at the same time. */
  parallel: number;
}

export type WorkOrderKind = 'customer' | 'stock';
export type WorkOrderStatus = 'open' | 'done' | 'cancelled';

export interface WorkOrder {
  id: string;
  number: string;
  kind: WorkOrderKind;
  customer_name: string | null;
  customer_phone: string | null;
  promised_on: string;
  original_promised_on: string;
  note: string | null;
  status: WorkOrderStatus;
  cancel_reason: string | null;
  created_at: string;
  done_at: string | null;
}

export interface WorkOrderLine {
  id: string;
  work_order_id: string;
  pack_model_id: string;
  chemistry: string;
  voltage_v: number;
  capacity_ah: number;
  quantity: number;
}

export type PackStatus = 'in_line' | 'dismantling' | 'dismantled' | 'done' | 'cancelled';

export interface Pack {
  id: string;
  number: string;
  work_order_id: string;
  line_id: string;
  stage_id: string | null;
  status: PackStatus;
  kwh: number;
  replaces_pack_id: string | null;
  failed_reason: string | null;
  created_at: string;
  done_at: string | null;
}

export interface StageLog {
  id: string;
  pack_id: string;
  stage_id: string;
  started_at: string;
  started_by: string | null;
  ended_at: string | null;
  ended_by: string | null;
  note: string | null;
}

export interface PackModel {
  id: string;
  chemistry: string;
  voltage_v: number;
  capacity_ah: number;
  active: boolean;
}

/** The 8-hour line budget per pack, assembly to packing (KPI-MFG-02). */
export const LINE_BUDGET_MINUTES = 8 * 60;
/** Measured times are trusted once a stage has this many finished packs; before that the budget is used. */
export const MIN_SAMPLES = 3;

export const PACK_STATUS_LABEL: Record<PackStatus, string> = {
  in_line: 'On the line',
  dismantling: 'To dismantle',
  dismantled: 'Dismantled',
  done: 'Packed',
  cancelled: 'Cancelled',
};

export const modelLabel = (m: { chemistry: string; voltage_v: number | string; capacity_ah: number | string }) =>
  `${m.chemistry} ${Number(m.voltage_v)} V ${Number(m.capacity_ah)} Ah`;

export const lineStages = (stages: Stage[]) => stages.filter((s) => s.on_line).sort((a, b) => a.seq - b.seq);

export function median(values: number[]): number | null {
  if (!values.length) return null;
  const v = [...values].sort((a, b) => a - b);
  const m = Math.floor(v.length / 2);
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
}

/** "45 min", "2 h 10 min", "3 d 1 h" (working time). */
export function formatMinutes(minutes: number | null | undefined): string {
  if (minutes === null || minutes === undefined || !Number.isFinite(minutes)) return '—';
  const m = Math.max(0, Math.round(minutes));
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  const r = m % 60;
  if (h < 24) return r ? `${h} h ${r} min` : `${h} h`;
  return `${Math.floor(h / 24)} d ${h % 24} h`;
}

export const formatKwh = (kwh: number) => `${(Math.round(kwh * 100) / 100).toLocaleString('en-IN')} kWh`;

/** The running log of each pack (one at most). */
export function runningByPack(logs: StageLog[]): Map<string, StageLog> {
  const out = new Map<string, StageLog>();
  for (const l of logs) if (!l.ended_at) out.set(l.pack_id, l);
  return out;
}

/** Packs at a stage, oldest first (first in, first out, BR-MFG-001): by release, then number. */
export function fifo<T extends { created_at: string; number: string }>(packs: T[]): T[] {
  return [...packs].sort((a, b) => a.created_at.localeCompare(b.created_at) || a.number.localeCompare(b.number));
}

/** When a pack became ready for a stage: the finish of its previous log, else its release. */
export function readySince(pack: Pack, logs: StageLog[]): string {
  const ends = logs.filter((l) => l.pack_id === pack.id && l.ended_at).map((l) => l.ended_at as string);
  return ends.length ? ends.sort().at(-1)! : pack.created_at;
}

export interface StageStat {
  stage: Stage;
  waitingPacks: number;
  waitingKwh: number;
  workingPacks: number;
  workingKwh: number;
  /** Finished in the period. */
  finished: number;
  /** Median working minutes of the stage's finished logs in the period. */
  medianWork: number | null;
  /** Median minutes the packs waited before the stage (for packing: the pack supermarket). */
  medianWait: number | null;
  /** Expected working minutes per pack: measured median once there are MIN_SAMPLES, else the budget, else what was measured. */
  expected: number | null;
  /** Working minutes per pack the stage can pass: expected / parallel. */
  passing: number | null;
  /** Running packs over the stage budget now. */
  overBudget: number;
}

/**
 * Statistics per stage. `since` limits the finished logs (e.g. the last 7 days); waiting and working are now.
 */
export function stageStats(stages: Stage[], packs: Pack[], logs: StageLog[], calendar: ShopCalendar | null, now: number, since: number): StageStat[] {
  const running = runningByPack(logs);
  const logsByPack = new Map<string, StageLog[]>();
  for (const l of logs) logsByPack.set(l.pack_id, [...(logsByPack.get(l.pack_id) ?? []), l]);
  const packById = new Map(packs.map((p) => [p.id, p]));
  return [...stages].sort((a, b) => a.seq - b.seq).map((stage) => {
    const here = packs.filter((p) => p.stage_id === stage.id && (p.status === 'in_line' || p.status === 'dismantling'));
    const working = here.filter((p) => running.get(p.id)?.stage_id === stage.id);
    const waiting = here.filter((p) => !running.has(p.id));
    const done = logs.filter((l) => l.stage_id === stage.id && l.ended_at && new Date(l.ended_at).getTime() >= since && !(l.note ?? '').startsWith('Failed:') && l.note !== 'Work order cancelled');
    const work = done.map((l) => workingMinutes(calendar, l.started_at, l.ended_at!));
    const waits: number[] = [];
    for (const l of done) {
      const pack = packById.get(l.pack_id);
      const before = (logsByPack.get(l.pack_id) ?? []).filter((o) => o.ended_at && o.ended_at <= l.started_at && o.id !== l.id).map((o) => o.ended_at!).sort().at(-1);
      const from = before ?? pack?.created_at;
      if (from) waits.push(workingMinutes(calendar, from, l.started_at));
    }
    const medianWork = median(work);
    const expected = work.length >= MIN_SAMPLES ? medianWork : stage.budget_minutes ?? medianWork;
    const overBudget = stage.budget_minutes
      ? working.filter((p) => workingMinutes(calendar, running.get(p.id)!.started_at, now) > stage.budget_minutes!).length
      : 0;
    return {
      stage,
      waitingPacks: waiting.length,
      waitingKwh: waiting.reduce((s, p) => s + Number(p.kwh), 0),
      workingPacks: working.length,
      workingKwh: working.reduce((s, p) => s + Number(p.kwh), 0),
      finished: done.length,
      medianWork,
      medianWait: median(waits),
      expected,
      passing: expected === null ? null : expected / Math.max(1, stage.parallel),
      overBudget,
    };
  });
}

/** The bottleneck: the line stage with the longest passing time (null until some stage has a time). */
export function bottleneck(stats: StageStat[]): StageStat | null {
  let best: StageStat | null = null;
  for (const s of stats) if (s.stage.on_line && s.passing !== null && (!best || s.passing > (best.passing ?? 0))) best = s;
  return best;
}

/** The stage with the most packs waiting now (the queue the bottleneck builds up in front of itself). */
export function longestQueue(stats: StageStat[]): StageStat | null {
  let best: StageStat | null = null;
  for (const s of stats) if (s.stage.on_line && s.waitingPacks > 0 && (!best || s.waitingPacks > best.waitingPacks)) best = s;
  return best;
}

/**
 * Line time of a packed pack in working minutes: first start at assembly to the finish of packing,
 * without the wait in the pack supermarket (ageing finish to packing start, CR-MFG-27). Null when not packed.
 */
export function lineMinutes(pack: Pack, logs: StageLog[], stages: Stage[], calendar: ShopCalendar | null): number | null {
  if (pack.status !== 'done') return null;
  const mine = logs.filter((l) => l.pack_id === pack.id && l.ended_at).sort((a, b) => a.started_at.localeCompare(b.started_at));
  if (!mine.length) return null;
  const code = new Map(stages.map((s) => [s.id, s.code]));
  const total = workingMinutes(calendar, mine[0].started_at, mine.at(-1)!.ended_at!);
  const ageing = mine.filter((l) => code.get(l.stage_id) === 'ageing').at(-1);
  const packing = mine.filter((l) => code.get(l.stage_id) === 'packing').at(-1);
  const supermarket = ageing && packing && packing.started_at > ageing.ended_at! ? workingMinutes(calendar, ageing.ended_at!, packing.started_at) : 0;
  return Math.max(0, total - supermarket);
}

export interface LineTime {
  packs: number;
  median: number | null;
  withinBudget: number;
}

/** Line time of the packs packed since a moment (KPI-MFG-02: share within the 8-hour budget). */
export function lineTime(packs: Pack[], logs: StageLog[], stages: Stage[], calendar: ShopCalendar | null, since: number): LineTime {
  const times = packs
    .filter((p) => p.status === 'done' && p.done_at && new Date(p.done_at).getTime() >= since)
    .map((p) => lineMinutes(p, logs, stages, calendar))
    .filter((m): m is number => m !== null);
  return { packs: times.length, median: median(times), withinBudget: times.filter((m) => m <= LINE_BUDGET_MINUTES).length };
}

/**
 * Working minutes until a pack on the line is packed: what is left of its stage (the queue in front of it shared by
 * the people or machines in parallel, then its own time), then the expected time of every later stage.
 * Null when a stage it still needs has no time yet (no budget and nothing measured).
 */
export function remainingMinutes(pack: Pack, packs: Pack[], logs: StageLog[], stats: StageStat[], calendar: ShopCalendar | null, now: number): number | null {
  if (pack.status !== 'in_line' || !pack.stage_id) return pack.status === 'done' ? 0 : null;
  const line = stats.filter((s) => s.stage.on_line);
  const at = line.findIndex((s) => s.stage.id === pack.stage_id);
  if (at < 0) return null;
  const running = runningByPack(logs);
  let total = 0;
  const cur = line[at];
  if (cur.expected === null) return null;
  const run = running.get(pack.id);
  if (run) {
    total += Math.max(0, cur.expected - workingMinutes(calendar, run.started_at, now));
  } else {
    const ahead = fifo(packs.filter((p) => p.stage_id === pack.stage_id && p.status === 'in_line' && !running.has(p.id)));
    const position = ahead.findIndex((p) => p.id === pack.id);
    total += (Math.max(0, position) / Math.max(1, cur.stage.parallel)) * cur.expected + cur.expected;
  }
  for (const s of line.slice(at + 1)) {
    if (s.expected === null) return null;
    total += s.expected;
  }
  return total;
}

export type Outlook = 'on_track' | 'due_today' | 'late' | 'no_times' | 'done_on_time' | 'done_late' | 'cancelled';

export const OUTLOOK_LABEL: Record<Outlook, string> = {
  on_track: 'On track',
  due_today: 'Finishes on the promised day',
  late: 'Will be late',
  no_times: 'No stage times yet',
  done_on_time: 'Done on time',
  done_late: 'Done late',
  cancelled: 'Cancelled',
};

export interface WorkOrderView {
  order: WorkOrder;
  packs: Pack[];
  packed: number;
  /** Packs the work order still needs (on the line). */
  onLine: number;
  kwh: number;
  /** Forecast finish (instant) of the last pack; null when done, cancelled or unknown. */
  forecast: number | null;
  outlook: Outlook;
}

const tz = (calendar: ShopCalendar | null) => calendar?.time_zone ?? 'Asia/Kolkata';

/** Work order with its forecast against the promised date (done: against the original promise, as customers see it). */
export function workOrderView(order: WorkOrder, packs: Pack[], logs: StageLog[], stats: StageStat[], calendar: ShopCalendar | null, now: number): WorkOrderView {
  const mine = packs.filter((p) => p.work_order_id === order.id);
  const live = mine.filter((p) => p.status === 'in_line');
  const base = {
    order,
    packs: mine,
    packed: mine.filter((p) => p.status === 'done').length,
    onLine: live.length,
    kwh: mine.filter((p) => p.status === 'in_line' || p.status === 'done').reduce((s, p) => s + Number(p.kwh), 0),
  };
  if (order.status === 'cancelled') return { ...base, forecast: null, outlook: 'cancelled' };
  if (order.status === 'done') {
    const day = order.done_at ? zonedDate(new Date(order.done_at).getTime(), tz(calendar)) : order.original_promised_on;
    return { ...base, forecast: null, outlook: day <= order.original_promised_on ? 'done_on_time' : 'done_late' };
  }
  let last = now;
  for (const p of live) {
    const left = remainingMinutes(p, packs, logs, stats, calendar, now);
    if (left === null) return { ...base, forecast: null, outlook: 'no_times' };
    const at = workingInstantAfter(calendar, now, left);
    if (at === null) return { ...base, forecast: null, outlook: 'no_times' };
    last = Math.max(last, at);
  }
  const day = zonedDate(last, tz(calendar));
  const outlook: Outlook = day > order.promised_on ? 'late' : day === order.promised_on ? 'due_today' : 'on_track';
  return { ...base, forecast: last, outlook };
}

/** Open work orders first, the earliest promise first; then done and cancelled, newest first. */
export function sortWorkOrders(views: WorkOrderView[]): WorkOrderView[] {
  const open = views.filter((v) => v.order.status === 'open').sort((a, b) => a.order.promised_on.localeCompare(b.order.promised_on) || a.order.number.localeCompare(b.order.number));
  const rest = views.filter((v) => v.order.status !== 'open').sort((a, b) => b.order.created_at.localeCompare(a.order.created_at));
  return [...open, ...rest];
}

/** On-time delivery of the work orders finished since a moment, against the original promise. */
export function onTime(views: WorkOrderView[], since: number): { done: number; onTime: number } {
  const done = views.filter((v) => v.order.status === 'done' && v.order.done_at && new Date(v.order.done_at).getTime() >= since);
  return { done: done.length, onTime: done.filter((v) => v.outlook === 'done_on_time').length };
}

// ---------------------------------------------------------------------------------------------
// New work order form.

export interface WorkOrderLineInput {
  pack_model_id: string;
  quantity: string;
}

export interface WorkOrderInput {
  kind: WorkOrderKind;
  customer_name: string;
  customer_phone: string;
  promised_on: string;
  note: string;
  lines: WorkOrderLineInput[];
}

export const emptyWorkOrder = (): WorkOrderInput => ({ kind: 'customer', customer_name: '', customer_phone: '', promised_on: '', note: '', lines: [{ pack_model_id: '', quantity: '1' }] });

/** What is missing or wrong, in plain words; null when the work order can be saved. `today` is 'YYYY-MM-DD'. */
export function workOrderProblem(input: WorkOrderInput, today: string): string | null {
  if (input.kind === 'customer' && !input.customer_name.trim()) return 'Give the customer name.';
  if (input.customer_name.length > 120) return 'The customer name is too long (120 letters at most).';
  const phone = input.customer_phone.replace(/[\s-]/g, '');
  if (phone && !/^\+?[0-9]{7,15}$/.test(phone)) return 'The phone number should have 7 to 15 digits.';
  if (!input.promised_on) return 'Give the date promised to the customer.';
  if (input.promised_on < today) return 'The promised date cannot be in the past.';
  if (input.note.length > 1000) return 'The note is too long (1000 letters at most).';
  if (!input.lines.length) return 'Add at least one battery.';
  for (const l of input.lines) {
    if (!l.pack_model_id) return 'Choose the battery on every line.';
    const q = Number(l.quantity);
    if (!Number.isInteger(q) || q < 1 || q > 500) return 'The quantity should be a whole number from 1 to 500.';
  }
  if (input.lines.reduce((s, l) => s + Number(l.quantity), 0) > 500) return 'A work order holds at most 500 batteries.';
  return null;
}

export const workOrderLines = (input: WorkOrderInput) => input.lines.map((l) => ({ pack_model_id: l.pack_model_id, quantity: Number(l.quantity) }));

/** Number of packs and kWh of the lines being entered. */
export function inputTotals(input: WorkOrderInput, models: PackModel[]): { packs: number; kwh: number } {
  let packs = 0;
  let kwh = 0;
  for (const l of input.lines) {
    const m = models.find((x) => x.id === l.pack_model_id);
    const q = Number(l.quantity);
    if (!m || !Number.isInteger(q) || q < 1) continue;
    packs += q;
    kwh += (Number(m.voltage_v) * Number(m.capacity_ah) * q) / 1000;
  }
  return { packs, kwh };
}

/** The pack number read from a traveller label: the QR holds the pack number (WO-YYYY-NNNN-NN). */
export function packNumberFromScan(text: string): string | null {
  const m = text.trim().toUpperCase().match(/WO-\d{4}-\d{4,}-\d{2,}/);
  return m ? m[0] : null;
}
