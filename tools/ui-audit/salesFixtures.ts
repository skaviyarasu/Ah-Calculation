/** KAN-139: sample packs and prices per Wh for the Price calculator and Price per Wh screens. */
import type { Pack, Rate, RateChange } from '../../src/lib/priceCalculator/index.ts';
import type { PriceRatesApi } from '../../src/components/sales/PriceRates.tsx';

const packs: Pack[] = [
  { id: 'sp1', chemistry: 'LFP', voltage_v: 48, capacity_ah: 24, active: true },
  { id: 'sp2', chemistry: 'LFP', voltage_v: 48, capacity_ah: 30, active: true },
  { id: 'sp3', chemistry: 'LFP', voltage_v: 51.2, capacity_ah: 100, active: true },
  { id: 'sp4', chemistry: 'LFP', voltage_v: 72, capacity_ah: 40, active: false },
  { id: 'sp5', chemistry: 'NMC', voltage_v: 48, capacity_ah: 26, active: true },
  { id: 'sp6', chemistry: 'NMC', voltage_v: 60, capacity_ah: 30, active: true },
];
const rates: Rate[] = [
  { chemistry: 'LFP', rate_per_wh: 11.9, gst_pct: 18, updated_at: '2026-12-14T06:10:00Z' },
  { chemistry: 'NMC', rate_per_wh: 12.9, gst_pct: 18, updated_at: '2026-12-12T05:30:00Z' },
];
const history: RateChange[] = [
  { id: 'h3', chemistry: 'LFP', old_rate: 12.4, new_rate: 11.9, old_gst_pct: 18, new_gst_pct: 18, changed_by: 'u1', changed_at: '2026-12-14T06:10:00Z' },
  { id: 'h2', chemistry: 'NMC', old_rate: null, new_rate: 12.9, old_gst_pct: null, new_gst_pct: 18, changed_by: 'u1', changed_at: '2026-12-12T05:30:00Z' },
  { id: 'h1', chemistry: 'LFP', old_rate: null, new_rate: 12.4, old_gst_pct: null, new_gst_pct: 18, changed_by: 'u1', changed_at: '2026-12-01T06:10:00Z' },
];

export const salesApi: PriceRatesApi = {
  listPacks: async () => structuredClone(packs),
  listRates: async () => structuredClone(rates),
  listRateHistory: async () => structuredClone(history),
  savePack: async (p) => ({ id: 'new', ...p }) as Pack,
  setRate: async () => null,
};

// KAN-141: sample leads for the Leads screens (u-me = the signed-in salesperson).
import type { LeadsApi } from '../../src/components/sales/Leads.tsx';
import type { Lead, SentPriceList } from '../../src/lib/salesLeads/index.ts';
const leads: Lead[] = [
  { id: 'ld1', owner_id: 'u-me', name: 'Ravi Kumar', company: 'Sri Balaji EV Motors', phone: '+919876543210', location: 'Madurai', latitude: 9.925201, longitude: 78.119775, created_at: '2026-12-14T06:10:00Z', updated_at: '2026-12-15T06:10:00Z', pack_ids: ['sp2', 'sp3', 'sp5'] },
  { id: 'ld2', owner_id: 'u-me', name: 'Kumar E-Rickshaw Dealers', phone: '9812345678', location: 'Trichy', created_at: '2026-12-13T06:10:00Z', updated_at: '2026-12-13T06:10:00Z', pack_ids: [] },
  { id: 'ld3', owner_id: 'u-other', name: 'Lakshmi Traders', phone: '9000000001', location: 'Salem', map_link: 'https://maps.app.goo.gl/AbCd123', created_at: '2026-12-12T06:10:00Z', updated_at: '2026-12-12T06:10:00Z', assigned_by: 'u-admin', assigned_at: '2026-12-14T09:00:00Z', pack_ids: ['sp1'] },
];
const line = (label: string, chemistry: 'LFP' | 'NMC', v: number, ah: number, rate: number) => {
  const price = Math.round(v * ah * rate * 100) / 100;
  const gst = Math.round(price * 18) / 100;
  return { label, chemistry, voltage_v: v, capacity_ah: ah, wh: v * ah, rate_per_wh: rate, price, gst_pct: 18, gst, with_gst: Math.round((price + gst) * 100) / 100 };
};
const sentLists: SentPriceList[] = [
  { id: 'pl2', lead_id: 'ld1', made_by: 'u-me', made_by_name: 'Anu', made_at: '2026-12-15T07:30:00Z', list_date: '2026-12-15', valid_until: '2026-12-22', sent_how: 'shared', resent_from: null, lead_name: 'Ravi Kumar', lead_company: 'Sri Balaji EV Motors', lead_phone: '+919876543210', lead_location: 'Madurai', lines: [line('LFP 48 V 30 Ah', 'LFP', 48, 30, 11.9), line('LFP 51.2 V 100 Ah', 'LFP', 51.2, 100, 11.9), line('NMC 48 V 26 Ah', 'NMC', 48, 26, 12.9)] },
  { id: 'pl1', lead_id: 'ld1', made_by: 'u-me', made_by_name: 'Anu', made_at: '2026-12-01T05:00:00Z', list_date: '2026-12-01', valid_until: '2026-12-08', sent_how: 'downloaded', resent_from: null, lead_name: 'Ravi Kumar', lead_company: 'Sri Balaji EV Motors', lead_phone: '+919876543210', lead_location: 'Madurai', lines: [line('LFP 48 V 30 Ah', 'LFP', 48, 30, 12.4)] },
];
export const leadsApi: LeadsApi = {
  listPacks: async () => structuredClone(packs),
  listRates: async () => structuredClone(rates),
  listLeads: async () => structuredClone(leads),
  addLead: async (l) => ({ ...leads[1], ...l, id: 'new', pack_ids: [] }),
  addLeads: async (l) => l.length,
  updateLead: async (id, l) => ({ ...(leads.find((x) => x.id === id) as Lead), ...l }),
  deleteLead: async () => undefined,
  addLeadPack: async () => undefined,
  removeLeadPack: async () => undefined,
  listOwnerNames: async () => ({ 'u-me': 'Anu', 'u-other': 'Bala' }),
  listSalespeople: async () => [{ user_id: 'u-me', name: 'Anu' }, { user_id: 'u-other', name: 'Bala' }, { user_id: 'u-3', name: 'Chitra' }],
  assignLeads: async (ids) => ids.length,
  listPriceLists: async () => structuredClone(sentLists),
  addPriceList: async (row) => ({ ...row, id: 'new', made_by: 'u-me', made_at: new Date().toISOString() }),
};
