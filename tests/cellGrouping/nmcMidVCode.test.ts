/**
 * KAN-223: the NMC group code gets the 3Mid_V band as a 3rd character (owner, 23 Dec 2026).
 * Fixed 15 mV bands: 0 = 3685 - 3699.99, 1 = 3670 - 3684.99 ... 9 = 3550 - 3564.99. Below 3550
 * or from 3700: Unassigned. RC stays first. The first two characters are the grade as before.
 * With such rules no separate Mid_V band column is added (it would repeat the 3rd character).
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { frameFromCsvText } from '../../src/lib/cellGrouping/csv.ts';
import { applySteps } from '../../src/lib/cellGrouping/engine.ts';
import { parseRules } from '../../src/lib/cellGrouping/loadRules.ts';
import { MID_V_BAND_COLUMN, binCounts, midVBand, rulesBandMidV, withMidVBand, withMidVBandResult } from '../../src/lib/cellGrouping/midVBand.ts';
import { codeScheme } from '../../src/lib/cellGrouping/naWorkbench.ts';

const parsed = parseRules(readFileSync(new URL('../../rules/GroupingRules-NMC.yaml', import.meta.url), 'utf8'));
const rules = parsed.rules!;
const twoChar = parseRules(readFileSync(new URL('../fixtures/rules/GroupingRules-NMC-2char.yaml', import.meta.url), 'utf8')).rules!;

/** Real cells of the 23-12-26 NMC BLUE CELL run, plus made-up edge cells (X-...). */
const BATCH = `Number,1Capacity(mAh),3End Voltage(mV),5Time(minute),5CC_Ratio(%),3Mid_V(mV)
01-2-1,3042,2982,132.8,90.74,3676
01-2-4,3170,2979,136.6,89.98,3666
01-2-8,3943,2989,149.7,79.01,3578
03-1-1,3228,2982,143.2,91.69,3668
05-1-1,3142,2990,142.1,83.69,3613
06-4-8,3066,2999,129.9,91.76,3672
06-2-4,0,2999,134.5,91.03,3301
02-2-7,4197,3000,169.7,72.2,3472
X-3685,3100,2990,134.0,91.0,3685
X-3684.5,3100,2990,134.0,91.0,3684.5
X-3550,3100,2990,134.0,91.0,3550
X-3549,3100,2990,134.0,91.0,3549
X-3700,3100,2990,134.0,91.0,3700
X-blank,3100,2990,134.0,91.0,
`;

const frame = () => frameFromCsvText(BATCH);
function grade(r = rules) {
  const result = applySteps(frame(), r, { groupCol: 'Category' });
  return Object.fromEntries((result.frame.data.Number as string[]).map((n, i) => [n, String(result.frame.data.Category[i])]));
}
const GRADES = twoChar.steps.filter((s) => s.filter && s.name !== 'RC').map((s) => String(s.name));

describe('NMC code with the 3Mid_V band (KAN-223)', () => {
  it('splits every grade into the 10 bands 0-9, RC first and Unassigned last', () => {
    expect(parsed.errors).toEqual([]);
    const names = rules.steps.map((s) => String(s.name));
    expect(GRADES).toHaveLength(30);
    expect(names).toEqual(['RC', ...GRADES.flatMap((g) => [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((d) => `${g}${d}`)), 'Unassigned']);
  });

  it('keeps each grade\u2019s other ranges and adds the fixed band of its 3rd character', () => {
    const lows = [3685, 3670, 3655, 3640, 3625, 3610, 3595, 3580, 3565, 3550];
    for (const g of twoChar.steps.filter((s) => s.filter && s.name !== 'RC')) {
      const others = g.filter!.conditions.filter((c) => c.col !== '3Mid_V(mV)').map((c) => JSON.stringify(c));
      lows.forEach((lo, d) => {
        const step = rules.steps.find((s) => s.name === `${g.name}${d}`)!;
        const conds = step.filter!.conditions;
        expect(conds.filter((c) => c.col !== '3Mid_V(mV)').map((c) => JSON.stringify(c))).toEqual(others);
        const mid = conds.filter((c) => c.col === '3Mid_V(mV)');
        expect(mid).toHaveLength(1);
        const [a, b] = mid[0].between!.map((x) => (typeof x === 'object' && x !== null && 'value' in x ? Number((x as { value: unknown }).value) : Number(x)));
        expect(a).toBe(lo);
        expect(b).toBeCloseTo(lo + 14.99, 6);
      });
    }
  });

  it('grades the real cells as grade + band, the same grade as before', () => {
    const before = grade(twoChar);
    const now = grade();
    expect(now['01-2-1']).toBe('AG1');
    expect(now['01-2-4']).toBe('BG2');
    expect(now['01-2-8']).toBe('CI8');
    expect(now['03-1-1']).toBe('AI2');
    expect(now['05-1-1']).toBe('BI5');
    expect(now['06-4-8']).toBe('AA1');
    for (const cell of ['01-2-1', '01-2-4', '01-2-8', '03-1-1', '05-1-1', '06-4-8']) {
      expect(now[cell].slice(0, 2), cell).toBe(before[cell]);
      expect(`M${now[cell][2]}`, cell).toBe(midVBand(Number(BATCH.split('\n').find((l) => l.startsWith(cell))!.split(',')[5])));
    }
  });

  it('keeps RC and Unassigned as they were', () => {
    const now = grade();
    expect(now['06-2-4']).toBe('RC');
    expect(now['02-2-7']).toBe('Unassigned');
  });

  it('puts the band edges in the right band and leaves cells outside 3550 - 3699.99 Unassigned', () => {
    const now = grade();
    expect(now['X-3685']).toBe('AG0');
    expect(now['X-3684.5']).toBe('AG1');
    expect(now['X-3550']).toBe('AG9');
    expect(now['X-3549']).toBe('Unassigned');
    expect(now['X-3700']).toBe('Unassigned');
    expect(now['X-blank']).toBe('Unassigned');
  });

  it('adds no separate Mid_V band column when the rules band the cells, and drops an older one', () => {
    expect(rulesBandMidV(rules)).toBe(true);
    expect(rulesBandMidV(twoChar)).toBe(false);
    const result = withMidVBandResult(applySteps(frame(), rules, { groupCol: 'Category' }), 'NMC');
    expect(result.frame.columns).not.toContain(MID_V_BAND_COLUMN);
    expect(binCounts(result.frame, 'Category')).toEqual([]);
    // a saved report of a run made before KAN-223 (with a band column), rerun with the banded rules
    const old = withMidVBand(applySteps(frame(), twoChar, { groupCol: 'Category' }).frame, 'Category', 'NMC', [twoChar]);
    expect(old.columns).toContain(MID_V_BAND_COLUMN);
    expect(withMidVBand(old, 'Category', 'NMC', [twoChar, rules]).columns).not.toContain(MID_V_BAND_COLUMN);
  });

  it('keeps the code scheme for the Unassigned cells page: 1st character = CC ratio band, 3rd = Mid_V band', () => {
    expect(codeScheme(rules, '5CC_Ratio(%)')!.pos).toBe(0);
    expect(codeScheme(rules, '3Mid_V(mV)')!.pos).toBe(2);
  });
});
