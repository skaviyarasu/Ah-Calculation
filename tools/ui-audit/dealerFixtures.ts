import type { DealersApi } from '../../src/components/dealers/dealerParts.tsx';
import type { DealerBattery, DealerLogin } from '../../src/lib/dealers/index.ts';
import { customers } from './billingFixtures.ts';

/** Dealers sample data (not real): one follow-up late, one due soon, one with a problem, one dealer more than a week behind. */
export const DEALERS_NOW = Date.parse('2027-01-04T08:30:00Z');
const model = { chemistry: 'LFP', voltage_v: 60.8, capacity_ah: 30 };
const a = { ...model, dealer_id: 'c1', dealer_name: 'Kumar Batteries', received_on: '2026-09-20' };
const sale = (id: string, name: string, sold_on: string, next_follow_up: string | null) => ({
  id, name, phone: '9000000011', address: '4 Sample Street, Salem', vehicle: 'Sample scooter TN 00 AA 0001', sold_on, warranty_until: `${Number(sold_on.slice(0, 4)) + 3}${sold_on.slice(4)}`, card_path: `${id}/x.jpg`, next_follow_up, contacts: [],
});
const list: DealerBattery[] = [
  { ...a, id: 'u1', serial: 'GN-26-0101', sale: null },
  { ...a, id: 'u2', serial: 'GN-26-0102', sale: null },
  { ...a, id: 'u3', serial: 'GN-26-0103', sale: sale('s3', 'Ravi', '2026-10-01', '2027-01-01') },
  { ...a, id: 'u4', serial: 'GN-26-0104', sale: sale('s4', 'Meena', '2026-10-08', '2027-01-08') },
  { ...a, id: 'u5', serial: 'GN-26-0105', sale: { ...sale('s5', 'Selvam', '2026-09-28', '2027-03-28'), contacts: [{ on: '2026-12-28', how: 'call', result: 'problem', note: 'Range is lower than before' }, { on: '2026-12-27', how: 'whatsapp', result: 'no_answer', note: null }] } },
  { ...a, dealer_id: 'c2', dealer_name: 'Murugan Traders', id: 'u6', serial: 'GN-26-0106', sale: sale('s6', 'Latha', '2026-09-22', '2026-12-22') },
];
const logins: DealerLogin[] = [
  { user_id: 'l1', name: 'Kumar', email: 'kumar@example.com', contact_id: 'c1', last_sign_in: '2027-01-02T05:00:00Z' },
  { user_id: 'l2', name: 'Murugan', email: 'murugan@example.com', contact_id: null, last_sign_in: null },
];
const saleOf = (id: string) => list.find((b) => b.sale?.id === id)?.sale;
const api = (own: boolean): DealersApi => ({
  load: async () => structuredClone({ dealer: own ? 'Kumar Batteries' : null, warranty: { name: 'Standard warranty', months: 36, terms: null }, batteries: list.filter((b) => !own || b.dealer_id === 'c1') }),
  customers: async () => structuredClone(customers),
  logins: async () => structuredClone(logins),
  uploadCard: async (id) => `${id}/new.jpg`,
  getCard: async () => new Blob([Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='), (c) => c.charCodeAt(0))], { type: 'image/png' }),
  registerSale: async (id, buyer, sold_on, card_path) => void Object.assign(list.find((b) => b.id === id) ?? {}, { sale: { ...sale(`s-${id}`, buyer.name, sold_on, '2027-04-04'), ...buyer, card_path } }),
  changeCustomer: async (id, buyer) => void Object.assign(saleOf(id) ?? {}, buyer),
  followUp: async (id, how, result, note) => {
    const s = saleOf(id);
    if (!s) return;
    s.contacts.unshift({ on: '2027-01-04', how, result, note: note || null });
    if (result !== 'no_answer') s.next_follow_up = result === 'stop' ? null : '2027-04-01';
  },
  cancelSale: async (id) => list.forEach((b) => b.sale?.id === id && (b.sale = null)),
  linkLogin: async (userId, contactId) => logins.forEach((l) => l.user_id === userId && (l.contact_id = contactId)),
});
export const dealerApi = api(true);
export const dealersApi = api(false);
