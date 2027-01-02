import { describe, expect, it } from 'vitest';
import type { Customer, Dispatch, DispatchLine, OrderTerms } from '../../src/lib/billing/index.ts';
import { EMPTY_CUSTOMER, billed, customerInput, customerProblem, daysSince, dispatchTotal, findCustomers, hasAllPrices, invoiceText, priceValue, sameName, taxParts, taxPlace, termsProblem, toBill, todayInIndia, warrantyOnInvoice, warrantyText, warrantyValue } from '../../src/lib/billing/index.ts';

const line = (quantity: number, unit_price: number | null, gst_pct = 18, more: Partial<DispatchLine> = {}): DispatchLine => ({ pack_model_id: 'm1', chemistry: 'LFP', voltage_v: 60.8, capacity_ah: 30, quantity, unit_price, gst_pct, replacement_months: unit_price === null ? null : 24, service_months: unit_price === null ? null : 12, serials: ['GN-1', 'SM-00002'], ...more });
const ravi: Customer = { id: 'c1', name: 'Ravi Motors', person: 'Ravi', phone: '9840012345', gstin: '33ABCDE1234F1Z5', address: '12 Main Road', city: 'Salem', state: 'Tamil Nadu', pin: '636001' };
const dispatch = (id: string, left: string, billedAt: string | null = null, lines = [line(2, 40000)]): Dispatch => ({
  id, number: `DS-${id}`, dispatched_at: left, block_id: 'b', order_number: 'BL-2027-0001', salesperson: 'Asha', customer_name: 'ravi', contact: ravi, lines, invoice_no: billedAt ? 'G/1' : null, invoice_date: null, billed_at: billedAt, billed_by: null,
});

describe('price and customer of an order', () => {
  it('reads a price with commas, refuses 0, text and more than 2 decimals', () => {
    expect(['42,500.50', '₹ 42500', '0', '', '12k', '1.234', '-5'].map(priceValue)).toEqual([42500.5, 42500, null, null, null, null, null]);
  });
  it('needs a saved customer and a price for every battery', () => {
    expect(termsProblem('', ['a'], { a: '5' }, {})).toMatch(/Choose the dealer/);
    expect(termsProblem('c', ['a', 'b'], { a: '5' }, {})).toMatch(/Type the price/);
    const w = { replacement: '24', service: '12' };
    expect(termsProblem('c', ['a', 'b'], { a: '5', b: '6' }, { a: w })).toMatch(/warranty months/);
    expect(termsProblem('c', ['a', 'b'], { a: '5', b: '6' }, { a: w, b: { replacement: '0', service: '6' } })).toBeNull();
    const terms: OrderTerms = { block_id: 'b', contact_id: 'c', contact_name: 'X', prices: { a: 5 }, warranty: { a: { replacement: 24, service: 12 } }, dispatched: 0, billed: 0, invoices: null };
    expect([hasAllPrices(terms, ['a']), hasAllPrices(terms, ['a', 'b']), hasAllPrices({ ...terms, contact_id: null }, ['a']), hasAllPrices(undefined, [])]).toEqual([true, false, false, false]);
  });
  it('checks only what is filled in; the name is a must', () => {
    expect(customerProblem(EMPTY_CUSTOMER)).toMatch(/name/);
    expect(customerProblem({ ...EMPTY_CUSTOMER, name: 'X' })).toBeNull();
    expect(customerProblem(customerInput(ravi))).toBeNull();
    expect(customerProblem({ ...EMPTY_CUSTOMER, name: 'X', gstin: '33ABC' })).toMatch(/GSTIN/);
    expect(customerProblem({ ...EMPTY_CUSTOMER, name: 'X', gstin: '33 abcde1234f 1z5' })).toBeNull();
    expect(customerProblem({ ...EMPTY_CUSTOMER, name: 'X', phone: '12' })).toMatch(/phone/);
    expect(customerProblem({ ...EMPTY_CUSTOMER, name: 'X', pin: '012345' })).toMatch(/PIN/);
  });
  it('finds a customer by name, phone or GSTIN', () => {
    expect([findCustomers([ravi], 'motor').length, findCustomers([ravi], '98400').length, findCustomers([ravi], '33abc').length, findCustomers([ravi], 'kumar').length, findCustomers([ravi], ' ').length]).toEqual([1, 1, 1, 0, 1]);
    expect(sameName([ravi], ' ravi motors ')?.id).toBe('c1');
  });
});

describe('a dispatch to bill', () => {
  it('adds value, GST per rate and total to the paisa', () => {
    expect(dispatchTotal([line(4, 40000.5), line(1, 100, 5)])).toEqual({ quantity: 5, value: 160102, gst: 28805.36, total: 188907.36 });
    expect(dispatchTotal([line(3, 0.1)])).toEqual({ quantity: 3, value: 0.3, gst: 0.05, total: 0.35 });
  });
  it('has no value while a price is missing', () => {
    expect(dispatchTotal([line(4, 40000), line(1, null)])).toMatchObject({ quantity: 5, value: null });
  });
  it('writes everything Busy needs', () => {
    expect(invoiceText(dispatch('1', '2027-01-01T05:00:00Z'))).toBe(
      ['Ravi Motors', 'GSTIN: 33ABCDE1234F1Z5', '12 Main Road, Salem, Tamil Nadu, 636001', 'Phone: 9840012345', 'Dispatch DS-1, order BL-2027-0001', '', 'LFP 60.8 V 30 Ah x 2 @ 40000.00 = 80000.00 + 18% GST', 'Serial numbers: GN-1, SM-00002', 'BATTERY COVERS 3 YEARS WARRANTY', '2 YEARS REPLACEMENT WARRANTY', '1 YEAR SERVICE WARRANTY', 'EVERY 3 MONTHS BATTERY HEALTH', 'NEED TO CHECK', 'NEED YOUR SUPPORT WITHOUT FAIL', 'IF NOT WARRANTY IS VOID', 'WARRANTY WILL NOT COVER', 'INCASE OF WATER LOGGED', 'SHORT CIRCUIT PACK OPENED', '', 'Before GST: 80000.00', 'CGST: 7200.00', 'SGST: 7200.00', 'Total: 94400.00'].join('\n'),
    );
  });
  it('lists the oldest to bill first and the newest billed first', () => {
    const list = [dispatch('2', '2027-01-02T05:00:00Z'), dispatch('1', '2027-01-01T05:00:00Z'), dispatch('3', '2027-01-01T05:00:00Z', '2027-01-03T05:00:00Z'), dispatch('4', '2027-01-01T05:00:00Z', '2027-01-04T05:00:00Z')];
    expect([toBill(list).map((d) => d.id), billed(list).map((d) => d.id)]).toEqual([['1', '2'], ['4', '3']]);
  });
  it('counts days by the date in India', () => {
    // 00:10 on 2 Jan in India
    const now = Date.parse('2027-01-01T18:40:00Z');
    expect([todayInIndia(now), daysSince('2027-01-01T18:20:00Z', now), daysSince('2027-01-01T18:35:00Z', now)]).toEqual(['2027-01-02', 1, 0]);
  });
  it('splits the GST as the Busy invoice does: CGST and SGST in Tamil Nadu, IGST elsewhere', () => {
    expect([taxPlace(ravi), taxPlace({ ...ravi, gstin: '29ABCDE1234F1Z5' }), taxPlace({ ...ravi, gstin: null, state: 'Tamilnadu' }), taxPlace({ ...ravi, gstin: null, state: 'Kerala' }), taxPlace({ ...ravi, gstin: null, state: null }), taxPlace(null)]).toEqual(['same', 'other', 'same', 'other', null, null]);
    const t = dispatchTotal([line(1, 31200)], 'same');
    expect(t).toMatchObject({ value: 31200, gst: 5616, total: 36816 });
    expect(taxParts(t.gst, 'same')).toEqual([{ label: 'CGST', amount: 2808 }, { label: 'SGST', amount: 2808 }]);
    expect(taxParts(t.gst, 'other')).toEqual([{ label: 'IGST', amount: 5616 }]);
    expect(dispatchTotal([line(1, 100.1)], 'same').gst).toBe(18.02);
  });
  it('reads the typed warranty and writes it as on the Busy invoice', () => {
    expect([['24', '12'], ['0', '6'], ['0', '0'], ['24', ''], ['2y', '1'], ['200', '100']].map(([replacement, service]) => warrantyValue({ replacement, service }))).toEqual([{ replacement: 24, service: 12 }, { replacement: 0, service: 6 }, null, null, null, null]);
    expect([warrantyText({ replacement: 24, service: 12 }), warrantyText({ replacement: 0, service: 1 }), warrantyText({ replacement: 12, service: 0 })]).toEqual(['24 months replacement, then 12 months service', '1 month service', '12 months replacement']);
    expect(warrantyOnInvoice({ replacement: 12, service: 6 }).slice(0, 3)).toEqual(['BATTERY COVERS 18 MONTHS WARRANTY', '1 YEAR REPLACEMENT WARRANTY', '6 MONTHS SERVICE WARRANTY']);
    expect(warrantyOnInvoice({ replacement: 0, service: 12 }).slice(0, 3)).toEqual(['BATTERY COVERS 1 YEAR WARRANTY', '1 YEAR SERVICE WARRANTY', 'EVERY 3 MONTHS BATTERY HEALTH']);
  });
});
