/**
 * KAN-220: NMC cells whose step 1 did not charge (1Capacity(mAh) = 0) go to RC (retest), placed
 * before every grade (owner, 23 Dec 2026). rules/GroupingRules-NMC.yaml = the published NMC rules
 * with RC added first. Retest groups stay out of the code scheme, the nearest groups and the overlap
 * check of the Unassigned cells page.
 *
 * Runs on the 2-character NMC rules as published before KAN-223 (tests/fixtures/rules/GroupingRules-NMC-2char.yaml);
 * rules/GroupingRules-NMC.yaml now puts the 3Mid_V band in the code (nmcMidVCode.test.ts).
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { frameFromCsvText } from '../../src/lib/cellGrouping/csv.ts';
import { applySteps } from '../../src/lib/cellGrouping/engine.ts';
import { parseRules } from '../../src/lib/cellGrouping/loadRules.ts';
import { addOnlyProblems, codeScheme, isRetestStep, nearestGroups } from '../../src/lib/cellGrouping/naWorkbench.ts';

/** The rules file without the C series (KAN-222, tested in nmcCSeries.test.ts), so this test stays about RC. */
const yamlText = readFileSync(new URL('../fixtures/rules/GroupingRules-NMC-2char.yaml', import.meta.url), 'utf8').replace(
  / {2}# C series[\s\S]*?(?= {2}- name: "Unassigned")/,
  '',
);
/** The rules as published before KAN-220: the same file without the RC step. */
const publishedText = yamlText.replace(/ {2}# RC = retest[\s\S]*?action: keep\r?\n\r?\n/, '');

/** Real cells of the 23-12-26 NMC BLUE CELL run, one per group, with the group the published rules gave them. */
const BATCH = `Number,1Capacity(mAh),3End Voltage(mV),5Time(minute),5CC_Ratio(%),Old
01-2-1,3042,2982,132.8,90.74,AG
01-2-4,3170,2979,136.6,89.98,BG
01-2-8,3943,2989,149.7,79.01,Unassigned
03-1-1,3228,2982,143.2,91.69,AI
05-1-1,3142,2990,142.1,83.69,BI
06-2-4,0,2999,134.5,91.03,AG
06-4-8,3066,2999,129.9,91.76,AA
10-4-5,0,2976,104.4,89.77,BC
X-blank-step1,,2990,134.0,91.0,AG
`;

const rules = parseRules(yamlText).rules!;
const published = parseRules(publishedText).rules!;

function grade(r: typeof rules) {
  const result = applySteps(frameFromCsvText(BATCH), r, { groupCol: 'Category' });
  return Object.fromEntries((result.frame.data.Number as string[]).map((n, i) => [n, String(result.frame.data.Category[i])]));
}

describe('NMC retest group RC (KAN-220)', () => {
  it('is the published rules with RC added as the first step and nothing else changed', () => {
    expect(parseRules(yamlText).errors).toEqual([]);
    expect(rules.steps[0].name).toBe('RC');
    expect(isRetestStep(rules.steps[0])).toBe(true);
    expect(rules.steps.slice(1).map((s) => s.name)).toEqual(published.steps.map((s) => s.name));
    expect(addOnlyProblems(published, rules)).toEqual([]);
  });

  it('gives RC to the cells whose step 1 recorded 0, whatever step 5 shows', () => {
    const now = grade(rules);
    expect(now['06-2-4']).toBe('RC');
    expect(now['10-4-5']).toBe('RC');
  });

  it('keeps every other cell in the group the published rules give it', () => {
    const before = grade(published);
    const now = grade(rules);
    for (const cell of Object.keys(now)) if (!['06-2-4', '10-4-5'].includes(cell)) expect(now[cell], cell).toBe(before[cell]);
    expect(now['01-2-1']).toBe('AG');
    expect(now['01-2-8']).toBe('Unassigned');
    expect(now['X-blank-step1']).toBe('AG'); // no value is not a 0: RC needs step 1 to have recorded 0
  });

  it('leaves RC out of the code scheme, so NMC codes are still worked out from the letters', () => {
    const scheme = codeScheme(rules, '5CC_Ratio(%)');
    expect(scheme).not.toBeNull();
    expect(scheme!.pos).toBe(0);
    expect(scheme).toEqual(codeScheme(published, '5CC_Ratio(%)'));
  });

  it('never offers RC as the nearest group of an NA cell', () => {
    const frame = frameFromCsvText(BATCH);
    const row = (frame.data.Number as string[]).indexOf('01-2-8');
    const near = nearestGroups(frame, row, rules, 5).map((g) => g.name);
    expect(near).not.toContain('RC');
    expect(near).toEqual(nearestGroups(frame, row, published, 5).map((g) => g.name));
  });

  it('does not report a later new group as overlapping RC', () => {
    const next = parseRules(
      yamlText.replace('  - name: "Unassigned"', `  - name: "CI"
    filter:
      all:
        - { col: "5CC_Ratio(%)", between: [75, 79.99] }
        - { col: "5Time(minute)", between: [140.1, 150.0] }
        - { col: "3End Voltage(mV)", between: [2950, 3001] }
    then:
      action: keep

  - name: "Unassigned"`),
    ).rules!;
    expect(next.steps.map((s) => s.name)).toContain('CI');
    expect(addOnlyProblems(rules, next)).toEqual([]);
  });
});
