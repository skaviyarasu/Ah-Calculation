/** KAN-226: sample expo leads for the Expo leads screen (u-me = the signed-in marketing member). */
import type { ExpoLeadsApi } from '../../src/components/marketing/ExpoLeads.tsx';
import type { Expo, ExpoLead, FollowUp } from '../../src/lib/marketing/expoLeads.ts';
import { dayFromToday } from '../../src/lib/marketing/expoLeads.ts';

const today = new Date();
const at = (h: number) => new Date(today.getFullYear(), today.getMonth(), today.getDate(), h).toISOString();
const leads: ExpoLead[] = [
  { id: 'e1', owner_id: 'u-me', event_name: 'EV Expo Chennai 2026', name: 'Ravi Kumar', mobile: '9876543210', segment: 'ev_owner', follow_up_on: dayFromToday(-1), follow_up_how: 'call', notes: 'Has a 60V scooter, battery range dropped to 40 km. Wants LFP replacement price.', brand: 'Genie', selling_entity: 'Duriyam', created_at: at(11), updated_at: at(11), status: 'interested', status_reason: null, status_changed_at: at(11), assigned_by: null, assigned_at: null, expo_id: 'x1' },
  { id: 'e2', owner_id: 'u-me', event_name: 'EV Expo Chennai 2026', name: 'Meena Architects', mobile: '9840012345', segment: 'architect', follow_up_on: null, follow_up_how: null, notes: null, brand: 'Genie', selling_entity: 'Duriyam', created_at: at(10), updated_at: at(10), status: 'not_interested', status_reason: 'Bought from another brand', status_changed_at: at(10), assigned_by: 'u-other', assigned_at: at(10), expo_id: 'x1' },
  { id: 'e3', owner_id: 'u-other', event_name: 'EV Expo Chennai 2026', name: 'Senthil Electricals', mobile: '9444455566', segment: 'electrician', follow_up_on: dayFromToday(0), follow_up_how: 'send_quote', notes: 'Installs inverters in Tambaram; wants dealer price list.', brand: 'Genie', selling_entity: 'Duriyam', created_at: at(9), updated_at: at(9), status: 'contacted', status_reason: null, status_changed_at: at(9), assigned_by: null, assigned_at: null, expo_id: 'x1' },
  { id: 'e4', owner_id: 'u-other', event_name: 'EV Expo Chennai 2026', name: 'Ravi K', mobile: '9876543210', segment: 'ev_buyer', follow_up_on: null, follow_up_how: null, notes: 'Has a 2-wheeler shop', brand: 'Genie', selling_entity: 'Duriyam', created_at: at(12), updated_at: at(12), status: 'new', status_reason: null, status_changed_at: at(12), assigned_by: null, assigned_at: null, expo_id: 'x1' },
  { id: 'e5', owner_id: 'u-me', event_name: 'EV Expo Chennai 2026', name: 'Lakshmi Builders', mobile: '9555512345', segment: 'contractor_engineer', follow_up_on: null, follow_up_how: null, notes: 'Wants backup for 12 villas', brand: 'Genie', selling_entity: 'Duriyam', created_at: at(8), updated_at: at(13), status: 'converted', status_reason: null, status_changed_at: at(13), assigned_by: null, assigned_at: null, sales_lead_id: 's1', handed_over_to: 'u-sales', handed_over_by: 'u-me', handed_over_at: at(13), expo_id: 'x1' },
];
// KAN-235: the expos kept by the marketing admin
const expos: Expo[] = [
  { id: 'x1', name: 'EV Expo Chennai 2026', place: 'Chennai Trade Centre', starts_on: dayFromToday(-1), ends_on: dayFromToday(1), active: true },
  { id: 'x2', name: 'Build Expo 2026', place: 'Coimbatore', starts_on: dayFromToday(10), ends_on: dayFromToday(12), active: true },
  { id: 'x3', name: 'Solar Fair 2025', place: null, starts_on: '2025-08-10', ends_on: null, active: false },
];
const followUps: FollowUp[] = [
  { id: 'f1', lead_id: 'e1', recorded_by: 'u-me', recorded_at: at(15), how: 'call', outcome: 'Called. Wants a quote for 60V 40Ah LFP; will decide after Pongal.', status_before: 'new', status_after: 'interested', next_follow_up_on: dayFromToday(-1), next_follow_up_how: 'call' },
];

export const expoLeadsApi: ExpoLeadsApi = {
  listLeads: async () => structuredClone(leads),
  listExpos: async () => structuredClone(expos),
  saveExpo: async (id, row) => ({ ...(expos.find((x) => x.id === id) ?? { id: 'new', name: '', place: null, starts_on: null, ends_on: null, active: true }), ...row }),
  addLead: async (l) => ({ id: 'new', owner_id: 'u-me', brand: 'Genie', selling_entity: 'Duriyam', created_at: new Date().toISOString(), updated_at: new Date().toISOString(), status: 'new', status_reason: null, status_changed_at: new Date().toISOString(), assigned_by: null, assigned_at: null, ...l }),
  updateLead: async (id, l) => ({ ...leads.find((x) => x.id === id)!, ...l }),
  deleteLead: async () => undefined,
  listTeam: async () => [
    { user_id: 'u-me', name: 'Anu', is_member: true },
    { user_id: 'u-other', name: 'Bala', is_member: true },
  ],
  listFollowUps: async (id) => followUps.filter((f) => f.lead_id === id),
  recordFollowUp: async (a) => ({ ...leads.find((x) => x.id === a.p_lead)!, status: a.p_status as ExpoLead['status'], follow_up_on: a.p_next_on, follow_up_how: a.p_next_how as ExpoLead['follow_up_how'] }),
  assignLeads: async (ids) => ids.length,
  mergeLeads: async (keep) => leads.find((x) => x.id === keep)!,
  listSalespeople: async () => [{ user_id: 'u-sales', name: 'Dinesh' }],
  listSalesProgress: async () => [{ expo_lead_id: 'e5', salesperson: 'Dinesh', stage: 'prospect', stage_changed_at: at(14) }],
  handOver: async (a) => ({ ...leads.find((x) => x.id === a.p_lead)!, status: 'converted', handed_over_to: a.p_salesperson, handed_over_at: new Date().toISOString(), sales_lead_id: 's1' }),
};
