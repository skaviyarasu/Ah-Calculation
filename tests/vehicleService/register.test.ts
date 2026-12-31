import { describe, expect, it } from 'vitest';
import {
  betterServiceType,
  defaultUnitKind,
  needsSticker,
  normalizeNumber,
  normalizeTag,
  stickerBaseUrl,
  tagFromScan,
  tagProblem,
  unitLabel,
  unitQrUrl,
  vehicleNumber,
} from '../../src/lib/vehicleService/index.ts';
import { registerChoiceProblem } from '../../src/components/vehicleService/register.tsx';
import type { ServiceType } from '../../src/lib/vehicleService/index.ts';

const type = (over: Partial<ServiceType>): ServiceType => ({
  id: 't',
  name: 'Battery service',
  code: 'BS',
  phases: ['inspection', 'in_service'],
  needs_vehicle: false,
  needs_serial: true,
  deviation_tolerance_pct: 10,
  labour_rate: null,
  labour_gst_pct: 18,
  at_risk_buffer_hours: 4,
  comeback_days: 30,
  follow_up_days: 3,
  skill_min_jobs: 3,
  skill_on_standard_pct: 70,
  skill_first_time_pct: 90,
  skill_period_days: 90,
  spares_at_repair: false,
  sort_order: 1,
  active: true,
  ...over,
});

describe('register normalising (mirrors the database)', () => {
  it('stores registration and chassis numbers without spaces or dashes', () => {
    expect(normalizeNumber(' tn 01-ab 1234 ')).toBe('TN01AB1234');
    expect(normalizeNumber(' - ')).toBeNull();
    expect(normalizeNumber(null)).toBeNull();
  });
  it('stores tags upper case without spaces, keeping dashes', () => {
    expect(normalizeTag(' u-000 012 ')).toBe('U-000012');
    expect(normalizeTag('')).toBeNull();
  });
  it('accepts pre-printed tags of 2 to 30 letters, digits or dashes', () => {
    expect(tagProblem('GN0042')).toBeNull();
    expect(tagProblem('')).toMatch(/Enter/);
    expect(tagProblem('A')).toMatch(/2 to 30/);
    expect(tagProblem('-AB')).toMatch(/2 to 30/);
    expect(tagProblem('AB/12')).toMatch(/2 to 30/);
  });
});

describe('sticker QR', () => {
  it('holds the app address with the tag, and a scan reads it back', () => {
    const url = unitQrUrl('U-000012', 'https://app.example.com/');
    expect(url).toBe('https://app.example.com/?unit=U-000012');
    expect(tagFromScan(url)).toBe('U-000012');
  });
  it('uses the configured base address, else the app address', () => {
    const origin = 'https://app.example.com';
    expect(stickerBaseUrl('https://scan.example.in/', origin)).toBe('https://scan.example.in');
    expect(stickerBaseUrl('https://scan.example.in/u', origin)).toBe('https://scan.example.in/u');
    expect(stickerBaseUrl(undefined, origin)).toBe(origin);
    expect(stickerBaseUrl('  ', origin)).toBe(origin);
    expect(stickerBaseUrl('scan.example.in', origin)).toBe(origin);
    expect(stickerBaseUrl('https://', origin)).toBe(origin);
  });
  it('a sticker made under one address scans in the app at another', () => {
    const url = unitQrUrl('U-000012', stickerBaseUrl('https://old.example.com', 'https://new.example.com'));
    expect(tagFromScan(url)).toBe('U-000012');
  });
  it('reads the bare number of a pre-printed sticker', () => {
    expect(tagFromScan(' gn0042 ')).toBe('GN0042');
  });
  it('ignores other links', () => {
    expect(tagFromScan('https://example.com/page')).toBeNull();
  });
});

describe('labels', () => {
  it('names vehicles by registration or chassis', () => {
    expect(vehicleNumber({ registration_type: 'registered', reg_no: 'TN01AB1234', chassis_no: null })).toBe('TN01AB1234');
    expect(vehicleNumber({ registration_type: 'unregistered', reg_no: null, chassis_no: 'MB123' })).toBe('Chassis MB123');
  });
  it('describes units and knows when a sticker is still to print', () => {
    expect(unitLabel({ tag_no: 'U-000001', kind: 'battery_pack', description: '60V pack' })).toBe('U-000001 · Battery pack · 60V pack');
    expect(needsSticker({ label_printed_at: null })).toBe(true);
    expect(needsSticker({ label_printed_at: '2026-12-09T10:00:00Z' })).toBe(false);
    expect(needsSticker(null)).toBe(false);
  });
  it('picks the usual unit kind per service type', () => {
    expect(defaultUnitKind('BS')).toBe('battery_pack');
    expect(defaultUnitKind('ES')).toBe('controller');
    expect(defaultUnitKind('XX')).toBe('other');
  });
});

describe('what a new job card needs', () => {
  const vehicle = { vehicle: { id: 'v', registration_type: 'registered' as const, reg_no: 'TN01', chassis_no: null, make_model: null, notes: null } };
  const newUnit = (tag_no: string | null) => ({ draft: { kind: 'battery_pack' as const, manufacturer_serial: null, description: null, tag_no } });
  it('asks for the vehicle when the type works on one', () => {
    expect(registerChoiceProblem(type({ needs_vehicle: true, needs_serial: false }), null, null)).toMatch(/vehicle/);
    expect(registerChoiceProblem(type({ needs_vehicle: true, needs_serial: false }), vehicle, null)).toBeNull();
  });
  it('asks for the unit when the type works on one', () => {
    expect(registerChoiceProblem(type({}), null, null)).toMatch(/unit/);
    expect(registerChoiceProblem(type({}), null, newUnit(null))).toBeNull();
  });
  it('checks the number of a pre-printed sticker', () => {
    expect(registerChoiceProblem(type({}), null, newUnit(''))).toMatch(/Enter/);
    expect(registerChoiceProblem(type({}), null, newUnit('GN0042'))).toBeNull();
  });
});

describe('betterServiceType', () => {
  const bs = { code: 'BS', active: true };
  const es = { code: 'ES', active: true };
  const vs = { code: 'VS', active: true };
  it('sends a controller, charger or motor from Battery to Electronics service', () => {
    for (const k of ['controller', 'charger', 'motor'] as const) expect(betterServiceType(bs, k, [bs, es, vs])).toBe(es);
  });
  it('sends a battery pack from Electronics to Battery service', () => {
    expect(betterServiceType(es, 'battery_pack', [bs, es, vs])).toBe(bs);
  });
  it('says nothing when the type fits, is another one, or the better one is not in use', () => {
    expect(betterServiceType(bs, 'battery_pack', [bs, es])).toBeNull();
    expect(betterServiceType(es, 'controller', [bs, es])).toBeNull();
    expect(betterServiceType(bs, 'other', [bs, es])).toBeNull();
    expect(betterServiceType(vs, 'controller', [vs, es])).toBeNull();
    expect(betterServiceType(bs, null, [bs, es])).toBeNull();
    expect(betterServiceType(null, 'controller', [bs, es])).toBeNull();
    expect(betterServiceType(bs, 'controller', [bs, { ...es, active: false }])).toBeNull();
  });
});
