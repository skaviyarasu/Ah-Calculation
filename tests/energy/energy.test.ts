import { describe, expect, it } from 'vitest';
import { kwh, kwhText, sumKwh, wh } from '../../src/lib/energy/index.ts';

describe('kWh (KAN-144, the business north star)', () => {
  it('turns V and Ah into Wh and kWh exactly', () => {
    expect(wh(48, 31.5)).toBe(1512);
    expect(kwh(48, 31.5)).toBe(1.512);
    expect(kwh(48, 31.5, 20)).toBe(30.24);
    expect(kwh(51.2, 32, 3)).toBe(4.9152);
    expect(wh(51.2, 100)).toBe(5120);
    expect(kwh(12.8, 6, 7)).toBe(0.5376);
  });
  it('adds without drift', () => {
    expect(sumKwh([0.1, 0.2])).toBe(0.3);
    expect(sumKwh([30.24, 4.9152, 1.512])).toBe(36.6672);
    expect(sumKwh([])).toBe(0);
  });
  it('shows up to three decimals', () => {
    expect(kwhText(30.24)).toBe('30.24 kWh');
    expect(kwhText(1.512)).toBe('1.512 kWh');
    expect(kwhText(4.9152)).toBe('4.915 kWh');
    expect(kwhText(1250)).toBe('1,250 kWh');
  });
});
