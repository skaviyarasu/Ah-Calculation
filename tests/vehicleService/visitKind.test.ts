import { describe, expect, it } from 'vitest';
import { VISIT_KIND_SETS, appliesToVisit, canChangeVisitKind, generalChecksFor, visitKindLabel, visitKindMissing, visitKindSetKey } from '../../src/lib/vehicleService/index.ts';

describe('visit kinds (KAN-126)', () => {
  it('a check without visit kinds is for every visit', () => {
    expect(appliesToVisit({ visit_kinds: null }, 'field')).toBe(true);
    expect(appliesToVisit({ visit_kinds: [] }, 'problem')).toBe(true);
    expect(appliesToVisit({ visit_kinds: null }, null)).toBe(true);
  });
  it('a tagged check is only for its visits', () => {
    expect(appliesToVisit({ visit_kinds: ['general', 'problem'] }, 'problem')).toBe(true);
    expect(appliesToVisit({ visit_kinds: ['general', 'problem'] }, 'field')).toBe(false);
    expect(appliesToVisit({ visit_kinds: ['general'] }, null)).toBe(false);
  });
  it('a new vehicle service card needs a visit kind; other types none', () => {
    expect(visitKindMissing({ uses_visit_kinds: true }, null)).toMatch(/visit kind/);
    expect(visitKindMissing({ uses_visit_kinds: true }, 'general')).toBeNull();
    expect(visitKindMissing({ uses_visit_kinds: false }, null)).toBeNull();
    expect(visitKindMissing(null, null)).toBeNull();
  });
  it('the advisor changes it only while open and in Inspection', () => {
    const vs = { uses_visit_kinds: true };
    const advisor = { canManageJobCards: true };
    expect(canChangeVisitKind({ status: 'open', phase: 'inspection' }, vs, advisor)).toBe(true);
    expect(canChangeVisitKind({ status: 'open', phase: 'quotation' }, vs, advisor)).toBe(false);
    expect(canChangeVisitKind({ status: 'completed', phase: 'inspection' }, vs, advisor)).toBe(false);
    expect(canChangeVisitKind({ status: 'open', phase: 'inspection' }, vs, { canManageJobCards: false })).toBe(false);
    expect(canChangeVisitKind({ status: 'open', phase: 'inspection' }, { uses_visit_kinds: false }, advisor)).toBe(false);
  });
  it('set-up choices round-trip, in any order', () => {
    for (const s of VISIT_KIND_SETS) expect(visitKindSetKey(s.value)).toBe(s.key);
    expect(visitKindSetKey(['problem', 'general'])).toBe('general+problem');
    expect(visitKindSetKey(['field', 'problem', 'general'])).toBe('all');
  });
  it('labels the card', () => {
    expect(visitKindLabel({ visit_kind: 'problem' })).toBe('Problem attending only');
    expect(visitKindLabel({ visit_kind: null })).toBeNull();
  });
});

describe('general checks of a job card', () => {
  const items = [
    { id: 'all', visit_kinds: null, unit_kind: null },
    { id: 'battery', visit_kinds: null, unit_kind: 'battery_pack' as const },
    { id: 'controller', visit_kinds: null, unit_kind: 'controller' as const },
    { id: 'field', visit_kinds: ['field' as const], unit_kind: null },
  ];
  const ids = (...a: [Parameters<typeof generalChecksFor>[1], Parameters<typeof generalChecksFor>[2]]) => generalChecksFor(items, ...a).map((i) => i.id);
  it('a controller gets no battery checks', () => {
    expect(ids(null, 'controller')).toEqual(['all', 'controller']);
  });
  it('a vehicle job card (no unit) gets only the checks for every kind', () => {
    expect(ids('field', null)).toEqual(['all', 'field']);
  });
});
