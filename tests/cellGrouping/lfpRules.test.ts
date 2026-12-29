/**
 * rules/GroupingRules-LFP.yaml: LFP groups with NMC-style codes (1st letter = capacity band,
 * 2nd = resistance band, R4 = D since KAN-163) and the old C/R name -> new code mapping in rules/LFP-group-mapping.csv.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { frameFromCsvText } from '../../src/lib/cellGrouping/csv.ts';
import { applySteps } from '../../src/lib/cellGrouping/engine.ts';
import { parseRules } from '../../src/lib/cellGrouping/loadRules.ts';

const yamlText = readFileSync(new URL('../../rules/GroupingRules-LFP.yaml', import.meta.url), 'utf8');
const mapping = readFileSync(new URL('../../rules/LFP-group-mapping.csv', import.meta.url), 'utf8')
  .trim()
  .split(/\r?\n/)
  .slice(1)
  .map((l) => l.split(','));

/** Values of a real LFP batch graded with the old provisional rules (Category = old group). */
const BATCH = `Number,3Capacity(mAh),4Fast_R(mOhm),CC_Ratio_Corr(%),Old
0-8-1,15152,4.7,100,C3R2
0-8-2,15137,3.7,99.99,C3R1
0-8-8,15087,4.4,100,C2R1
0-8-15,15059,4.5,100,C2R1
0-8-16,15123,5.2,99.97,C3R2
0-8-17,15097,5.6,99.95,NA
0-8-18,,,,NA
X-C1-R1,14850,4.1,99.5,C1R1
X-C1-R2,14900,5.5,99.5,C1R2
X-C2-R2,15000,4.51,99,C2R2
X-low-capacity,14300,4.0,99.9,NA
X-high-resistance,15100,7.51,99.9,NA
X-low-cc-ratio,15100,4.0,97.5,NA
0-8-1-dec9,14618,4.3,99.66,NA
0-8-10-dec9,14673,4.5,99.56,NA
X-Z-low-edge,14600,5.0,99,NA
X-Z-high-edge,14799.99,6.0,99,NA
X-below-Z,14599.99,4.0,99.9,NA
0-8-8-dec9,14475,3.8,99.82,NA
0-8-9-dec9,14579,2.1,99.71,NA
X-Y-low-edge,14400,5.0,99,NA
X-Y-high-edge,14599.99,6.0,99,NA
X-below-Y,14399.99,4.0,99.9,NA
0-5-4-dec17,14982,7,100,NA
0-5-16-dec17,15004,7.4,100,NA
0-5-20-dec17,15051,6.6,100,NA
0-5-19-dec17,15026,7.7,100,NA
0-5-23-dec17,14924,10.3,100,NA
X-AD-low-edge,14800,6.51,99,NA
X-CD-high-edge,15249.99,7.5,99,NA
X-ZD,14700,7.0,99,NA
X-YD,14500,7.0,99,NA
X-R4-low-cc-ratio,15000,7.0,97.5,NA
X-L-low-edge,14850,4.0,95,NA
X-L-high-edge,14500,6.0,97.99,NA
X-L-ZB,14700,5.0,96,NA
X-below-95,15000,4.0,94.99,NA
X-L-high-resistance,15000,7.51,96,NA
X-J-low-edge,14800,12.51,99,NA
X-J-high-edge,15100,13.5,99,NA
X-K-low-edge,14400,13.51,99,NA
X-K-high-edge,14950,14.5,99,NA
X-K-low-cc,14600,14.0,96,NA
X-J-real,15000,12.8,100,NA
X-above-M,15000,16.51,99,NA
`;

describe('LFP grouping rules with NMC-style codes', () => {
  const parsed = parseRules(yamlText);

  it('is a valid rules file with the preprocessing of the machine layout', () => {
    expect(parsed.errors).toEqual([]);
    expect(parsed.rules!.steps.map((s) => s.name)).toEqual(['AA', 'AB', 'AC', 'AD', 'BA', 'BB', 'BC', 'BD', 'CA', 'CB', 'CC', 'CD', 'ZA', 'ZB', 'ZC', 'ZD', 'YA', 'YB', 'YC', 'YD',
      // L series (KAN-166): low CC ratio, after every other group
      'YAL', 'YBL', 'YCL', 'YDL', 'ZAL', 'ZBL', 'ZCL', 'ZDL', 'AAL', 'ABL', 'ACL', 'ADL', 'BAL', 'BBL', 'BCL', 'BDL', 'CAL', 'CBL', 'CCL', 'CDL'].concat(
      parsed.rules!.steps.slice(40).map((s) => String(s.name))));
    // resistance bands E - M added from the NA page (18 Dec 2026), J and K (KAN-268), NA last
    const names = parsed.rules!.steps.map((s) => s.name);
    for (const r of 'EFGHIJKLM') for (const c of 'YZABC') for (const l of ['', 'L']) expect(names, `${c}${r}${l}`).toContain(`${c}${r}${l}`);
    expect(names).toHaveLength(131);
    expect(names[names.length - 1]).toBe('NA');
    expect(parsed.rules!.preprocess!.header).toHaveLength(62);
    expect(parsed.rules!.preprocess!.header!.slice(-3)).toEqual(['4Fast_R(mOhm)', 'CC_Ratio_Corr(%)', '5SOC_set(%)']);
  });

  const result = applySteps(frameFromCsvText(BATCH), parsed.rules!, { groupCol: 'Category' });
  const category = Object.fromEntries((result.frame.data.Number as string[]).map((n, i) => [n, result.frame.data.Category[i]]));
  const old = Object.fromEntries((result.frame.data.Number as string[]).map((n, i) => [n, result.frame.data.Old[i]]));
  const oldToNew = Object.fromEntries(mapping.filter(([o]) => !o.startsWith('(')).map(([o, n]) => [o, n]));

  it('gives every cell graded C1R1…C3R2 the code from the mapping table', () => {
    for (const [cell, was] of Object.entries(old)) {
      if (was === null || was === 'NA') continue; // the CSV reader treats "NA" as missing, like pandas
      expect(category[cell], `${cell} (${was})`).toBe(oldToNew[was as string]);
    }
  });

  it('groups a good cell with Fast_R 5.51 - 6.5 mOhm (was NA) in the new R3 band', () => {
    expect(category['0-8-17']).toBe('BC');
  });

  it('keeps NA for an incomplete test and for values outside every band', () => {
    for (const cell of ['0-8-18', 'X-low-capacity', 'X-above-M', 'X-below-Y']) expect(category[cell], cell).toBe('NA');
  });

  it('groups 14600 - 14799.99 mAh cells (was NA) in the new capacity band Z', () => {
    expect(category['0-8-1-dec9']).toBe('ZA');
    expect(category['0-8-10-dec9']).toBe('ZA');
    expect(category['X-Z-low-edge']).toBe('ZB');
    expect(category['X-Z-high-edge']).toBe('ZC');
  });

  it('groups 14400 - 14599.99 mAh cells (was NA) in the new capacity band Y', () => {
    expect(category['0-8-8-dec9']).toBe('YA');
    expect(category['0-8-9-dec9']).toBe('YA');
    expect(category['X-below-Z']).toBe('YA');
    expect(category['X-Y-low-edge']).toBe('YB');
    expect(category['X-Y-high-edge']).toBe('YC');
  });

  it('groups Fast_R 6.51 - 7.5 mOhm cells (was NA) in the new resistance band R4 = D (KAN-163)', () => {
    // real cells of batch 0-5, 17 Dec 2026
    expect(category['0-5-4-dec17']).toBe('BD');
    expect(category['0-5-16-dec17']).toBe('BD');
    expect(category['0-5-20-dec17']).toBe('BD');
    expect(category['X-AD-low-edge']).toBe('AD');
    expect(category['X-CD-high-edge']).toBe('CD');
    expect(category['X-ZD']).toBe('ZD');
    expect(category['X-YD']).toBe('YD');
  });

  it('groups above 7.5 mOhm in the 1 mOhm bands E - M (added from the NA page, 18 Dec 2026)', () => {
    expect(category['0-5-19-dec17']).toBe('BE');
    expect(category['0-5-23-dec17']).toBe('AG');
    expect(category['X-high-resistance']).toBe('CE');
  });

  it('fills the gap 12.51 - 14.5 mOhm with bands J and K (KAN-268); above 16.5 stays NA', () => {
    expect(category['X-J-low-edge']).toBe('AJ');
    expect(category['X-J-high-edge']).toBe('CJ');
    expect(category['X-K-low-edge']).toBe('YK');
    expect(category['X-K-high-edge']).toBe('BK');
    expect(category['X-K-low-cc']).toBe('ZKL');
    expect(category['X-J-real']).toBe('BJ');
    expect(category['X-above-M']).toBe('NA');
  });

  it('groups CC_Ratio_Corr 95 - 97.99 in the L series with the same capacity and resistance bands (KAN-166)', () => {
    expect(category['X-low-cc-ratio']).toBe('CAL');
    expect(category['X-R4-low-cc-ratio']).toBe('BDL');
    expect(category['X-L-low-edge']).toBe('AAL');
    expect(category['X-L-high-edge']).toBe('YCL');
    expect(category['X-L-ZB']).toBe('ZBL');
    // below 95: still NA
    expect(category['X-below-95']).toBe('NA');
    expect(category['X-L-high-resistance']).toBe('BEL');
    // a CC ratio of 98 or more keeps its 2-letter group
    expect(category['X-C2-R2']).toBe('BB');
  });

  it('each L group has the same capacity and resistance ranges as its 2-letter twin', () => {
    const steps = parsed.rules!.steps;
    const ranges = (name: string, col: string) => {
      const c = steps.find((s) => s.name === name)!.filter!.conditions.find((x) => 'col' in x && x.col === col) as { between: unknown[] };
      return JSON.stringify(c.between, (_k, v) => (v && typeof v === 'object' && 'value' in v ? v.value : v));
    };
    const l = steps.filter((s) => /^[YZABC][A-D]L$/.test(String(s.name)));
    expect(l).toHaveLength(20);
    for (const s of l) {
      const twin = String(s.name).slice(0, 2);
      for (const col of ['3Capacity(mAh)', '4Fast_R(mOhm)']) expect(ranges(String(s.name), col), `${s.name} ${col}`).toBe(ranges(twin, col));
      expect(ranges(String(s.name), 'CC_Ratio_Corr(%)')).toBe(JSON.stringify([95, 97.99]));
    }
  });

  it('maps every old name once, and every new code exists in the rules', () => {
    expect(oldToNew).toEqual({ C1R1: 'AA', C1R2: 'AB', C2R1: 'BA', C2R2: 'BB', C3R1: 'CA', C3R2: 'CB', NA: 'NA' });
    const codes = new Set(parsed.rules!.steps.map((s) => s.name));
    for (const [, code] of mapping) expect(codes.has(code), code).toBe(true);
  });
});
