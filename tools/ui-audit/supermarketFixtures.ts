import type { SupermarketApi, SupermarketData } from '../../src/components/supermarket/Supermarket.tsx';

import { billingApi } from './billingFixtures.ts';

/** Supermarket sample data (not real): two battery models with stock, one without; a block, a confirmed order, an ended one. */
export const SUPERMARKET_NOW = Date.parse('2026-12-30T08:30:00Z');
const at = (min: number) => new Date(SUPERMARKET_NOW + min * 60000).toISOString();
const unit = (n: number, pack_model_id: string, stage: 'finished' | 'before_packing', more: Partial<SupermarketData['units'][number]> = {}) => ({
  id: `u${n}`, number: `SM-${String(n).padStart(5, '0')}`, serial: null, pack_model_id, stage, reserved: false, block_id: null, mf_pack_id: null, on_line: false, ...more,
});
const data: SupermarketData = {
  models: [
    { id: 'm1', chemistry: 'LFP', voltage_v: 51.2, capacity_ah: 100, active: true },
    { id: 'm2', chemistry: 'LFP', voltage_v: 60.8, capacity_ah: 30, active: true },
    { id: 'm3', chemistry: 'NMC', voltage_v: 48, capacity_ah: 30, active: true },
  ],
  stock: [
    { pack_model_id: 'm1', stage: 'finished', free: 1, blocked: 2, reserved: 1 },
    { pack_model_id: 'm1', stage: 'before_packing', free: 2, blocked: 0, reserved: 1 },
    { pack_model_id: 'm2', stage: 'finished', free: 4, blocked: 0, reserved: 0 },
  ],
  blocks: [
    { id: 'b1', number: 'BL-2026-0003', customer_name: 'Sri Balaji EV Motors', note: 'Needs them on Friday', status: 'blocked', expires_at: at(42), blocked_by: 'u-me', created_at: at(-18), end_reason: null },
    { id: 'b2', number: 'BL-2026-0002', customer_name: 'Kumar Batteries', note: null, status: 'confirmed', expires_at: at(-60), blocked_by: 'u-2', created_at: at(-120), end_reason: null },
    { id: 'b4', number: 'BL-2026-0004', customer_name: 'Murugan Traders', note: null, status: 'confirmed', expires_at: at(-30), blocked_by: 'u-me', created_at: at(-40), end_reason: null },
    { id: 'b3', number: 'BL-2026-0001', customer_name: 'Selvi Autos', note: null, status: 'released', expires_at: at(-300), blocked_by: 'u-me', created_at: at(-360), end_reason: 'The hour ran out' },
  ],
  lines: [
    { block_id: 'b1', pack_model_id: 'm1', wanted: 5, blocked: 2 },
    { block_id: 'b2', pack_model_id: 'm1', wanted: 1, blocked: 1 },
    { block_id: 'b4', pack_model_id: 'm3', wanted: 10, blocked: 0 },
    { block_id: 'b3', pack_model_id: 'm2', wanted: 2, blocked: 2 },
  ],
  requests: [
    { block_id: 'b2', status: 'released', cancel_reason: null, needed_on: null, short: false, work_order: 'WO-2026-0012', promised_on: '2027-01-06', made: 1, total: 3 },
    { block_id: 'b4', status: 'open', cancel_reason: null, needed_on: '2027-01-08', short: true, work_order: null, promised_on: null, made: 0, total: 0 },
  ],
  units: [
    unit(1, 'm1', 'finished', { block_id: 'b1', serial: 'GN-24-0117' }), unit(2, 'm1', 'finished', { block_id: 'b1' }), unit(3, 'm1', 'finished', { block_id: 'b2' }),
    unit(4, 'm1', 'finished'), unit(5, 'm1', 'before_packing'), unit(6, 'm1', 'before_packing'),
    unit(7, 'm1', 'before_packing', { number: 'WO-2026-0004-01', reserved: true, mf_pack_id: 'p1', on_line: true }),
    ...[8, 9, 10, 11].map((n) => unit(n, 'm2', 'finished')),
  ],
  terms: [
    { block_id: 'b1', contact_id: null, contact_name: null, prices: {}, warranty: {}, dispatched: 0, billed: 0, invoices: null },
    { block_id: 'b2', contact_id: 'c1', contact_name: 'Kumar Batteries', prices: { m1: 48500 }, warranty: { m1: { replacement: 24, service: 12 } }, dispatched: 2, billed: 1, invoices: 'G/2026-27/0412' },
    { block_id: 'b4', contact_id: null, contact_name: null, prices: {}, warranty: {}, dispatched: 0, billed: 0, invoices: null },
    { block_id: 'b3', contact_id: null, contact_name: null, prices: {}, warranty: {}, dispatched: 0, billed: 0, invoices: null },
  ],
  names: { 'u-me': 'Anu', 'u-2': 'Bala' },
};

const noop = async () => undefined;
export const supermarketApi: SupermarketApi = {
  load: async () => structuredClone(data),
  customers: billingApi.customers,
  saveCustomer: billingApi.saveCustomer,
  setTerms: async (id, contact_id, prices, warranty) => void Object.assign(data.terms.find((t) => t.block_id === id) ?? {}, { contact_id, prices, warranty }),
  block: async () => 'b9', confirm: async (id) => void Object.assign(data.blocks.find((b) => b.id === id) ?? {}, { status: 'confirmed' }), askWorkOrder: async () => 'b9', release: noop, extend: noop, loadStock: async (_m, _s, n) => n, markPacked: noop, dispatch: noop, remove: noop, free: noop,
};
export const SALES = { canBlock: true, canLead: false, canManage: false, canPack: false };
export const PLANNER = { canBlock: false, canLead: false, canManage: true, canPack: true };
export const EVERYTHING = { canBlock: true, canLead: true, canManage: true, canPack: true };
