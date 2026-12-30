/** KAN-231: a sample pack line for the Production line screen (fixed "now", so forecasts are stable). */
import { planning } from './materialsFixtures.ts';
import type { LineData, ProductionApi } from '../../src/components/production/productionParts.tsx';
import type { Pack, StageLog } from '../../src/lib/production/index.ts';

export const PRODUCTION_NOW = Date.parse('2026-12-24T08:30:00Z'); // 14:00 IST
const at = (minAgo: number) => new Date(PRODUCTION_NOW - minAgo * 60000).toISOString();

const stages = [
  { id: 's1', code: 'assembly', name: 'Assembly and balancing', seq: 10, on_line: true, budget_minutes: 60, parallel: 1 },
  { id: 's2', code: 'welding', name: 'Spot welding', seq: 20, on_line: true, budget_minutes: 30, parallel: 1 },
  { id: 's3', code: 'bms', name: 'BMS installation', seq: 30, on_line: true, budget_minutes: 40, parallel: 1 },
  { id: 's4', code: 'ageing', name: 'Ageing test', seq: 40, on_line: true, budget_minutes: 300, parallel: 2 },
  { id: 's5', code: 'packing', name: 'Packing and stickering', seq: 50, on_line: true, budget_minutes: 30, parallel: 1 },
  { id: 's9', code: 'dismantling', name: 'Dismantling', seq: 90, on_line: false, budget_minutes: null, parallel: 1 },
] as LineData['stages'];

const workOrders: LineData['workOrders'] = [
  { id: 'w1', number: 'WO-2026-0001', kind: 'customer', customer_name: 'Sri Balaji EV Motors', customer_phone: '9876543210', promised_on: '2026-12-26', original_promised_on: '2026-12-26', note: 'Fleet of delivery scooters', status: 'open', cancel_reason: null, created_at: at(3000), done_at: null },
  { id: 'w2', number: 'WO-2026-0002', kind: 'customer', customer_name: 'Ravi Kumar', customer_phone: null, promised_on: '2026-12-24', original_promised_on: '2026-12-24', note: null, status: 'open', cancel_reason: null, created_at: at(1500), done_at: null },
  { id: 'w3', number: 'WO-2026-0003', kind: 'stock', customer_name: null, customer_phone: null, promised_on: '2026-12-31', original_promised_on: '2026-12-31', note: null, status: 'open', cancel_reason: null, created_at: at(600), done_at: null },
  { id: 'w0', number: 'WO-2026-0000', kind: 'customer', customer_name: 'Lakshmi Builders', customer_phone: null, promised_on: '2026-12-22', original_promised_on: '2026-12-22', note: null, status: 'done', cancel_reason: null, created_at: at(6000), done_at: at(2900) },
];

const lines: LineData['lines'] = [
  { id: 'l1', work_order_id: 'w1', pack_model_id: 'm1', chemistry: 'LFP', voltage_v: 51.2, capacity_ah: 100, quantity: 4 },
  { id: 'l2', work_order_id: 'w2', pack_model_id: 'm2', chemistry: 'NMC', voltage_v: 48, capacity_ah: 30, quantity: 1 },
  { id: 'l3', work_order_id: 'w3', pack_model_id: 'm2', chemistry: 'NMC', voltage_v: 48, capacity_ah: 30, quantity: 3 },
  { id: 'l0', work_order_id: 'w0', pack_model_id: 'm1', chemistry: 'LFP', voltage_v: 51.2, capacity_ah: 100, quantity: 5 },
];

const pk = (id: string, number: string, wo: string, line: string, stage: string | null, kwh: number, extra: Partial<Pack> = {}): Pack => ({
  id, number, work_order_id: wo, line_id: line, stage_id: stage, status: stage ? 'in_line' : 'done', kwh, replaces_pack_id: null, failed_reason: null, created_at: at(3000), done_at: null, ...extra,
});
const packs: Pack[] = [
  pk('p1', 'WO-2026-0001-01', 'w1', 'l1', 's5', 5.12),
  pk('p2', 'WO-2026-0001-02', 'w1', 'l1', 's4', 5.12),
  pk('p3', 'WO-2026-0001-03', 'w1', 'l1', 's4', 5.12),
  pk('p4', 'WO-2026-0001-04', 'w1', 'l1', 's9', 5.12, { status: 'dismantling', failed_reason: '93.1 Ah = 93.1%' }),
  pk('p5', 'WO-2026-0001-05', 'w1', 'l1', 's1', 5.12, { replaces_pack_id: 'p4', created_at: at(200) }),
  pk('p6', 'WO-2026-0002-01', 'w2', 'l2', 's3', 1.44, { created_at: at(1500) }),
  pk('p7', 'WO-2026-0003-01', 'w3', 'l3', 's2', 1.44, { created_at: at(600) }),
  pk('p8', 'WO-2026-0003-02', 'w3', 'l3', 's2', 1.44, { created_at: at(600) }),
  pk('p9', 'WO-2026-0003-03', 'w3', 'l3', 's1', 1.44, { created_at: at(600) }),
  pk('p0', 'WO-2026-0000-01', 'w0', 'l0', null, 5.12, { created_at: at(6000), done_at: at(2900) }),
  // KAN-244: packed packs on earlier days and today, for the Output tab.
  pk('p10', 'WO-2026-0000-02', 'w0', 'l0', null, 5.12, { created_at: at(6000), done_at: at(90) }),
  pk('p11', 'WO-2026-0000-03', 'w0', 'l0', null, 5.12, { created_at: at(6000), done_at: at(1500) }),
  pk('p12', 'WO-2026-0000-04', 'w0', 'l0', null, 5.12, { created_at: at(6000), done_at: at(1560) }),
  pk('p13', 'WO-2026-0000-05', 'w0', 'l0', null, 5.12, { created_at: at(14500), done_at: at(14000) }),
];

const lg = (id: string, pack: string, stage: string, startAgo: number, endAgo: number | null, by = 'u1', note: string | null = null): StageLog => ({
  id, pack_id: pack, stage_id: stage, started_at: at(startAgo), started_by: by, ended_at: endAgo === null ? null : at(endAgo), ended_by: endAgo === null ? null : by, note,
});
const logs: StageLog[] = [
  // KAN-245: an older pack (about 10 days ago) as history for the Times tab.
  lg('h1', 'p13', 's1', 14400, 14350), lg('h2', 'p13', 's2', 14340, 14320), lg('h3', 'p13', 's3', 14300, 14270), lg('h4', 'p13', 's4', 14260, 14040, 'u2'), lg('h5', 'p13', 's5', 14030, 14000),
  lg('a1', 'p0', 's1', 5900, 5845), lg('a2', 'p0', 's2', 5840, 5815), lg('a3', 'p0', 's3', 5810, 5770), lg('a4', 'p0', 's4', 5760, 5470, 'u2'), lg('a5', 'p0', 's5', 2930, 2900),
  lg('b1', 'p1', 's1', 2950, 2890), lg('b2', 'p1', 's2', 2880, 2850), lg('b3', 'p1', 's3', 2840, 2800), lg('b4', 'p1', 's4', 2790, 2480, 'u2'),
  lg('c1', 'p2', 's1', 2880, 2815), lg('c2', 'p2', 's2', 2810, 2785), lg('c3', 'p2', 's3', 2780, 2735), lg('c4', 'p2', 's4', 380, null, 'u2'),
  lg('d1', 'p3', 's1', 2810, 2750), lg('d2', 'p3', 's2', 2745, 2715), lg('d3', 'p3', 's3', 2700, 2660),
  lg('e1', 'p4', 's1', 2740, 2690), lg('e2', 'p4', 's2', 2680, 2650), lg('e3', 'p4', 's3', 2640, 2600), lg('e4', 'p4', 's4', 2590, 220, 'u2', 'Failed: 93.1 Ah = 93.1%'),
  lg('f1', 'p6', 's1', 1400, 1340), lg('f2', 'p6', 's2', 1330, 1300), lg('f3', 'p6', 's3', 70, null),
  lg('g1', 'p7', 's1', 500, 440), lg('g2', 'p8', 's1', 430, 365), lg('g3', 'p7', 's2', 40, null),
];

const data: LineData = {
  stages,
  workOrders,
  lines,
  packs,
  logs,
  names: { u1: 'Arun', u2: 'Banu' },
  models: [
    { id: 'm1', chemistry: 'LFP', voltage_v: 51.2, capacity_ah: 100, active: true },
    { id: 'm2', chemistry: 'NMC', voltage_v: 48, capacity_ah: 30, active: true },
  ],
  calendars: [
    {
      id: 'cal', branch_id: null, time_zone: 'Asia/Kolkata', holidays: [],
      hours: [1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, opens: '09:30', closes: '18:00', break_start: '13:00', break_end: '13:30' })),
    },
  ] as LineData['calendars'],
};

const noop = async () => undefined;
export const productionApi: ProductionApi = {
  loadLine: async () => structuredClone(data),
  startStage: noop,
  finishStage: noop,
  failAgeing: noop,
  loadPlanning: async () => structuredClone(planning),
  createWorkOrder: async () => 'w9',
  keepWorkOrderWaiting: noop,
  releaseRequest: async () => 'w9',
  cancelRequest: noop,
  updateWorkOrder: noop,
  cancelWorkOrder: noop,
  correctLog: noop,
  saveStage: noop,
};
