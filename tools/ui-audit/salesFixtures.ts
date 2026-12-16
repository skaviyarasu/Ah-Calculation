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
import type { LeadNeed } from '../../src/lib/salesLeads/needs.ts';
import type { Order, Target } from '../../src/lib/salesTargets/index.ts';
import type { TargetsApi } from '../../src/components/sales/Targets.tsx';
import type { GoalsApi } from '../../src/components/sales/GoalPlan.tsx';
import type { Goal, GoalPlan as Plan, PlanEvent } from '../../src/lib/salesGoals/index.ts';
const leads: Lead[] = [
  { id: 'ld1', owner_id: 'u-me', name: 'Ravi Kumar', company: 'Sri Balaji EV Motors', phone: '+919876543210', location: 'Madurai', latitude: 9.925201, longitude: 78.119775, created_at: '2026-12-14T06:10:00Z', updated_at: '2026-12-15T06:10:00Z', pack_ids: ['sp2', 'sp3', 'sp5'], lead_type: 'dealer', stage: 'negotiation', expected_close: '2027-01-01', stage_changed_at: '2026-12-15T06:10:00Z', needs: [
    { id: 'nd1', lead_id: 'ld1', voltage_v: 48, capacity_ah: 31.5, quantity: 20, chemistry: 'LFP', use_for: 'E-rickshaw', pack_id: null, created_at: '2026-12-14T06:10:00Z' },
    { id: 'nd2', lead_id: 'ld1', voltage_v: 48, capacity_ah: 30, quantity: 10, chemistry: 'LFP', use_for: null, pack_id: 'sp2', created_at: '2026-12-14T06:11:00Z' },
    { id: 'nd3', lead_id: 'ld1', voltage_v: 60, capacity_ah: 24, quantity: 5, chemistry: null, use_for: 'Scooter', pack_id: null, created_at: '2026-12-14T06:12:00Z' },
  ] },
  { id: 'ld2', owner_id: 'u-me', name: 'Kumar E-Rickshaw Dealers', phone: '9812345678', location: 'Trichy', created_at: '2026-12-13T06:10:00Z', updated_at: '2026-12-13T06:10:00Z', pack_ids: [], stage: 'lead', needs: [] },
  { id: 'ld3', owner_id: 'u-other', name: 'Lakshmi Traders', phone: '9000000001', location: 'Salem', map_link: 'https://maps.app.goo.gl/AbCd123', created_at: '2026-12-12T06:10:00Z', updated_at: '2026-12-12T06:10:00Z', assigned_by: 'u-admin', assigned_at: '2026-12-14T09:00:00Z', pack_ids: ['sp1'], stage: 'lost', lost_reason: 'Bought from a competitor', needs: [{ id: 'nd4', lead_id: 'ld3', voltage_v: 48, capacity_ah: 24, quantity: 4, chemistry: 'LFP', use_for: null, pack_id: 'sp1', created_at: '2026-12-12T06:10:00Z' }] },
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
  // KAN-144
  setLeadStatus: async (id, status) => ({ ...(leads.find((x) => x.id === id) as Lead), ...status }),
  addNeed: async (leadId, need) => ({ ...need, id: 'new-need', lead_id: leadId, pack_id: null, created_at: new Date().toISOString() }),
  updateNeed: async (id, change) => ({ ...(leads.flatMap((l) => l.needs ?? []).find((n) => n.id === id) as LeadNeed), ...change }),
  removeNeed: async () => undefined,
  listStageChances: async () => [
    { stage: 'lead', chance_pct: 10, updated_at: '' },
    { stage: 'prospect', chance_pct: 40, updated_at: '' },
    { stage: 'negotiation', chance_pct: 70, updated_at: '' },
    { stage: 'customer', chance_pct: 100, updated_at: '' },
    { stage: 'lost', chance_pct: 0, updated_at: '' },
  ],
  setStageChance: async () => undefined,
  // KAN-145
  listLeadOrders: async (leadId) => structuredClone(orders.filter((o) => o.lead_id === leadId)),
  placeOrder: async () => structuredClone(orders[0]),
  updateOrder: async (id, change) => ({ ...(orders.find((o) => o.id === id) as Order), ...change }),
  validateOrder: async (id, validation, note) => ({ ...(orders.find((o) => o.id === id) as Order), validation, validation_note: note }),
  deleteOrder: async () => undefined,
};

// KAN-145: sample targets and orders for the Targets screen (December 2026).
const oline = (id: string, pack_id: string, chemistry: 'LFP' | 'NMC', voltage_v: number, capacity_ah: number, quantity: number, rate: number) => ({ id, pack_id, chemistry, voltage_v, capacity_ah, quantity, list_unit_price: Math.round(voltage_v * capacity_ah * rate * 100) / 100 });
const orders: Order[] = [
  { id: 'o1', lead_id: 'ld1', owner_id: 'u-me', order_date: '2026-12-10', value_excl_gst: 320000, list_value: 359856, kwh: 30.24, is_repeat: false, note: 'Dealer price agreed', delivered_on: '2026-12-12', paid_on: null, validation: 'pending', validation_note: null, validated_at: null, created_at: '2026-12-10T06:00:00Z', lead_name: 'Ravi Kumar', lines: [oline('l1', 'sp2', 'LFP', 48, 30, 21, 11.9)] },
  { id: 'o2', lead_id: 'ld1', owner_id: 'u-me', order_date: '2026-12-14', value_excl_gst: 64396.8, list_value: 64396.8, kwh: 4.992, is_repeat: true, note: null, delivered_on: null, paid_on: null, validation: 'validated', validation_note: null, validated_at: '2026-12-15T06:00:00Z', created_at: '2026-12-14T06:00:00Z', lead_name: 'Ravi Kumar', lines: [oline('l2', 'sp5', 'NMC', 48, 26, 4, 12.9)] },
  { id: 'o3', lead_id: 'ld3', owner_id: 'u-other', order_date: '2026-12-03', value_excl_gst: 140000, list_value: 121856, kwh: 10.24, is_repeat: false, note: null, delivered_on: '2026-12-05', paid_on: '2026-12-06', validation: 'discuss', validation_note: 'Above the price list: check the quote', validated_at: '2026-12-04T06:00:00Z', created_at: '2026-12-03T06:00:00Z', lead_name: 'Lakshmi Traders', lines: [oline('l3', 'sp3', 'LFP', 51.2, 100, 2, 11.9)] },
];
const targets: Target[] = [
  { owner_id: 'u-me', month: '2026-12-01', kwh_target: 60, revenue_target: 720000, lfp_kwh: 45, nmc_kwh: 15, updated_at: '2026-12-01T05:00:00Z', updated_by: 'u-admin' },
  { owner_id: 'u-other', month: '2026-12-01', kwh_target: 40, revenue_target: 480000, lfp_kwh: null, nmc_kwh: null, updated_at: '2026-12-01T05:00:00Z', updated_by: 'u-admin' },
];
export const targetsApi: TargetsApi = {
  listTargets: async (month) => structuredClone(targets.filter((t) => t.month === month)),
  setTarget: async (row) => ({ ...row, updated_at: new Date().toISOString(), updated_by: 'u-admin' }),
  listOrders: async (from, to) => structuredClone(orders.filter((o) => (!from || o.order_date >= from) && (!to || o.order_date < to))),
  listOrdersToValidate: async () => structuredClone(orders.filter((o) => o.validation !== 'validated')),
  listSalespeople: async () => [{ user_id: 'u-me', name: 'Anu' }, { user_id: 'u-other', name: 'Bala' }, { user_id: 'u-3', name: 'Chitra' }],
  listLeadOrders: leadsApi.listLeadOrders,
  placeOrder: leadsApi.placeOrder,
  updateOrder: leadsApi.updateOrder,
  validateOrder: leadsApi.validateOrder,
  deleteOrder: leadsApi.deleteOrder,
};

// KAN-146: sample goal plans (December 2026): Anu draft with 2 goals, Bala submitted with 1 goal on a lost lead.
const plans: Plan[] = [
  { owner_id: 'u-me', month: '2026-12-01', status: 'sent_back', admin_comment: 'Add a goal for Kumar E-Rickshaw Dealers', submitted_at: '2026-12-02T05:00:00Z', decided_by: 'u-admin', decided_at: '2026-12-02T08:00:00Z', updated_at: '2026-12-02T08:00:00Z' },
  { owner_id: 'u-other', month: '2026-12-01', status: 'submitted', admin_comment: null, submitted_at: '2026-12-03T05:00:00Z', decided_by: null, decided_at: null, updated_at: '2026-12-03T05:00:00Z' },
];
const goals: Goal[] = [
  { id: 'g1', owner_id: 'u-me', month: '2026-12-01', lead_id: 'ld1', goal_kwh: 51.84, goal_revenue: 600000, close_by: '2026-12-20', note: 'Dealer reorder after demo' },
  { id: 'g2', owner_id: 'u-me', month: '2026-12-01', lead_id: 'ld2', goal_kwh: 10, goal_revenue: 120000, close_by: '2026-12-31', note: null },
  { id: 'g3', owner_id: 'u-other', month: '2026-12-01', lead_id: 'ld3', goal_kwh: 6, goal_revenue: 70000, close_by: '2026-12-10', note: null },
];
const planEvents: PlanEvent[] = [
  { id: 'e2', owner_id: 'u-me', month: '2026-12-01', from_status: 'submitted', to_status: 'sent_back', comment: 'Add a goal for Kumar E-Rickshaw Dealers', goals: 1, goal_kwh: 51.84, changed_by: 'u-admin', changed_at: '2026-12-02T08:00:00Z' },
  { id: 'e1', owner_id: 'u-me', month: '2026-12-01', from_status: 'draft', to_status: 'submitted', comment: null, goals: 1, goal_kwh: 51.84, changed_by: 'u-me', changed_at: '2026-12-02T05:00:00Z' },
];
export const goalsApi: GoalsApi = {
  listPacks: async () => structuredClone(packs),
  listRates: async () => structuredClone(rates),
  listLeads: leadsApi.listLeads,
  listStageChances: leadsApi.listStageChances,
  listSalespeople: targetsApi.listSalespeople,
  listTargets: targetsApi.listTargets,
  listOrders: targetsApi.listOrders,
  listPlans: async (month) => structuredClone(plans.filter((p) => p.month === month)),
  listGoals: async (month) => structuredClone(goals.filter((g) => g.month === month)),
  listPlanEvents: async (month) => structuredClone(planEvents.filter((e) => e.month === month)),
  ensurePlan: async () => structuredClone(plans[0]),
  addGoal: async (row) => ({ ...row, id: 'new-goal', owner_id: 'u-me' }),
  updateGoal: async (id, change) => ({ ...(goals.find((g) => g.id === id) as Goal), ...change }),
  removeGoal: async () => undefined,
  setPlanStatus: async (ownerId, month, status, comment) => ({ ...(plans.find((p) => p.owner_id === ownerId) as Plan), status, admin_comment: comment ?? null }),
};
