/**
 * KAN-144: kWh is the business north star (sales, battery production, battery service). One way to turn a
 * battery's voltage and Ah into energy, used everywhere so all three report the same number.
 * Worked in whole numbers (voltage and Ah to one decimal) so 48 V × 31.5 Ah is exactly 1512 Wh.
 */

const tenths = (n: number): number => Math.round(Number(n) * 10);

/** Energy of one battery in Wh: V × Ah (to two decimals). */
export const wh = (voltageV: number, capacityAh: number): number => (tenths(voltageV) * tenths(capacityAh)) / 100;

/** Energy of `quantity` batteries in kWh: V × Ah / 1000 × quantity (to five decimals, exact for one-decimal inputs). */
export const kwh = (voltageV: number, capacityAh: number, quantity = 1): number =>
  (tenths(voltageV) * tenths(capacityAh) * Math.round(Number(quantity))) / 100000;

/** Adds kWh figures without floating drift (to five decimals). */
export const sumKwh = (values: number[]): number => Math.round(values.reduce((a, b) => a + Math.round(b * 100000), 0)) / 100000;

/** "30.24 kWh", "1.512 kWh", "1,250 kWh": up to three decimals, Indian grouping. */
export const kwhText = (value: number): string => `${Number(value).toLocaleString('en-IN', { maximumFractionDigits: 3 })} kWh`;
