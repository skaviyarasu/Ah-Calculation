/** KAN-226: expo lead form rules (Marketing). */
import { describe, expect, it } from 'vitest';
import type { ExpoLead } from '../../src/lib/marketing/expoLeads.ts';
import { cleanExpoLead, dayFromToday, emptyInput, expoLeadProblem, exportRows, matchesExpoLead, recordedToday, saveErrorText, toInput } from '../../src/lib/marketing/expoLeads.ts';

const good = { ...emptyInput('EV Expo Chennai'), name: ' Ravi Kumar ', mobile: '+91 98765-43210', segment: 'ev_owner' as const };

describe('Expo lead form (KAN-226)', () => {
  it('accepts name, mobile and segment, with no follow-up and no notes', () => {
    expect(expoLeadProblem(good)).toBeNull();
    expect(cleanExpoLead(good)).toEqual({ event_name: 'EV Expo Chennai', name: 'Ravi Kumar', mobile: '+919876543210', segment: 'ev_owner', follow_up_on: null, follow_up_how: null, notes: null });
  });

  it('asks for the expo, name, a real mobile and the segment', () => {
    expect(expoLeadProblem({ ...good, event_name: ' ' })).toMatch(/expo name/);
    expect(expoLeadProblem({ ...good, name: '' })).toBe('Type the name.');
    expect(expoLeadProblem({ ...good, mobile: '98765' })).toMatch(/mobile number/);
    expect(expoLeadProblem({ ...good, segment: '' })).toBe('Pick the customer segment.');
  });

  it('keeps the name and expo in English letters, notes in any language', () => {
    expect(expoLeadProblem({ ...good, name: 'ரவி' })).toBe('Use English letters for the name.');
    expect(expoLeadProblem({ ...good, notes: '60V பேட்டரி வேண்டும்' })).toBeNull();
  });

  it('needs both follow-up date and how, or neither', () => {
    expect(expoLeadProblem({ ...good, follow_up_how: 'call' })).toMatch(/follow-up date/);
    expect(expoLeadProblem({ ...good, follow_up_on: '2026-12-27' })).toMatch(/how to follow up/);
    const both = { ...good, follow_up_on: '2026-12-27', follow_up_how: 'whatsapp' as const, notes: ' wants 60V ' };
    expect(expoLeadProblem(both)).toBeNull();
    expect(cleanExpoLead(both)).toMatchObject({ follow_up_on: '2026-12-27', follow_up_how: 'whatsapp', notes: 'wants 60V' });
  });

  it('gives follow-up dates from today in local time', () => {
    const now = new Date(2026, 11, 31, 23, 30);
    expect(dayFromToday(0, now)).toBe('2026-12-31');
    expect(dayFromToday(1, now)).toBe('2027-01-01');
    expect(dayFromToday(7, now)).toBe('2027-01-07');
  });

  const lead: ExpoLead = {
    id: 'l1', owner_id: 'u1', event_name: 'EV Expo Chennai', name: 'Ravi Kumar', mobile: '9876543210', segment: 'architect',
    follow_up_on: '2026-12-27', follow_up_how: 'visit', notes: 'Villa project', brand: 'Genie', selling_entity: 'Duriyam',
    created_at: new Date(2026, 11, 24, 10).toISOString(), updated_at: new Date(2026, 11, 24, 10).toISOString(),
  };

  it('finds a lead by name, mobile digits, notes, expo or segment', () => {
    expect(matchesExpoLead(lead, 'ravi')).toBe(true);
    expect(matchesExpoLead(lead, '98765 432')).toBe(true);
    expect(matchesExpoLead(lead, 'villa')).toBe(true);
    expect(matchesExpoLead(lead, 'chennai')).toBe(true);
    expect(matchesExpoLead(lead, 'architect')).toBe(true);
    expect(matchesExpoLead(lead, 'electrician')).toBe(false);
  });

  it('counts leads recorded today and turns a lead back into the form', () => {
    expect(recordedToday(lead, new Date(2026, 11, 24, 18))).toBe(true);
    expect(recordedToday(lead, new Date(2026, 11, 25, 9))).toBe(false);
    expect(toInput(lead)).toMatchObject({ segment: 'architect', follow_up_how: 'visit', follow_up_on: '2026-12-27', notes: 'Villa project' });
  });

  it('downloads readable columns for the marketing admin', () => {
    const rows = exportRows([lead], () => 'Anu');
    expect(rows[0]).toEqual(['Recorded', 'Recorded by', 'Expo', 'Name', 'Mobile', 'Customer segment', 'Follow-up date', 'Follow-up how', 'Notes']);
    expect(rows[1].slice(1)).toEqual(['Anu', 'EV Expo Chennai', 'Ravi Kumar', '9876543210', 'Architect', '2026-12-27', 'Visit', 'Villa project']);
  });

  it('explains a second lead with the same mobile', () => {
    expect(saveErrorText('duplicate key value violates unique constraint "mk_expo_leads_owner_id_mobile_key"')).toMatch(/already recorded this mobile/);
    expect(saveErrorText('network down')).toBe('network down');
  });
});
