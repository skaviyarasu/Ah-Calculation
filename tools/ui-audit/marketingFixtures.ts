/** KAN-226: sample expo leads for the Expo leads screen (u-me = the signed-in marketing member). */
import type { ExpoLeadsApi } from '../../src/components/marketing/ExpoLeads.tsx';
import type { ExpoLead } from '../../src/lib/marketing/expoLeads.ts';

const today = new Date();
const at = (h: number) => new Date(today.getFullYear(), today.getMonth(), today.getDate(), h).toISOString();
const leads: ExpoLead[] = [
  { id: 'e1', owner_id: 'u-me', event_name: 'EV Expo Chennai 2026', name: 'Ravi Kumar', mobile: '9876543210', segment: 'ev_owner', follow_up_on: '2026-12-27', follow_up_how: 'call', notes: 'Has a 60V scooter, battery range dropped to 40 km. Wants LFP replacement price.', brand: 'Genie', selling_entity: 'Duriyam', created_at: at(11), updated_at: at(11) },
  { id: 'e2', owner_id: 'u-me', event_name: 'EV Expo Chennai 2026', name: 'Meena Architects', mobile: '9840012345', segment: 'architect', follow_up_on: null, follow_up_how: null, notes: null, brand: 'Genie', selling_entity: 'Duriyam', created_at: at(10), updated_at: at(10) },
  { id: 'e3', owner_id: 'u-other', event_name: 'EV Expo Chennai 2026', name: 'Senthil Electricals', mobile: '9444455566', segment: 'electrician', follow_up_on: '2026-12-30', follow_up_how: 'send_quote', notes: 'Installs inverters in Tambaram; wants dealer price list.', brand: 'Genie', selling_entity: 'Duriyam', created_at: at(9), updated_at: at(9) },
];

export const expoLeadsApi: ExpoLeadsApi = {
  listLeads: async () => structuredClone(leads),
  addLead: async (l) => ({ id: 'new', owner_id: 'u-me', brand: 'Genie', selling_entity: 'Duriyam', created_at: new Date().toISOString(), updated_at: new Date().toISOString(), ...l }),
  updateLead: async (id, l) => ({ ...leads.find((x) => x.id === id)!, ...l }),
  deleteLead: async () => undefined,
  listOwnerNames: async () => ({ 'u-other': 'Bala' }),
};
