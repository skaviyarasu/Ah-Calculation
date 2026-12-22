import { describe, expect, it } from 'vitest';
import { carryProgress, fieldVisitOpen, isFieldVisit, mapsLink, pickUpError, pickUpSignature, siteAddressMissing, sitePhone } from '../../src/lib/vehicleService/index.ts';

describe('field visits (KAN-127)', () => {
  it('a field service card needs the site address; other kinds and types do not', () => {
    const vs = { uses_visit_kinds: true };
    expect(siteAddressMissing(vs, 'field', '')).toMatch(/site address/);
    expect(siteAddressMissing(vs, 'field', '   ')).toMatch(/site address/);
    expect(siteAddressMissing(vs, 'field', '12 Main Road')).toBeNull();
    expect(siteAddressMissing(vs, 'problem', null)).toBeNull();
    expect(siteAddressMissing({ uses_visit_kinds: false }, 'field', null)).toBeNull();
  });
  it('the field visit is on while open and not picked up', () => {
    expect(isFieldVisit({ visit_kind: 'field' })).toBe(true);
    expect(isFieldVisit({ visit_kind: 'general' })).toBe(false);
    expect(fieldVisitOpen({ visit_kind: 'field', status: 'open', picked_up_at: null })).toBe(true);
    expect(fieldVisitOpen({ visit_kind: 'field', status: 'open', picked_up_at: '2026-12-14T10:00:00Z' })).toBe(false);
    expect(fieldVisitOpen({ visit_kind: 'field', status: 'completed', picked_up_at: null })).toBe(false);
    expect(fieldVisitOpen({ visit_kind: 'problem', status: 'open', picked_up_at: null })).toBe(false);
  });
  it('counts packed items', () => {
    expect(carryProgress([])).toEqual({ packed: 0, total: 0 });
    expect(carryProgress([{ packed_at: 'x' }, { packed_at: null }, { packed_at: 'y' }])).toEqual({ packed: 2, total: 3 });
  });
  it('a pick-up needs a reason; a signature needs the name, and a name needs the signature', () => {
    expect(pickUpError(' ', '', null)).toMatch(/why/);
    expect(pickUpError('Motor', '', 'data:image/png;base64,x')).toMatch(/name/);
    expect(pickUpError('Motor', 'Ravi', null)).toMatch(/sign/);
    expect(pickUpError('Motor', '', null)).toBeNull();
    expect(pickUpError('Motor', 'Ravi', 'data:image/png;base64,x')).toBeNull();
    // KAN-218: the signer's name in English letters
    expect(pickUpError('Motor', 'ரவி', 'data:image/png;base64,x')).toMatch(/English letters/);
    expect(pickUpSignature(' Ravi ', 'data:image/png;base64,x')).toEqual({ name: 'Ravi', image: 'data:image/png;base64,x' });
    expect(pickUpSignature('', null)).toBeNull();
  });
  it('finds the phone in the site contact and links the address to maps', () => {
    expect(sitePhone('Selvi (daughter) 98400 71111')).toBe('9840071111');
    expect(sitePhone('+91 98400-71111 after 6')).toBe('+919840071111');
    expect(sitePhone('Selvi')).toBeNull();
    expect(sitePhone(null)).toBeNull();
    expect(mapsLink('12 Main Road, Chennai')).toBe('https://www.google.com/maps/search/?api=1&query=12%20Main%20Road%2C%20Chennai');
  });
});
