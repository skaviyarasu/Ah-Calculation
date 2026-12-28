import { describe, expect, it } from 'vitest';
import { englishProblem, notEnglish } from '../../src/lib/speech/script.ts';
import { sarvamParams, ENGLISH_LANG } from '../../src/lib/speech/cloud.ts';
import { sarvamUrl } from '../../supabase/functions/speech-stream/relay.ts';
import { leadProblem } from '../../src/lib/salesLeads/index.ts';
import { activityProblem } from '../../src/lib/salesActivities/index.ts';

describe('notEnglish', () => {
  it('accepts English letters, digits, punctuation and ₹', () => {
    for (const t of ['Sri Balaji EV Motors', 'R. Murugan & Sons', 'Coimbatore - 641001', '₹ 9.5/Wh, 48V 30Ah', 'Café', '']) expect(notEnglish(t)).toBe(false);
  });
  it('finds Tamil and other scripts', () => {
    expect(notEnglish('முருகன் Traders')).toBe(true);
    expect(notEnglish('நாளை')).toBe(true);
    expect(notEnglish('राम')).toBe(true);
  });
  it('gives a message', () => {
    expect(englishProblem('முருகன்', 'the name')).toBe('Use English letters for the name.');
    expect(englishProblem('Murugan', 'the name')).toBeNull();
    expect(englishProblem(null, 'the company')).toBeNull();
  });
});

describe('English-only voice', () => {
  it('asks Sarvam for English letters (translit)', () => {
    expect(sarvamParams(ENGLISH_LANG)).toEqual({ language_code: 'unknown', mode: 'translit' });
    expect(new URL(sarvamUrl(true)).searchParams.get('mode')).toBe('translit');
    expect(new URL(sarvamUrl()).searchParams.get('mode')).toBe('codemix');
  });
});

describe('saving refuses Tamil letters in English-only fields', () => {
  const lead = { name: 'Murugan', phone: '9876543210', location: 'Madurai', company: '', map: '', enquiry_for: ['battery' as const] };
  it('lead name, company and location', () => {
    expect(leadProblem(lead)).toBeNull();
    expect(leadProblem({ ...lead, name: 'முருகன்' })).toBe('Use English letters for the name.');
    expect(leadProblem({ ...lead, company: 'முருகன் Traders' })).toBe('Use English letters for the company.');
    expect(leadProblem({ ...lead, location: 'மதுரை' })).toBe('Use English letters for the location.');
  });
  it('activity title', () => {
    expect(activityProblem({ kind: 'call', due_on: '2026-12-17', title: 'Demo at Sri Balaji' })).toBeNull();
    expect(activityProblem({ kind: 'call', due_on: '2026-12-17', title: 'டெமோ' })).toBe('Use English letters for the title.');
  });
});

import { needProblem, statusProblem } from '../../src/lib/salesLeads/needs.ts';
describe('needs and lost reason', () => {
  it('used for', () => {
    const n = { voltage: '48', ah: '30', quantity: '2', chemistry: '' as const, use: 'E-rickshaw' };
    expect(needProblem(n)).toBeNull();
    expect(needProblem({ ...n, use: 'ஆட்டோ' })).toBe('Use English letters for what it is used for.');
  });
  it('lost reason', () => {
    const base = { stage: 'lost', lost_reason: 'Price too high', month: '' } as Parameters<typeof statusProblem>[0];
    expect(statusProblem(base)).toBeNull();
    expect(statusProblem({ ...base, lost_reason: 'விலை அதிகம்' })).toBe('Use English letters for the lost reason.');
  });
});
