import { describe, expect, it } from 'vitest';
import type { Pack, Stage, StageLog, WorkOrder } from '../../src/lib/production/index.ts';
import {
  bottleneck,
  emptyWorkOrder,
  fifo,
  formatMinutes,
  inputTotals,
  lineMinutes,
  lineTime,
  longestQueue,
  packNumberFromScan,
  remainingMinutes,
  stageStats,
  workOrderProblem,
  workOrderView,
} from '../../src/lib/production/index.ts';

const STAGES: Stage[] = [
  { id: 's1', code: 'assembly', name: 'Assembly and balancing', seq: 10, on_line: true, budget_minutes: 60, parallel: 1 },
  { id: 's2', code: 'welding', name: 'Spot welding', seq: 20, on_line: true, budget_minutes: 30, parallel: 1 },
  { id: 's3', code: 'bms', name: 'BMS installation', seq: 30, on_line: true, budget_minutes: 30, parallel: 1 },
  { id: 's4', code: 'ageing', name: 'Ageing test', seq: 40, on_line: true, budget_minutes: 240, parallel: 2 },
  { id: 's5', code: 'packing', name: 'Packing and stickering', seq: 50, on_line: true, budget_minutes: 30, parallel: 1 },
  { id: 's9', code: 'dismantling', name: 'Dismantling', seq: 90, on_line: false, budget_minutes: null, parallel: 1 },
];

const T0 = Date.parse('2026-12-24T04:00:00Z'); // 09:30 IST
const at = (min: number) => new Date(T0 + min * 60000).toISOString();

const pack = (id: string, stage: string | null, extra: Partial<Pack> = {}): Pack => ({
  id,
  number: `WO-2026-0001-${id.padStart(2, '0')}`,
  work_order_id: 'w1',
  line_id: 'l1',
  stage_id: stage,
  status: stage ? 'in_line' : 'done',
  kwh: 5.12,
  replaces_pack_id: null,
  failed_reason: null,
  created_at: at(0),
  done_at: null,
  ...extra,
});

const log = (id: string, packId: string, stage: string, start: number, end: number | null, note: string | null = null): StageLog => ({
  id,
  pack_id: packId,
  stage_id: stage,
  started_at: at(start),
  started_by: 'u1',
  ended_at: end === null ? null : at(end),
  ended_by: end === null ? null : 'u1',
  note,
});

const ORDER: WorkOrder = {
  id: 'w1',
  number: 'WO-2026-0001',
  kind: 'customer',
  customer_name: 'Ravi Motors',
  customer_phone: null,
  promised_on: '2026-12-26',
  original_promised_on: '2026-12-26',
  note: null,
  status: 'open',
  cancel_reason: null,
  created_at: at(0),
  done_at: null,
};

describe('stage statistics and the bottleneck', () => {
  // three packs finished welding in 20, 30 and 40 minutes; ageing took 300 min with 2 channels
  const packs = [pack('1', 's5'), pack('2', 's4'), pack('3', 's2'), pack('4', 's2'), pack('5', 's3')];
  const logs = [
    log('a', '1', 's2', 0, 20),
    log('b', '2', 's2', 20, 50),
    log('c', '1', 's4', 30, 330),
    log('d', '5', 's2', 50, 90),
    log('e', '2', 's4', 60, null),
  ];
  const stats = stageStats(STAGES, packs, logs, null, T0 + 400 * 60000, 0);
  const of = (code: string) => stats.find((s) => s.stage.code === code)!;

  it('uses the measured median once there are three finished packs, else the budget', () => {
    expect(of('welding').finished).toBe(3);
    expect(of('welding').medianWork).toBe(30);
    expect(of('welding').expected).toBe(30);
    expect(of('ageing').expected).toBe(240); // one sample only -> budget
  });

  it('counts waiting and working packs and their kWh now', () => {
    expect(of('welding').waitingPacks).toBe(2);
    expect(of('welding').waitingKwh).toBeCloseTo(10.24);
    expect(of('ageing').workingPacks).toBe(1);
    expect(of('ageing').waitingPacks).toBe(0);
  });

  it('flags running packs over the stage budget', () => {
    expect(of('ageing').overBudget).toBe(1); // running 340 min > 240
  });

  it('passing time divides by the machines in parallel; the bottleneck is the longest', () => {
    expect(of('ageing').passing).toBe(120);
    expect(bottleneck(stats)?.stage.code).toBe('ageing');
    expect(longestQueue(stats)?.stage.code).toBe('welding');
  });

  it('measures the wait before a stage from the previous finish', () => {
    expect(of('ageing').medianWait).toBe(10); // pack 1: welding end 20 -> ageing start 30
  });

  it('leaves failed and cancelled logs out of the working time', () => {
    const s = stageStats(STAGES, [pack('9', 's9', { status: 'dismantling' })], [log('f', '9', 's4', 0, 100, 'Failed: 90%')], null, T0, 0);
    expect(s.find((x) => x.stage.code === 'ageing')!.finished).toBe(0);
    expect(s.find((x) => x.stage.code === 'dismantling')!.waitingPacks).toBe(1);
  });
});

describe('line time', () => {
  const done = pack('1', null, { status: 'done', done_at: at(500) });
  const logs = [
    log('1', '1', 's1', 0, 60),
    log('2', '1', 's2', 60, 90),
    log('3', '1', 's3', 90, 120),
    log('4', '1', 's4', 120, 360),
    log('5', '1', 's5', 460, 500), // 100 min in the pack supermarket
  ];
  it('runs from the first start to packing, without the pack supermarket wait', () => {
    expect(lineMinutes(done, logs, STAGES, null)).toBe(400);
  });
  it('counts packs within the 8-hour budget', () => {
    expect(lineTime([done], logs, STAGES, null, 0)).toEqual({ packs: 1, median: 400, withinBudget: 1 });
  });
});

describe('forecast against the promised date', () => {
  const stats = stageStats(STAGES, [], [], null, T0, 0); // budgets only: 60+30+30+240+30 = 390
  it('a waiting pack at the first stage needs every stage', () => {
    const p = pack('1', 's1');
    expect(remainingMinutes(p, [p], [], stats, null, T0)).toBe(390);
  });
  it('packs ahead in the queue add their time, shared by the stage parallel', () => {
    const p1 = pack('1', 's4', { created_at: at(0) });
    const p2 = pack('2', 's4', { created_at: at(1) });
    const p3 = pack('3', 's4', { created_at: at(2) });
    // p3 has two ahead at ageing, 2 channels: 1 x 240 + its own 240 + packing 30
    expect(remainingMinutes(p3, [p1, p2, p3], [], stats, null, T0)).toBe(510);
  });
  it('a running pack counts only what is left of its stage', () => {
    const p = pack('1', 's5');
    expect(remainingMinutes(p, [p], [log('x', '1', 's5', 0, null)], stats, null, T0 + 10 * 60000)).toBe(20);
  });
  it('no times yet when a later stage has neither budget nor measure', () => {
    const noBudget = stageStats(STAGES.map((s) => (s.code === 'packing' ? { ...s, budget_minutes: null } : s)), [], [], null, T0, 0);
    const p = pack('1', 's1');
    expect(remainingMinutes(p, [p], [], noBudget, null, T0)).toBeNull();
    expect(workOrderView(ORDER, [p], [], noBudget, null, T0).outlook).toBe('no_times');
  });
  it('on track, finishes on the promised day, or late', () => {
    const p = pack('1', 's1');
    expect(workOrderView(ORDER, [p], [], stats, null, T0).outlook).toBe('on_track');
    expect(workOrderView({ ...ORDER, promised_on: '2026-12-24' }, [p], [], stats, null, T0).outlook).toBe('due_today');
    expect(workOrderView({ ...ORDER, promised_on: '2026-12-24' }, [p], [], stats, null, T0 + 10 * 3600000).outlook).toBe('late');
  });
  it('a done work order is judged against the original promise', () => {
    const view = workOrderView({ ...ORDER, status: 'done', promised_on: '2026-12-30', done_at: '2026-12-28T06:00:00Z' }, [], [], stats, null, T0);
    expect(view.outlook).toBe('done_late');
  });
});

describe('first in, first out', () => {
  it('orders by release, then number', () => {
    const a = pack('2', 's1', { created_at: at(5) });
    const b = pack('1', 's1', { created_at: at(5) });
    const c = pack('3', 's1', { created_at: at(1) });
    expect(fifo([a, b, c]).map((p) => p.id)).toEqual(['3', '1', '2']);
  });
});

describe('new work order form', () => {
  const models = [{ id: 'm1', chemistry: 'LFP', voltage_v: 51.2, capacity_ah: 100, active: true }];
  it('needs a customer, a promised date not in the past and batteries', () => {
    const input = emptyWorkOrder();
    expect(workOrderProblem(input, '2026-12-24')).toBe('Give the customer name.');
    input.customer_name = 'Ravi';
    expect(workOrderProblem(input, '2026-12-24')).toBe('Give the date promised to the customer.');
    input.promised_on = '2026-12-23';
    expect(workOrderProblem(input, '2026-12-24')).toBe('The promised date cannot be in the past.');
    input.promised_on = '2026-12-26';
    expect(workOrderProblem(input, '2026-12-24')).toBe('Choose the battery on every line.');
    input.lines[0].pack_model_id = 'm1';
    input.lines[0].quantity = '0';
    expect(workOrderProblem(input, '2026-12-24')).toMatch(/whole number/);
    input.lines[0].quantity = '3';
    expect(workOrderProblem(input, '2026-12-24')).toBeNull();
    expect(inputTotals(input, models)).toEqual({ packs: 3, kwh: 15.36 });
  });
  it('a stock work order needs no customer', () => {
    expect(workOrderProblem({ ...emptyWorkOrder(), kind: 'stock', promised_on: '2026-12-30', lines: [{ pack_model_id: 'm1', quantity: '2' }] }, '2026-12-24')).toBeNull();
  });
});

describe('helpers', () => {
  it('reads the pack number from a traveller label', () => {
    expect(packNumberFromScan(' wo-2026-0001-03 ')).toBe('WO-2026-0001-03');
    expect(packNumberFromScan('https://x/u/ABC')).toBeNull();
  });
  it('formats working time', () => {
    expect(formatMinutes(45)).toBe('45 min');
    expect(formatMinutes(130)).toBe('2 h 10 min');
    expect(formatMinutes(25 * 60)).toBe('1 d 1 h');
    expect(formatMinutes(null)).toBe('—');
  });
});
