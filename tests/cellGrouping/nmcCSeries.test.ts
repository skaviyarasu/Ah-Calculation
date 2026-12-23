/**
 * KAN-222: NMC cells with 5CC_Ratio 75-79.99 % get a C group (CA..CJ) instead of Unassigned
 * (owner, 23 Dec 2026). Same 5Time and 3End Voltage bands as A and B, plus 3Mid_V >= 3550 (Mid_V
 * standard MV-3). Added after BJ, before Unassigned: add-only, no graded cell moves.
 *
 * Runs on the 2-character NMC rules as published before KAN-223 (tests/fixtures/rules/GroupingRules-NMC-2char.yaml);
 * rules/GroupingRules-NMC.yaml now puts the 3Mid_V band in the code (nmcMidVCode.test.ts).
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { frameFromCsvText } from '../../src/lib/cellGrouping/csv.ts';
import { applySteps } from '../../src/lib/cellGrouping/engine.ts';
import { parseRules } from '../../src/lib/cellGrouping/loadRules.ts';
import { addOnlyProblems, codeScheme } from '../../src/lib/cellGrouping/naWorkbench.ts';

const yamlText = readFileSync(new URL('../fixtures/rules/GroupingRules-NMC-2char.yaml', import.meta.url), 'utf8');
/** The rules as published with KAN-220: the same file without the C series. */
const publishedText = yamlText.replace(/ {2}# C series[\s\S]*?(?= {2}- name: "Unassigned")/, '');

/** Real cells of the 23-12-26 NMC BLUE CELL run, plus three made-up edge cells (X-...). */
const BATCH = `Number,1Capacity(mAh),3End Voltage(mV),3Mid_V(mV),5Time(minute),5CC_Ratio(%)
01-2-1,3042,2982,3676,132.8,90.74
01-2-4,3170,2979,3664,136.6,89.98
05-1-1,3142,2990,3632,142.1,83.69
06-2-4,0,2999,3301,134.5,91.03
01-2-8,3943,2989,3578,149.7,79.01
04-3-7,4505,2994,3588,147.1,79.61
07-2-7,3124,2989,3566,148.3,78.57
08-2-8,3075,2993,3592,141.7,79.8
10-2-5,3108,2983,3584,147.5,78.32
11-3-8,3071,3000,3567,146.0,77.58
13-2-8,3095,2987,3561,149.1,77.93
02-2-7,4197,3000,3472,169.7,72.2
07-4-7,3354,2992,3490,150.4,76.85
10-3-1,3073,2998,3438,159.3,71.56
10-4-1,3074,2995,3473,167.7,49.04
09-3-3,2979,3000,3436,39.9,91.2
10-2-3,3053,2994,3432,25.7,92.92
X-low-midv,3100,2990,3549,145.0,78.0
X-130,3100,2990,3600,130.0,78.0
X-blank-midv,3100,2990,,145.0,78.0
`;

const parsed = parseRules(yamlText);
const rules = parsed.rules!;
const published = parseRules(publishedText).rules!;

function grade(r: typeof rules) {
  const result = applySteps(frameFromCsvText(BATCH), r, { groupCol: 'Category' });
  return Object.fromEntries((result.frame.data.Number as string[]).map((n, i) => [n, String(result.frame.data.Category[i])]));
}

const C_CELLS = ['01-2-8', '04-3-7', '07-2-7', '08-2-8', '10-2-5', '11-3-8', '13-2-8'];
const REJECTS = ['02-2-7', '07-4-7', '10-3-1', '10-4-1', '09-3-3', '10-2-3'];

describe('NMC C series (KAN-222)', () => {
  it('adds CA..CJ after BJ and before Unassigned, and nothing else changes', () => {
    expect(parsed.errors).toEqual([]);
    const names = rules.steps.map((s) => s.name);
    const c = ['CA', 'CB', 'CC', 'CD', 'CE', 'CF', 'CG', 'CH', 'CI', 'CJ'];
    expect(names.slice(names.indexOf('BJ') + 1, names.indexOf('Unassigned'))).toEqual(c);
    expect(names.filter((n) => !c.includes(String(n)))).toEqual(published.steps.map((s) => s.name));
    expect(addOnlyProblems(published, rules)).toEqual([]);
  });

  it('gives the 7 cells just under 80 % CI', () => {
    const now = grade(rules);
    for (const cell of C_CELLS) expect(now[cell], cell).toBe('CI');
  });

  it('leaves the rejects Unassigned and every graded cell where it was', () => {
    const before = grade(published);
    const now = grade(rules);
    for (const cell of REJECTS) expect(now[cell], cell).toBe('Unassigned');
    for (const cell of Object.keys(before)) if (before[cell] !== 'Unassigned') expect(now[cell], cell).toBe(before[cell]);
    expect(now['06-2-4']).toBe('RC');
  });

  it('keeps a cell below 3550 mV, or without a Mid_V, out of the C series', () => {
    const now = grade(rules);
    expect(now['X-low-midv']).toBe('Unassigned');
    expect(now['X-blank-midv']).toBe('Unassigned');
  });

  it('puts 130.0 min in CA only (CG starts at 130.01)', () => {
    expect(grade(rules)['X-130']).toBe('CA');
  });

  it('keeps the code scheme: first letter = CC ratio band', () => {
    const scheme = codeScheme(rules, '5CC_Ratio(%)');
    expect(scheme).not.toBeNull();
    expect(scheme!.pos).toBe(0);
  });
});
