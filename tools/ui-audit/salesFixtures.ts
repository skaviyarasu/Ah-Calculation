/** KAN-139: sample packs, dealers and prices for the Price calculator and Dealer prices screens. */
import type { Dealer, DealerPrice, Pack, PriceChange } from '../../src/lib/priceCalculator/index.ts';
import type { DealerPricesApi } from '../../src/components/sales/DealerPrices.tsx';

const packs: Pack[] = [
  { id: 'sp1', chemistry: 'LFP', voltage_v: 48, capacity_ah: 24, gst_pct: 18, active: true },
  { id: 'sp2', chemistry: 'LFP', voltage_v: 48, capacity_ah: 30, gst_pct: 18, active: true },
  { id: 'sp3', chemistry: 'LFP', voltage_v: 60, capacity_ah: 30, gst_pct: 18, active: true },
  { id: 'sp4', chemistry: 'LFP', voltage_v: 72, capacity_ah: 40, gst_pct: 18, active: false },
  { id: 'sp5', chemistry: 'NMC', voltage_v: 48, capacity_ah: 26, gst_pct: 18, active: true },
  { id: 'sp6', chemistry: 'NMC', voltage_v: 60, capacity_ah: 30, gst_pct: 18, active: true },
];
const dealers: Dealer[] = [
  { id: 'dl1', name: 'Sri Balaji EV Motors', city: 'Chennai', phone: '98400 12345', active: true },
  { id: 'dl2', name: 'Kovai E-Mobility', city: 'Coimbatore', phone: null, active: true },
  { id: 'dl3', name: 'Old Town Scooters', city: null, phone: null, active: false },
];
const prices: DealerPrice[] = [
  { dealer_id: 'dl1', pack_id: 'sp1', price: 21500, updated_at: '2026-12-12T05:30:00Z' },
  { dealer_id: 'dl1', pack_id: 'sp2', price: 25000, updated_at: '2026-12-14T06:10:00Z' },
  { dealer_id: 'dl1', pack_id: 'sp5', price: 23999.5, updated_at: '2026-12-10T09:00:00Z' },
  { dealer_id: 'dl2', pack_id: 'sp2', price: 25800, updated_at: '2026-12-11T09:00:00Z' },
];
const history: PriceChange[] = [
  { id: 'h2', dealer_id: 'dl1', pack_id: 'sp2', old_price: 26000, new_price: 25000, changed_by: 'u1', changed_at: '2026-12-14T06:10:00Z' },
  { id: 'h1', dealer_id: 'dl1', pack_id: 'sp2', old_price: null, new_price: 26000, changed_by: 'u1', changed_at: '2026-12-01T06:10:00Z' },
];

export const salesApi: DealerPricesApi = {
  listPacks: async () => structuredClone(packs),
  listDealers: async () => structuredClone(dealers),
  listDealerPrices: async (dealerId?: string) => structuredClone(prices.filter((p) => !dealerId || p.dealer_id === dealerId)),
  listPriceHistory: async (dealerId: string) => structuredClone(history.filter((h) => h.dealer_id === dealerId)),
  savePack: async (p) => ({ id: 'new', ...p }) as Pack,
  saveDealer: async (d) => ({ id: 'new', city: null, phone: null, ...d }) as Dealer,
  setDealerPrice: async () => null,
};
