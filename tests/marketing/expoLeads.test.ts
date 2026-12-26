/** KAN-226: expo lead form rules (Marketing). */
import { describe, expect, it } from 'vitest';
import type { ExpoLead } from '../../src/lib/marketing/expoLeads.ts';
import { cleanExpoLead, dayFromToday, emptyInput, expoLeadProblem, exportRows, matchesExpoLead, recordedToday, saveErrorText, isConnectionError, loadErrorText, readWithRetry, toInput, STATUSES, dueByMember, dueOf, duplicateGroups, followUpArgs, followUpProblem, isClosed, newFollowUp, statusLabel, canHandOver, emptyHandOver, handOverProblem, handOverArgs, salesStageLabel, segmentLabel } from '../../src/lib/marketing/expoLeads.ts';

const good = { ...emptyInput('x1', 'EV Expo Chennai'), name: ' Ravi Kumar ', mobile: '+91 98765-43210', segment: 'ev_owner' as const };

describe('Expo lead form (KAN-226)', () => {
  it('accepts name, mobile and segment, with no follow-up and no notes', () => {
    expect(expoLeadProblem(good)).toBeNull();
    expect(cleanExpoLead(good)).toEqual({ expo_id: 'x1', event_name: 'EV Expo Chennai', name: 'Ravi Kumar', mobile: '+919876543210', segment: 'ev_owner', follow_up_on: null, follow_up_how: null, notes: null });
  });

  it('asks for the expo, name, a real mobile and the segment', () => {
    expect(expoLeadProblem({ ...good, expo_id: '' })).toMatch(/Pick the expo/);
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
    status: 'new', status_reason: null, status_changed_at: new Date(2026, 11, 24, 10).toISOString(), assigned_by: null, assigned_at: null,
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
    expect(rows[0]).toEqual(['Recorded', 'Recorded by', 'Expo', 'Name', 'Mobile', 'Customer segment', 'Status', 'Reason', 'Follow-up date', 'Follow-up how', 'Notes']);
    expect(rows[1].slice(1)).toEqual(['Anu', 'EV Expo Chennai', 'Ravi Kumar', '9876543210', 'Architect', 'New', '', '2026-12-27', 'Visit', 'Villa project']);
  });

  it('explains a second lead with the same mobile', () => {
    expect(saveErrorText('duplicate key value violates unique constraint "mk_expo_leads_owner_id_mobile_key"')).toMatch(/already has a lead with this mobile/);
    expect(saveErrorText('network down')).toBe('network down');
  });

  // KAN-227
  it('checks a follow-up: how, what happened, reason for not interested, no next follow-up when closed', () => {
    const f = newFollowUp(lead);
    expect(f).toMatchObject({ how: 'visit', status: 'contacted', next_on: '', next_how: '' });
    expect(followUpProblem({ ...f, how: '' })).toMatch(/how you followed up/);
    expect(followUpProblem(f)).toMatch(/what happened/);
    const ok = { ...f, outcome: ' Visited, wants a quote ' };
    expect(followUpProblem(ok)).toBeNull();
    expect(followUpProblem({ ...ok, status: 'not_interested' })).toMatch(/why they are not interested/);
    expect(followUpProblem({ ...ok, status: 'not_interested', reason: 'Price' })).toBeNull();
    expect(followUpProblem({ ...ok, status: 'converted', next_on: '2026-12-30', next_how: 'call' })).toMatch(/no next follow-up/);
    expect(followUpProblem({ ...ok, next_how: 'call' })).toMatch(/next follow-up date/);
    expect(followUpProblem({ ...ok, next_on: '2026-12-30' })).toMatch(/how to follow up next/);
    expect(followUpArgs('l1', { ...ok, status: 'interested', reason: 'ignored', next_on: '2026-12-30', next_how: 'send_quote' })).toEqual({
      p_lead: 'l1', p_how: 'visit', p_outcome: 'Visited, wants a quote', p_status: 'interested', p_reason: null, p_next_on: '2026-12-30', p_next_how: 'send_quote',
    });
    expect(newFollowUp({ status: 'interested', follow_up_how: null }).status).toBe('interested');
  });

  it('says when a follow-up is due and counts them per member', () => {
    const at = (id: string, owner: string, on: string | null, status: ExpoLead['status'] = 'contacted'): ExpoLead => ({ ...lead, id, owner_id: owner, follow_up_on: on, status });
    expect(dueOf(at('a', 'u1', '2026-12-23'), '2026-12-24')).toBe('overdue');
    expect(dueOf(at('a', 'u1', '2026-12-24'), '2026-12-24')).toBe('today');
    expect(dueOf(at('a', 'u1', '2026-12-29'), '2026-12-24')).toBe('upcoming');
    expect(dueOf(at('a', 'u1', null), '2026-12-24')).toBe('none');
    const rows = dueByMember(
      [at('1', 'u1', '2026-12-24'), at('2', 'u2', '2026-12-20'), at('3', 'u2', '2026-12-28', 'interested'), at('4', 'u2', '2027-02-01'), at('5', 'u1', null)],
      '2026-12-24',
      '2026-12-31'
    );
    expect(rows).toEqual([
      { ownerId: 'u2', leads: 3, overdue: 1, today: 0, week: 1, interested: 1 },
      { ownerId: 'u1', leads: 2, overdue: 0, today: 1, week: 0, interested: 0 },
    ]);
  });

  it('finds leads with the same mobile, oldest first', () => {
    const a = { ...lead, id: 'a', created_at: '2026-12-24T10:00:00Z' };
    const b = { ...lead, id: 'b', owner_id: 'u2', created_at: '2026-12-24T09:00:00Z' };
    const c = { ...lead, id: 'c', mobile: '9000000000' };
    expect(duplicateGroups([a, b, c]).map((g) => g.map((l) => l.id))).toEqual([['b', 'a']]);
  });

  it('has five statuses, two of them closed, and exports status and reason', () => {
    expect(STATUSES.map((s) => s.id)).toEqual(['new', 'contacted', 'interested', 'not_interested', 'converted']);
    expect(STATUSES.filter((s) => isClosed(s.id)).map((s) => s.id)).toEqual(['not_interested', 'converted']);
    const rows = exportRows([{ ...lead, status: 'not_interested', status_reason: 'Price', follow_up_on: null, follow_up_how: null }], () => 'Anu');
    expect(rows[0]).toContain('Status');
    expect(rows[1]).toContain('Not interested');
    expect(rows[1]).toContain('Price');
    expect(statusLabel('converted')).toBe('Converted');
  });

  // KAN-228
  it('hands over only interested leads, once, with a salesperson and an English location', () => {
    expect(canHandOver({ status: 'interested', handed_over_at: null })).toBe(true);
    expect(canHandOver({ status: 'contacted', handed_over_at: null })).toBe(false);
    expect(canHandOver({ status: 'interested', handed_over_at: '2026-12-24T10:00:00Z' })).toBe(false);
    const h = emptyHandOver();
    expect(handOverProblem(h)).toMatch(/salesperson/);
    expect(handOverProblem({ ...h, salesperson: 's1' })).toMatch(/location/);
    expect(handOverProblem({ ...h, salesperson: 's1', location: 'அண்ணா நகர்' })).toMatch(/English letters/);
    expect(handOverProblem({ ...h, salesperson: 's1', location: 'Anna Nagar', map_link: 'near bus stand' })).toMatch(/http/);
    expect(handOverProblem({ ...h, salesperson: 's1', location: ' Anna Nagar ' })).toBeNull();
    expect(handOverArgs('l1', { salesperson: 's1', location: ' Anna Nagar ', map_link: ' ' })).toEqual({ p_lead: 'l1', p_salesperson: 's1', p_location: 'Anna Nagar', p_map_link: null });
    expect(salesStageLabel('prospect')).toBe('Prospect');
  });
});


describe('KAN-235: the expo list', () => {
  const x = (id: string, name: string, active = true, starts_on: string | null = null, extra: object = {}) => ({ id, name, place: null, starts_on, ends_on: null, active, ...extra });
  it('offers the open expos newest first, plus the lead\'s own expo when it was closed', async () => {
    const { pickableExpos, sortedExpos } = await import('../../src/lib/marketing/expoLeads.ts');
    const all = [x('a', 'Old Fair', false, '2025-08-10'), x('b', 'Build Expo 2026', true, '2026-12-26'), x('c', 'EV Expo', true, null), x('d', 'Solar Expo', true, '2027-02-01')];
    expect(pickableExpos(all).map((e) => e.id)).toEqual(['d', 'b', 'c']);
    expect(pickableExpos(all, 'a').map((e) => e.id)).toEqual(['d', 'b', 'a', 'c']);
    expect(sortedExpos(all).map((e) => e.id)).toEqual(['d', 'b', 'c', 'a']);
  });
  it('keeps the remembered expo while it is open, or finds it by the name an older app kept', async () => {
    const { rememberedExpo } = await import('../../src/lib/marketing/expoLeads.ts');
    const all = [x('a', 'Build Expo', true), x('b', 'Old Fair', false)];
    expect(rememberedExpo(all, 'a', '')?.id).toBe('a');
    expect(rememberedExpo(all, 'b', 'Old Fair')).toBeNull();
    expect(rememberedExpo(all, '', ' build expo ')?.id).toBe('a');
    expect(rememberedExpo(all, '', '')).toBeNull();
  });
  it('shows name, place and dates', async () => {
    const { expoText } = await import('../../src/lib/marketing/expoLeads.ts');
    expect(expoText({ name: 'Build Expo 2026', place: 'Chennai', starts_on: '2026-12-26', ends_on: '2026-12-28' })).toBe('Build Expo 2026 · Chennai · 26 Dec 2026 - 28 Dec 2026');
    expect(expoText({ name: 'EV Expo', place: null, starts_on: '2026-12-26', ends_on: null })).toBe('EV Expo · 26 Dec 2026');
    expect(expoText({ name: 'EV Expo', place: null, starts_on: null, ends_on: null })).toBe('EV Expo');
  });
  it('checks the admin\'s expo form', async () => {
    const { cleanExpo, emptyExpo, expoProblem } = await import('../../src/lib/marketing/expoLeads.ts');
    const list = [{ id: 'a', name: 'Build Expo 2026' }];
    expect(expoProblem(emptyExpo(), list)).toMatch(/expo name/);
    expect(expoProblem({ ...emptyExpo(), name: ' build expo 2026 ' }, list)).toMatch(/already in the list/);
    expect(expoProblem({ ...emptyExpo(), name: 'Build Expo 2026' }, list, 'a')).toBeNull();
    expect(expoProblem({ ...emptyExpo(), name: 'பில்ட் எக்ஸ்போ' }, list)).toMatch(/English letters/);
    expect(expoProblem({ name: 'Solar', place: '', starts_on: '2027-01-10', ends_on: '2027-01-09' }, list)).toMatch(/before the first day/);
    expect(cleanExpo({ name: ' Solar ', place: ' ', starts_on: '2027-01-10', ends_on: '' })).toEqual({ name: 'Solar', place: null, starts_on: '2027-01-10', ends_on: null });
    expect(saveErrorText('duplicate key value violates unique constraint "mk_expos_name_idx"')).toMatch(/already in the list/);
  });
});

describe('KAN-242 Solar segment', () => {
  it('offers Solar as a customer segment', () => {
    expect(segmentLabel('solar')).toBe('Solar');
    expect(cleanExpoLead({ ...good, segment: 'solar' }).segment).toBe('solar');
  });
});

describe('Expo leads without a connection', () => {
  const textOf = (e: unknown) => (e as { message: string }).message;
  const dropped = { message: 'TypeError: Load failed' };

  it('says in plain words that the server was not reached', () => {
    for (const m of ['TypeError: Load failed', 'TypeError: Failed to fetch', 'NetworkError when attempting to fetch resource.']) {
      expect(isConnectionError(m)).toBe(true);
      expect(loadErrorText(m)).toMatch(/internet connection/);
      expect(saveErrorText(m)).toMatch(/may not be saved/);
    }
    expect(loadErrorText('permission denied for table mk_expo_leads')).toBe('permission denied for table mk_expo_leads');
  });

  it('reads again after a dropped connection, then gives up', async () => {
    let calls = 0;
    const read = (failures: number) => async () => {
      if (++calls <= failures) throw dropped;
      return 'leads';
    };
    expect(await readWithRetry(read(2), textOf, [0, 0])).toBe('leads');
    expect(calls).toBe(3);
    calls = 0;
    await expect(readWithRetry(read(9), textOf, [0, 0])).rejects.toBe(dropped);
    expect(calls).toBe(3);
  });

  it('does not repeat a read the database refused', async () => {
    let calls = 0;
    const refused = { message: 'permission denied' };
    await expect(readWithRetry(async () => { calls++; throw refused; }, textOf, [0, 0])).rejects.toBe(refused);
    expect(calls).toBe(1);
  });
});
