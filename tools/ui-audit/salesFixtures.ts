/** KAN-139: sample packs and prices per Wh for the Price calculator and Price per Wh screens. */
import type { Pack, Rate, RateChange, Warranty } from '../../src/lib/priceCalculator/index.ts';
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
// KAN-232: warranty options with their prices
const warranties: Warranty[] = [
  { id: 'w1', name: 'Standard warranty', months: 12, terms: null, is_default: true, active: true, seq: 10, rates },
  { id: 'w3', name: '3 years', months: 36, terms: 'Free replacement of a failed cell within 3 years of the invoice date. Physical damage and water entry are not covered.', is_default: false, active: true, seq: 20, rates: [
    { chemistry: 'LFP', rate_per_wh: 12.6, gst_pct: 18, updated_at: '2026-12-25T03:00:00Z' },
    { chemistry: 'NMC', rate_per_wh: 13.5, gst_pct: 18, updated_at: '2026-12-25T03:00:00Z' },
  ] },
  { id: 'w5', name: '5 years', months: 60, terms: null, is_default: false, active: true, seq: 30, rates: [{ chemistry: 'LFP', rate_per_wh: 13.4, gst_pct: 18, updated_at: '2026-12-25T03:00:00Z' }], hidden_pack_ids: ['sp1', 'sp2'] },
  { id: 'w0', name: '6 months', months: 6, terms: null, is_default: false, active: false, seq: 5, rates: [] },
];
const history: RateChange[] = [
  { id: 'h4', chemistry: 'LFP', warranty_id: 'w3', old_rate: 12.5, new_rate: 12.6, old_gst_pct: null, new_gst_pct: null, changed_by: 'u1', changed_at: '2026-12-25T03:00:00Z' },
  { id: 'h3', chemistry: 'LFP', warranty_id: 'w1', old_rate: 12.4, new_rate: 11.9, old_gst_pct: 18, new_gst_pct: 18, changed_by: 'u1', changed_at: '2026-12-14T06:10:00Z' },
  { id: 'h2', chemistry: 'NMC', old_rate: null, new_rate: 12.9, old_gst_pct: null, new_gst_pct: 18, changed_by: 'u1', changed_at: '2026-12-12T05:30:00Z' },
  { id: 'h1', chemistry: 'LFP', old_rate: null, new_rate: 12.4, old_gst_pct: null, new_gst_pct: 18, changed_by: 'u1', changed_at: '2026-12-01T06:10:00Z' },
];

export const salesApi: PriceRatesApi = {
  listPacks: async () => structuredClone(packs),
  listRateHistory: async () => structuredClone(history),
  savePack: async (p) => ({ id: 'new', ...p }) as Pack,
  listGst: async () => rates.map((r) => ({ chemistry: r.chemistry, gst_pct: r.gst_pct, updated_at: r.updated_at })),
  setGst: async () => null,
  listWarranties: async () => structuredClone(warranties),
  setWarrantyRate: async () => null,
  setPackOffered: async () => undefined,
  saveWarranty: async () => null,
  setDefaultWarranty: async () => undefined,
};

// KAN-141: sample leads for the Leads screens (u-me = the signed-in salesperson).
import type { LeadsApi } from '../../src/components/sales/Leads.tsx';
import type { Lead, SentPriceList } from '../../src/lib/salesLeads/index.ts';
import type { LeadNeed } from '../../src/lib/salesLeads/needs.ts';
import type { Order, Target } from '../../src/lib/salesTargets/index.ts';
import type { TargetsApi } from '../../src/components/sales/Targets.tsx';
import type { GoalsApi } from '../../src/components/sales/GoalPlan.tsx';
import type { Goal, GoalPlan as Plan, PlanEvent } from '../../src/lib/salesGoals/index.ts';
import type { TodayApi } from '../../src/components/sales/Activities.tsx';
import type { DashboardApi } from '../../src/components/sales/Dashboard.tsx';
import type { Activity, Challenge } from '../../src/lib/salesActivities/index.ts';
const leads: Lead[] = [
  { id: 'ld1', owner_id: 'u-me', name: 'Ravi Kumar', company: 'Sri Balaji EV Motors', phone: '+919876543210', location: 'Madurai', latitude: 9.925201, longitude: 78.119775, created_at: '2026-12-14T06:10:00Z', updated_at: '2026-12-15T06:10:00Z', pack_ids: ['sp2', 'sp3', 'sp5'], lead_type: 'dealer', stage: 'negotiation', expected_close: '2027-01-01', stage_changed_at: '2026-12-15T06:10:00Z', source: 'expo', source_note: 'From the expo: EV Expo Chennai 2026, recorded by Anu on 24 Dec 2026. Segment: EV owner.\nNotes: Has a 60V scooter, range dropped to 40 km.\nMarketing follow-ups:\n- 24 Dec call: Wants a quote for 60V 40Ah LFP.', needs: [
    { id: 'nd1', lead_id: 'ld1', voltage_v: 48, capacity_ah: 31.5, quantity: 20, chemistry: 'LFP', use_for: 'E-rickshaw', pack_id: null, created_at: '2026-12-14T06:10:00Z' },
    { id: 'nd2', lead_id: 'ld1', voltage_v: 48, capacity_ah: 30, quantity: 10, chemistry: 'LFP', use_for: null, pack_id: 'sp2', created_at: '2026-12-14T06:11:00Z' },
    { id: 'nd3', lead_id: 'ld1', voltage_v: 60, capacity_ah: 24, quantity: 5, chemistry: null, use_for: 'Scooter', pack_id: null, created_at: '2026-12-14T06:12:00Z' },
  ] },
  { id: 'ld2', owner_id: 'u-me', name: 'Kumar E-Rickshaw Dealers', phone: '9812345678', location: 'Trichy', created_at: '2026-12-13T06:10:00Z', updated_at: '2026-12-13T06:10:00Z', pack_ids: [], enquiry_for: ['battery', 'new_vehicle'], stage: 'lead', needs: [] },
  // KAN-259: a lead of mine without a goal this month (Set a goal → Plan my month)
  { id: 'ld4', owner_id: 'u-me', name: 'Meena Auto Works', phone: '9842211334', location: 'Dindigul', created_at: '2026-12-20T06:10:00Z', updated_at: '2026-12-20T06:10:00Z', pack_ids: [], stage: 'prospect', needs: [
    { id: 'nd4', lead_id: 'ld4', voltage_v: 60, capacity_ah: 30, quantity: 8, chemistry: 'LFP', use_for: 'E-scooter', pack_id: null, created_at: '2026-12-20T06:10:00Z' },
  ] },
  { id: 'ld3', owner_id: 'u-other', name: 'Lakshmi Traders', phone: '9000000001', location: 'Salem', enquiry_for: ['conversion_xl', 'vehicle_service'], enquiry_note: 'TVS XL 100, 2019. Wants conversion price and a general service.', map_link: 'https://maps.app.goo.gl/AbCd123', created_at: '2026-12-12T06:10:00Z', updated_at: '2026-12-12T06:10:00Z', assigned_by: 'u-admin', assigned_at: '2026-12-14T09:00:00Z', pack_ids: ['sp1'], stage: 'lost', lost_reason: 'Bought from a competitor', needs: [{ id: 'nd4', lead_id: 'ld3', voltage_v: 48, capacity_ah: 24, quantity: 4, chemistry: 'LFP', use_for: null, pack_id: 'sp1', created_at: '2026-12-12T06:10:00Z' }] },
];
const line = (label: string, chemistry: 'LFP' | 'NMC', v: number, ah: number, rate: number) => {
  const price = Math.round(v * ah * rate * 100) / 100;
  const gst = Math.round(price * 18) / 100;
  return { label, chemistry, voltage_v: v, capacity_ah: ah, wh: v * ah, rate_per_wh: rate, price, gst_pct: 18, gst, with_gst: Math.round((price + gst) * 100) / 100 };
};
// KAN-233: a price list with quantities and the 3 years warranty, sent today (so it can become an order)
const isoToday = new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);
const qline = (pack_id: string, label: string, chemistry: 'LFP' | 'NMC', v: number, ah: number, rate: number, quantity: number) => {
  const l = line(label, chemistry, v, ah, rate);
  const amount = Math.round(l.price * quantity * 100) / 100;
  const amount_gst = Math.round(amount * 18) / 100;
  return { ...l, pack_id, quantity, amount, amount_gst, amount_with_gst: Math.round((amount + amount_gst) * 100) / 100 };
};
const sentLists: SentPriceList[] = [
  { id: 'pl3', lead_id: 'ld1', made_by: 'u-me', made_by_name: 'Anu', made_at: `${isoToday}T05:30:00Z`, list_date: isoToday, valid_until: isoToday, sent_how: 'shared', resent_from: null, lead_name: 'Ravi Kumar', lead_company: 'Sri Balaji EV Motors', lead_phone: '+919876543210', lead_location: 'Madurai',
    lines: [qline('sp2', 'LFP 48 V 30 Ah', 'LFP', 48, 30, 12.6, 10), qline('sp3', 'LFP 51.2 V 100 Ah', 'LFP', 51.2, 100, 12.6, 2)],
    warranty_id: 'w3', warranty_name: '3 years', warranty_months: 36, warranty_terms: 'Free replacement of a failed cell within 3 years of the invoice date.', value_excl_gst: 310464, value_with_gst: 366347.52, kwh: 24.64 },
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
  // KAN-232 / KAN-233
  listWarranties: async () => structuredClone(warranties),
  listOrderedPriceListIds: async () => [],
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
  { id: 'o1', lead_id: 'ld1', owner_id: 'u-me', order_date: '2026-12-10', value_excl_gst: 320000, list_value: 359856, kwh: 30.24, is_repeat: false, note: 'Dealer price agreed', delivered_on: '2026-12-12', paid_on: null, validation: 'pending', validation_note: null, validated_at: null, created_at: '2026-12-10T06:00:00Z', lead_name: 'Ravi Kumar', warranty_name: 'Standard warranty', lines: [oline('l1', 'sp2', 'LFP', 48, 30, 21, 11.9)] },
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
  listWarranties: leadsApi.listWarranties,
};

// KAN-146: sample goal plans (December 2026): Anu draft with 2 goals, Bala submitted with 1 goal on a lost lead.
const plans: Plan[] = [
  { owner_id: 'u-me', month: '2026-12-01', status: 'sent_back', admin_comment: 'Add a goal for Kumar E-Rickshaw Dealers', submitted_at: '2026-12-02T05:00:00Z', decided_by: 'u-admin', decided_at: '2026-12-02T08:00:00Z', updated_at: '2026-12-02T08:00:00Z' },
  { owner_id: 'u-other', month: '2026-12-01', status: 'submitted', admin_comment: null, submitted_at: '2026-12-03T05:00:00Z', decided_by: null, decided_at: null, updated_at: '2026-12-03T05:00:00Z' },
];
const goals: Goal[] = [
  { id: 'g1', owner_id: 'u-me', month: '2026-12-01', lead_id: 'ld1', goal_kwh: 36, goal_revenue: 420000, close_by: '2026-12-20', note: 'Dealer reorder after demo', lines: [{ pack_id: 'sp2', chemistry: 'LFP', voltage_v: 48, capacity_ah: 30, quantity: 25 }], warranty_id: 'w3', warranty_name: '3 years' },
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
  listWarranties: async () => structuredClone(warranties),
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
  decideAddedGoal: async () => undefined,
  setPlanStatus: async (ownerId, month, status, comment) => ({ ...(plans.find((p) => p.owner_id === ownerId) as Plan), status, admin_comment: comment ?? null }),
};

// KAN-273: the plan is approved; goals added later: one waiting, one declined
const addedGoals: Goal[] = [goals[0], { ...goals[1], added_status: 'waiting' }, { ...goals[1], id: 'g4', lead_id: 'ld3', added_status: 'declined', added_comment: 'The customer has not confirmed the quantity: ask first.' }];
export const addedGoalsApi = (): GoalsApi => ({
  ...goalsApi,
  listPlans: async () => [{ ...plans[0], status: 'approved', admin_comment: null }],
  listGoals: async () => structuredClone(addedGoals),
});

// KAN-147: sample activities and challenges (today in the audit = 2026-12-16).
const act = (a: Partial<Activity> & Pick<Activity, 'id' | 'owner_id' | 'lead_id' | 'kind' | 'due_on'>): Activity => ({
  goal_id: null, title: null, status: 'planned', outcome: null, closed_at: null, reschedules: 0, created_at: '2026-12-10T06:00:00Z',
  lead_name: leads.find((l) => l.id === a.lead_id)?.name ?? null, lead_phone: leads.find((l) => l.id === a.lead_id)?.phone ?? null, ...a,
});
const activities: Activity[] = [
  act({ id: 'a1', owner_id: 'u-me', lead_id: 'ld1', kind: 'follow_up', due_on: '2026-12-12', reschedules: 1, title: 'Confirm dealer margin' }),
  act({ id: 'a2', owner_id: 'u-me', lead_id: 'ld1', kind: 'call', due_on: '2026-12-16' }),
  act({ id: 'a3', owner_id: 'u-me', lead_id: 'ld1', goal_id: 'g1', kind: 'demo', due_on: '2026-12-18', title: 'Demo at the showroom' }),
  act({ id: 'a4', owner_id: 'u-me', lead_id: 'ld1', kind: 'visit', due_on: '2026-12-08', status: 'done', outcome: 'Met the owner, wants 30 packs a month', closed_at: '2026-12-08T10:00:00Z' }),
  act({ id: 'a5', owner_id: 'u-other', lead_id: 'ld3', kind: 'call', due_on: '2026-12-10' }),
  // KAN-262: the admin's comments: one waiting (overdue), one answered
  act({ id: 'a6', owner_id: 'u-me', lead_id: 'ld1', kind: 'admin_comment', due_on: '2026-12-15', sent_by: 'u-admin', comment: 'Offer the 2-year warranty, he asked twice about it.' }),
  act({ id: 'a7', owner_id: 'u-me', lead_id: 'ld1', kind: 'admin_comment', due_on: '2026-12-10', sent_by: 'u-admin', comment: 'Ask for the dealer GST number.', status: 'done', outcome: 'Got it, added to the note.', closed_at: '2026-12-10T11:00:00Z' }),
];
const challenges: Challenge[] = [
  { id: 'c1', owner_id: 'u-me', lead_id: 'ld1', kind: 'price', detail: 'Competitor quotes 10.5 per Wh for 48 V 30 Ah', raised: true, raised_at: '2026-12-15T06:00:00Z', admin_reply: null, replied_at: null, status: 'open', resolved_at: null, created_at: '2026-12-15T06:00:00Z', lead_name: 'Ravi Kumar' },
  { id: 'c2', owner_id: 'u-me', lead_id: 'ld2', kind: 'credit', detail: 'Wants 60 days credit', raised: false, raised_at: null, admin_reply: null, replied_at: null, status: 'open', resolved_at: null, created_at: '2026-12-14T06:00:00Z', lead_name: 'Kumar E-Rickshaw Dealers' },
  { id: 'c3', owner_id: 'u-other', lead_id: 'ld3', kind: 'competitor', detail: 'Local assembler at lower price', raised: true, raised_at: '2026-12-11T06:00:00Z', admin_reply: 'Show the cycle life test report', replied_at: '2026-12-11T09:00:00Z', status: 'open', resolved_at: null, created_at: '2026-12-11T06:00:00Z', lead_name: 'Lakshmi Traders' },
];
const activityWrites = {
  addActivities: async (rows: { lead_id: string; goal_id: string | null; kind: Activity['kind']; title: string | null; due_on: string }[]) => rows.map((r, i) => act({ ...r, id: `new-${i}`, owner_id: 'u-me' })),
  closeActivity: async (id: string, status: 'done' | 'cancelled', outcome: string) => ({ ...(activities.find((a) => a.id === id) as Activity), status, outcome, closed_at: '2026-12-16T06:00:00Z' }),
  rescheduleActivity: async (id: string, due_on: string) => ({ ...(activities.find((a) => a.id === id) as Activity), due_on, reschedules: 1 }),
  removeActivity: async () => undefined,
  sendLeadComment: async (lead_id: string, comment: string) => act({ id: 'a-new', owner_id: 'u-other', lead_id, kind: 'admin_comment', due_on: '2026-12-16', sent_by: 'u-admin', comment }),
  listChallenges: async (leadId?: string) => structuredClone(challenges.filter((c) => (leadId ? c.lead_id === leadId : c.status === 'open'))),
  addChallenge: async (row: { lead_id: string; kind: Challenge['kind']; detail: string; raised: boolean }) => ({ ...challenges[1], ...row, id: 'new-c' }),
  updateChallenge: async (id: string, change: Partial<Challenge>) => ({ ...(challenges.find((c) => c.id === id) as Challenge), ...change }),
  removeChallenge: async () => undefined,
};
Object.assign(leadsApi, activityWrites, {
  listLeadActivities: async (leadId: string) => structuredClone(activities.filter((a) => a.lead_id === leadId)),
  listLeadReschedules: async () => [{ id: 'r1', activity_id: 'a1', old_due_on: '2026-12-11', new_due_on: '2026-12-12', reason: 'Owner travelling', changed_at: '2026-12-11T06:00:00Z' }],
  listGoals: goalsApi.listGoals,
});
// KAN-260: the month's goal on the lead page
Object.assign(leadsApi, { listPlans: (m: string) => goalsApi.listPlans(m), ensurePlan: (m: string) => goalsApi.ensurePlan(m), addGoal: (r: never) => goalsApi.addGoal(r), updateGoal: (id: string, c: never) => goalsApi.updateGoal(id, c), listGoals: (m: string) => goalsApi.listGoals(m), listPlannedActivities: async () => structuredClone(activities.filter((a) => a.status === 'planned')) });
Object.assign(goalsApi, activityWrites, { listPlannedActivities: async () => structuredClone(activities.filter((a) => a.status === 'planned')) });
export const todayApi: TodayApi = {
  ...activityWrites,
  listLeads: leadsApi.listLeads,
  listSalespeople: targetsApi.listSalespeople,
  listGoals: goalsApi.listGoals,
  listOrders: targetsApi.listOrders,
  listPlannedActivities: async () => structuredClone(activities.filter((a) => a.status === 'planned')),
  listTargets: targetsApi.listTargets,
  listPlans: goalsApi.listPlans,
};

// KAN-148
export const dashboardApi: DashboardApi = {
  listPacks: goalsApi.listPacks,
  listRates: goalsApi.listRates,
  listLeads: leadsApi.listLeads,
  listStageChances: leadsApi.listStageChances,
  listSalespeople: targetsApi.listSalespeople,
  listTargets: targetsApi.listTargets,
  listOrders: targetsApi.listOrders,
  listPlans: goalsApi.listPlans,
  listGoals: goalsApi.listGoals,
  listPlannedActivities: todayApi.listPlannedActivities,
  listChallenges: todayApi.listChallenges,
  listPriceLists: async (from, to) => structuredClone(sentLists.filter((p) => p.list_date >= from && p.list_date < to)),
};
// KAN-260: the goal card on its own
export const goalCardData = { packs, rates, leads, warranties };
