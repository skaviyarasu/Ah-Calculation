import type { BillingApi } from '../../src/components/billing/Billing.tsx';
import type { Customer, Dispatch } from '../../src/lib/billing/index.ts';

/** Billing sample data (not real): one waiting 3 days, one without a price, one customer work order, one billed. */
export const BILLING_NOW = Date.parse('2027-01-04T08:30:00Z');
const at = (days: number) => new Date(BILLING_NOW + days * 86400000).toISOString();
export const customers: Customer[] = [
  { id: 'c1', name: 'Kumar Batteries', person: 'Kumar', phone: '9000000001', gstin: '33AAAAA0000A1Z5', address: '12 Sample Street', city: 'Salem', state: 'Tamil Nadu', pin: '636001' },
  { id: 'c2', name: 'Murugan Traders', person: 'Murugan', phone: null, gstin: null, address: null, city: 'Erode', state: null, pin: null },
  ...['Anbu Autos', 'Devi EV', 'Selvi Autos', 'Town Motors', 'West Wheels'].map((name, i) => ({ id: `c${i + 3}`, name, person: null, phone: null, gstin: null, address: null, city: null, state: null, pin: null })),
];
const model = { m1: { pack_model_id: 'm1', chemistry: 'LFP', voltage_v: 51.2, capacity_ah: 100 }, m2: { pack_model_id: 'm2', chemistry: 'LFP', voltage_v: 60.8, capacity_ah: 30 } };
const base = { salesperson: 'Bala', invoice_no: null, invoice_date: null, billed_at: null, billed_by: null };
const list: Dispatch[] = [
  {
    ...base, id: 'd1', number: 'DS-2027-0001', dispatched_at: at(-3), block_id: 'b2', order_number: 'BL-2027-0002', customer_name: 'Kumar Batteries', contact: customers[0],
    lines: [
      { ...model.m1, quantity: 2, unit_price: 48500, replacement_months: 24, service_months: 12, gst_pct: 18, serials: ['GN-24-0117', 'GN-24-0118'] },
      { ...model.m2, quantity: 6, unit_price: 21250.5, replacement_months: 0, service_months: 18, gst_pct: 18, serials: [1, 2, 3, 4, 5, 6].map((n) => `WO-2026-0004-0${n}`) },
    ],
  },
  { ...base, id: 'd2', number: 'DS-2027-0002', dispatched_at: at(-1), block_id: 'b4', order_number: 'BL-2027-0004', customer_name: 'Murugan Traders', contact: null, lines: [{ ...model.m2, quantity: 1, unit_price: null, replacement_months: null, service_months: null, gst_pct: 18, serials: ['SM-00012'] }] },
  { ...base, id: 'd3', number: 'DS-2027-0003', dispatched_at: at(0), block_id: null, order_number: 'WO-2027-0003', salesperson: null, customer_name: 'Selvi Autos', contact: null, lines: [{ ...model.m1, quantity: 1, unit_price: null, replacement_months: null, service_months: null, gst_pct: 18, serials: ['WO-2027-0003-01'] }] },
  { ...base, id: 'd4', number: 'DS-2026-0009', dispatched_at: at(-6), block_id: 'b0', order_number: 'BL-2026-0009', customer_name: 'Murugan', contact: customers[1], lines: [{ ...model.m2, quantity: 2, unit_price: 21000, replacement_months: 24, service_months: 12, gst_pct: 18, serials: ['SM-00002', 'SM-00003'] }], invoice_no: 'G/2026-27/0412', invoice_date: '2026-12-30', billed_at: at(-5), billed_by: 'Kala' },
];
export const billingApi: BillingApi = {
  list: async () => structuredClone(list),
  customers: async () => structuredClone(customers),
  saveCustomer: async (id, c) => {
    if (id) return id;
    customers.push({ id: 'new', ...c });
    return 'new';
  },
  markBilled: async (id, invoice_no, invoice_date) => void Object.assign(list.find((d) => d.id === id) ?? {}, { invoice_no, invoice_date, billed_at: at(0), billed_by: 'Kala' }),
  setDispatchTerms: async (id, customerId, prices, warranty) => {
    const d = list.find((x) => x.id === id);
    if (!d) return;
    d.contact = customers.find((c) => c.id === customerId) ?? null;
    d.lines.forEach((l) => Object.assign(l, { unit_price: prices[l.pack_model_id], replacement_months: warranty[l.pack_model_id].replacement, service_months: warranty[l.pack_model_id].service }));
  },
};
