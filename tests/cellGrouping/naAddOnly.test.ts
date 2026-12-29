/**
 * KAN-164: the NA page only adds new groups for NA cells. Group codes follow the published scheme,
 * a new range can be added to every capacity band, existing groups never change, and a validation
 * sheet lists what the new rules do. Checked on the real LFP batch 0-5 (17 Dec 2026) with the rules
 * as they were before KAN-163 added the Fast_R band R4 by hand.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { frameFromCsvText } from '../../src/lib/cellGrouping/csv.ts';
import { parseRules } from '../../src/lib/cellGrouping/loadRules.ts';
import {
  addOnlyProblems,
  applySuggestions,
  codeScheme,
  stepsOverlap,
  suggestSteps,
  suggestionsForEveryBand,
  unassignedCells,
  validateProposal,
  validationSheetCsv,
  type RunReport,
} from '../../src/lib/cellGrouping/naWorkbench.ts';
import { stepLines } from '../../src/lib/cellGrouping/rerun.ts';
import { groupFilesForTry } from '../../src/lib/cellGrouping/tryFiles.ts';

/** The LFP rules these cases were written against (rules/GroupingRules-LFP.yaml before KAN-268 added the bands E - M). */
const NOW = readFileSync(new URL('../fixtures/rules/GroupingRules-LFP-2026-12-18-repo.yaml', import.meta.url), 'utf8');
/** The LFP rules without the L series (KAN-166): its groups and their comment line removed. */
const WITHOUT_L = NOW.replace(/\r\n/g, '\n').replace(/ {2}# L series.*?\n/, '').replace(/ {2}- name: "[ABCZY][A-D]L".*?\n\n/gs, '');
/** The LFP rules before KAN-163: also without the R4 groups (AD, BD, CD, ZD, YD). */
const BEFORE = WITHOUT_L.replace(/ {2}- name: "[ABCZY]D".*?\n\n/gs, '');
const before = parseRules(BEFORE).rules!;
const now = parseRules(NOW).rules!;

/** Batch 0-5 as graded with the rules before KAN-163 (Category = saved group, NA = no group). */
const BATCH = `Number,3Capacity(mAh),4Fast_R(mOhm),CC_Ratio_Corr(%),ERROR,Category
0-5-1,14900,3.4,100,---,AA
0-5-2,14979,3.1,100,---,BA
0-5-3,15058,2.9,100,---,BA
0-5-4,14982,7,100,---,NA
0-5-5,15077,2.1,100,---,BA
0-5-6,15037,2.1,100,---,BA
0-5-7,15033,4.6,100,---,BB
0-5-8,15045,5.1,100,---,BB
0-5-9,15022,6.5,100,---,BC
0-5-10,14978,3.2,99.99,---,BA
0-5-11,15033,7.1,100,---,NA
0-5-12,15009,6.3,100,---,BC
0-5-13,15004,2.9,100,---,BA
0-5-14,15010,7.1,100,---,NA
0-5-15,14996,3,100,---,BA
0-5-16,15004,7.4,100,---,NA
0-5-17,14989,0,99.99,---,BA
0-5-18,15023,5.5,99.99,---,BB
0-5-19,15026,7.7,100,---,NA
0-5-20,15051,6.6,100,---,NA
0-5-21,14982,9.7,100,---,NA
0-5-22,15023,7.1,100,---,NA
0-5-23,14924,10.3,100,---,NA
0-5-24,14943,3.5,99.99,---,AA
0-5-25,14990,7.7,99.43,---,NA
`;
const run: RunReport = { runId: 'r05', label: '17 Dec 0-5', chemistry: 'LFP', frame: frameFromCsvText(BATCH), groupCol: 'Category' };
const R4_CELLS = ['0-5-4', '0-5-11', '0-5-14', '0-5-16', '0-5-20', '0-5-22'];

describe('group codes follow the published scheme', () => {
  it('finds which character of the LFP codes names each range', () => {
    expect(BEFORE).not.toContain('"BD"');
    expect(before.steps.map((s) => s.name)).toEqual(['AA', 'AB', 'AC', 'BA', 'BB', 'BC', 'CA', 'CB', 'CC', 'ZA', 'ZB', 'ZC', 'YA', 'YB', 'YC', 'NA']);
    expect(codeScheme(before, '4Fast_R(mOhm)')?.pos).toBe(1);
    expect(codeScheme(before, '3Capacity(mAh)')?.pos).toBe(0);
    // CC_Ratio_Corr is the same range in every group: no character names it
    expect(codeScheme(before, 'CC_Ratio_Corr(%)')).toBeNull();
  });

  const suggestions = suggestSteps(unassignedCells([run], before), before);
  const bd = suggestions.find((s) => s.name === 'BD')!;

  it('suggests BD (Fast_R 6.51 - 7.5) for the 6 cells just above R3, named by the scheme', () => {
    expect(bd).toMatchObject({ fromStep: 'BC', col: '4Fast_R(mOhm)', between: [6.51, 7.5], bandsAway: 1 });
    expect(bd.cells.map((c) => c.split(': ')[1])).toEqual(R4_CELLS);
    // cells further out get bands further away (E = 7.51 - 8.5), never a NEW-n placeholder
    expect(suggestions.find((s) => s.name === 'BE')).toMatchObject({ between: [7.51, 8.5], bandsAway: 2 });
    expect(suggestions.every((s) => !s.name.startsWith('NEW-'))).toBe(true);
  });

  it('adds the same new range to every capacity band on request: AD, CD, ZD and YD', () => {
    const copies = suggestionsForEveryBand([bd], before);
    expect(copies.map((c) => [c.name, c.fromStep, c.between, c.copyOf, c.cells.length])).toEqual([
      ['AD', 'AC', [6.51, 7.5], 'BD', 0],
      ['CD', 'CC', [6.51, 7.5], 'BD', 0],
      ['ZD', 'ZC', [6.51, 7.5], 'BD', 0],
      ['YD', 'YC', [6.51, 7.5], 'BD', 0],
    ]);
  });

  it('gives the same groups as the R4 band added by hand in KAN-163', () => {
    const all = [bd, ...suggestionsForEveryBand([bd], before)];
    const made = parseRules(applySuggestions(BEFORE, all, before)).rules!;
    for (const code of ['AD', 'BD', 'CD', 'ZD', 'YD']) {
      const mine = made.steps.find((s) => s.name === code)!;
      const kan163 = now.steps.find((s) => s.name === code)!;
      expect(stepLines(mine), code).toEqual(stepLines(kan163));
    }
  });
});

describe('only new groups: existing groups never change', () => {
  const bd = suggestSteps(unassignedCells([run], before), before).find((s) => s.name === 'BD')!;
  const all = [bd, ...suggestionsForEveryBand([bd], before)];
  const proposal = applySuggestions(BEFORE, all, before);
  const next = parseRules(proposal).rules!;

  it('keeps every existing group as written and adds the new ones before NA', () => {
    const at = BEFORE.indexOf('  - name: "NA"');
    expect(proposal.startsWith(BEFORE.slice(0, at))).toBe(true);
    expect(proposal.endsWith(BEFORE.slice(at))).toBe(true);
    expect(next.steps.map((s) => s.name).slice(-6)).toEqual(['BD', 'AD', 'CD', 'ZD', 'YD', 'NA']);
    expect(addOnlyProblems(before, next)).toEqual([]);
  });

  it('the check groups the 6 cells and moves no graded cell', () => {
    const v = validateProposal(proposal, [run], before);
    expect(v.nowGrouped.map((c) => [c.cellId, c.to])).toEqual(R4_CELLS.map((c) => [c, 'BD']));
    expect(v.changed).toEqual([]);
    expect(v.stillUnassigned.map((c) => c.cellId)).toEqual(['0-5-19', '0-5-21', '0-5-23', '0-5-25']);
  });

  it('cells saved under older group names do not block: only a move caused by the new groups does (KAN-165)', () => {
    // A run graded with older rules: the cells now in BA were saved as C2R1, BB as C2R2.
    const old = BATCH.replace(/,BA\r?$/gm, ',C2R1').replace(/,BB\r?$/gm, ',C2R2');
    const oldRun: RunReport = { ...run, runId: 'old', label: '10 Dec 0-5', frame: frameFromCsvText(old) };
    const v = validateProposal(proposal, [oldRun], before);
    expect(v.changed).toEqual([]);
    expect(v.gradedEarlier.length).toBeGreaterThan(0);
    expect(new Set(v.gradedEarlier.map((c) => `${c.from}→${c.to}`))).toEqual(new Set(['C2R1→BA', 'C2R2→BB']));
    expect(v.nowGrouped.map((c) => c.cellId)).toEqual(R4_CELLS);
    const sheet = validationSheetCsv(v, [oldRun], ['4Fast_R(mOhm)']);
    expect(sheet).toContain('C2R1,BA,Graded with older rules (not changed by the new groups)');
    // A proposal that really moves a graded cell still blocks, whatever name it was saved under.
    const narrowed = proposal.replace(/("BA".*?4Fast_R\(mOhm\)",\s*between: \[)0, 4\.5\]/s, '$10, 2.5]');
    expect(narrowed).not.toBe(proposal);
    const moved = validateProposal(narrowed, [oldRun], before).changed;
    expect(moved.length).toBeGreaterThan(0);
    expect(moved.every((c) => c.from === 'C2R1' && c.to !== 'BA')).toBe(true);
  });

  it('refuses a file that changes, removes or moves an existing group', () => {
    const widened = parseRules(proposal.replace(/("BC".*?between: \[)5\.51, 6\.5\]/s, '$15.51, 7.5]')).rules!;
    expect(addOnlyProblems(before, widened)).toEqual([expect.stringContaining('Group BC was changed')]);
    const removed = parseRules(BEFORE.replace(/ {2}- name: "YC".*?\n\n/s, '')).rules!;
    expect(addOnlyProblems(before, removed)).toEqual(['Group YC was removed.']);
    const steps = BEFORE.match(/ {2}- name: "(AA|AB)".*?\n\n/gs)!;
    const swapped = parseRules(BEFORE.replace(steps[0] + steps[1], steps[1] + steps[0])).rules!;
    expect(addOnlyProblems(before, swapped)).toEqual(['The order of the existing groups changed.']);
  });

  it('refuses a new group that overlaps an existing one, comes after NA or has no conditions', () => {
    const overlap = BEFORE.replace(
      '  - name: "NA"',
      '  - name: "BX"\n    filter:\n      all:\n        - { col: "3Capacity(mAh)", between: [14950, 15099.99] }\n        - { col: "4Fast_R(mOhm)", between: [6.0, 7.5] }\n    then:\n      action: keep\n\n  - name: "NA"',
    );
    expect(addOnlyProblems(before, parseRules(overlap).rules!)).toEqual([expect.stringMatching(/^New group BX overlaps BC/)]);
    const afterNa = BEFORE.replace(/\n*$/, '\n') + '  - name: "BD"\n    filter:\n      all:\n        - { col: "3Capacity(mAh)", between: [14950, 15099.99] }\n        - { col: "4Fast_R(mOhm)", between: [6.51, 7.5] }\n    then:\n      action: keep\n';
    expect(addOnlyProblems(before, parseRules(afterNa).rules!)).toEqual(['New group BD comes after the NA step: it would never get a cell.']);
    const catchAll = BEFORE.replace('  - name: "NA"', '  - name: "ALL"\n    then:\n      action: keep\n\n  - name: "NA"');
    expect(addOnlyProblems(before, parseRules(catchAll).rules!)).toEqual(['New group ALL has no conditions: it would take every cell not grouped above.']);
  });

  it('ranges that only touch at a gap do not overlap; shared ranges do', () => {
    const [bc] = before.steps.filter((s) => s.name === 'BC');
    const [bb] = before.steps.filter((s) => s.name === 'BB');
    const [ac] = before.steps.filter((s) => s.name === 'AC');
    expect(stepsOverlap(bc, bb)).toBe(false);
    expect(stepsOverlap(bc, ac)).toBe(false);
    expect(stepsOverlap(bc, bc)).toBe(true);
  });
});

describe('validation sheet', () => {
  it('lists each cell with the values the rules check, its group now and its new group', () => {
    const bd = suggestSteps(unassignedCells([run], before), before).find((s) => s.name === 'BD')!;
    const proposal = applySuggestions(BEFORE, [bd], before);
    const v = validateProposal(proposal, [run], before);
    const lines = validationSheetCsv(v, [run], ['3Capacity(mAh)', '4Fast_R(mOhm)', 'CC_Ratio_Corr(%)']).trim().split('\r\n');
    expect(lines[0]).toBe('Run,Cell,3Capacity(mAh),4Fast_R(mOhm),CC_Ratio_Corr(%),Group now,New group,Result');
    expect(lines[1]).toBe('17 Dec 0-5,0-5-4,14982,7,100,NA,BD,NA → new group');
    expect(lines.filter((l) => l.endsWith('NA → new group'))).toHaveLength(6);
    expect(lines.filter((l) => l.endsWith('Stays NA'))).toHaveLength(4);
    expect(lines).toHaveLength(11);
  });
});

describe('try files without saving a run', () => {
  const SIMPLE = 'steps:\n  - name: "G1"\n    filter:\n      all:\n        - { col: "R", between: [0, 5] }\n    then:\n      action: keep\n  - name: "NA"\n    then:\n      action: keep\n';
  const simple = parseRules(SIMPLE).rules!;

  it('groups a converted CSV with the published rules into a report like a saved run', () => {
    const data = new TextEncoder().encode('Number,R\nc1,3\nc2,9\n');
    const { report } = groupFilesForTry([{ name: 'batch.csv', data }], 'NMC', simple, 'Tried: batch.csv');
    expect(report.groupCol).toBe('Category');
    expect(report.frame.data.Number).toEqual(['c1', 'c2']);
    expect(unassignedCells([report], simple).map((c) => c.cellId)).toEqual(['c2']);
  });

  it('refuses a CSV when the rules expect the raw machine export, and per-cell reports for NMC', () => {
    const data = new TextEncoder().encode('Number,R\nc1,3\n');
    expect(() => groupFilesForTry([{ name: 'a.csv', data }], 'LFP', now, 'x')).toThrow(/raw grading-machine export/);
    expect(() => groupFilesForTry([{ name: 'a.csv', data }, { name: 'b.csv', data }], 'NMC', simple, 'x')).toThrow(/one grading-machine export/);
  });
});

describe('LFP low CC ratio series L (KAN-166)', () => {
  const withoutL = parseRules(WITHOUT_L).rules!;
  // Cells as graded before the L series: the NEW-1 cell of 18 Dec (BD ranges, CC 96) and a few others.
  const CELLS = `Number,3Capacity(mAh),4Fast_R(mOhm),CC_Ratio_Corr(%),ERROR,Category
c-ok,15000,4.0,99.5,---,BA
c-new1,15000,7.0,96,---,NA
c-low-a,14850,3.0,97.99,---,NA
c-below95,15000,4.0,94.5,---,NA
c-high-r,15000,8.0,96,---,NA
`;
  const lRun: RunReport = { runId: 'l', label: '18 Dec', chemistry: 'LFP', frame: frameFromCsvText(CELLS), groupCol: 'Category' };

  it('is only new groups added to the published rules, before NA', () => {
    expect(addOnlyProblems(withoutL, now)).toEqual([]);
    expect(now.steps.map((s) => s.name).slice(-2)).toEqual(['CDL', 'NA']);
  });

  it('the check groups the low CC ratio cells and moves no graded cell', () => {
    const v = validateProposal(NOW, [lRun], withoutL);
    expect(v.changed).toEqual([]);
    expect(v.nowGrouped.map((c) => [c.cellId, c.to])).toEqual([
      ['c-new1', 'BDL'],
      ['c-low-a', 'AAL'],
    ]);
    expect(v.stillUnassigned.map((c) => c.cellId)).toEqual(['c-below95', 'c-high-r']);
  });

  it('reads the 3-letter codes: a new resistance band of BDL is named BEL, not NEW-n', () => {
    expect(codeScheme(now, '4Fast_R(mOhm)')?.pos).toBe(1);
    expect(codeScheme(now, '3Capacity(mAh)')?.pos).toBe(0);
    const suggestions = suggestSteps(unassignedCells([lRun], now), now);
    const bel = suggestions.find((s) => s.name === 'BEL');
    expect(bel?.fromStep).toBe('BDL');
    // CC ratio below 95 has no series: such a suggestion keeps a NEW-n name
    expect(suggestions.filter((s) => s.name.startsWith('NEW-')).every((s) => s.col === 'CC_Ratio_Corr(%)')).toBe(true);
  });
});
