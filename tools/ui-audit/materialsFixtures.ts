import type { MaterialsApi } from '../../src/components/materials/Materials.tsx';
import type { PlanningData } from '../../src/lib/materials/index.ts';

/** Materials sample data (not real): one battery with a recipe and one without; a request that waits, one that is ready. */
const material = (id: string, name: string, kind: PlanningData['materials'][number]['kind'], unit: PlanningData['materials'][number]['unit'] = 'pcs', low_level: number | null = null, is_active = true) => ({ id, name, kind, unit, low_level, is_active });
const request = (n: number, customer_name: string, more: Partial<PlanningData['requests'][number]>): PlanningData['requests'][number] => ({
  id: `r${n}`, number: `WR-2026-000${n}`, kind: 'customer', customer_name, customer_phone: null, needed_on: null, note: null, status: 'open', block_id: null, work_order_id: null, short_reason: null, cancel_reason: null, created_at: '2026-12-24T05:00:00Z', ...more,
});
const progress = (n: number, asked_by: string, short: boolean) => ({ request_id: `r${n}`, asked_by, short, work_order: null, promised_on: null, made: 0, total: 0, order_cancelled: false });
export const planning: PlanningData = {
  models: [
    { id: 'm1', chemistry: 'LFP', voltage_v: 51.2, capacity_ah: 100, active: true },
    { id: 'm2', chemistry: 'NMC', voltage_v: 48, capacity_ah: 30, active: true },
  ],
  materials: [
    material('c1', 'Cell LFP 3.2 V 15 Ah', 'cell', 'pcs', 500),
    material('c2', 'Cell NMC 3.7 V 2.6 Ah', 'cell'),
    material('b1', 'BMS 16S 100 A', 'bms', 'pcs', 10),
    material('s1', 'Nickel strip 8 mm', 'strip', 'm'),
    material('k1', 'Metal case 51.2 V', 'case'),
    material('x1', 'Old connector', 'connector', 'pcs', null, false),
  ],
  stock: [
    { material_id: 'c1', on_hand: 850, reserved: 200, counted: true },
    { material_id: 'c2', on_hand: -40, reserved: 0, counted: true },
    { material_id: 'b1', on_hand: 12, reserved: 3, counted: true },
    { material_id: 's1', on_hand: 62.5, reserved: 7.5, counted: true },
    { material_id: 'k1', on_hand: 0, reserved: 0, counted: false },
  ],
  recipe: [
    { pack_model_id: 'm1', material_id: 'c1', quantity: 80 },
    { pack_model_id: 'm1', material_id: 'b1', quantity: 1 },
    { pack_model_id: 'm1', material_id: 's1', quantity: 2.5 },
  ],
  requests: [request(1, 'Murugan Traders', { needed_on: '2027-01-08', block_id: 'b4', note: 'For the new showroom' }), request(2, 'Selvi Autos', { needed_on: '2027-01-12', block_id: 'b5' })],
  requestLines: [{ request_id: 'r1', pack_model_id: 'm1', quantity: 10 }, { request_id: 'r2', pack_model_id: 'm1', quantity: 2 }],
  progress: [progress(1, 'Anu', true), progress(2, 'Bala', false)],
};

const noop = async () => undefined;
export const materialsApi: MaterialsApi = {
  load: async () => structuredClone(planning),
  history: async () => [
    { id: 'h1', kind: 'used', quantity: -80, note: null, pack_number: 'WO-2026-0011-01', person: 'Arun', created_at: '2026-12-24T06:00:00Z' },
    { id: 'h2', kind: 'received', quantity: 400, note: 'Bill 118', pack_number: null, person: 'Devi', created_at: '2026-12-23T06:00:00Z' },
  ],
  saveMaterial: noop, count: noop, add: noop, saveRecipe: noop,
};
