/**
 * Fixed-timing LFP Fast_R (KAN-169 criterion 1). The synthetic cells copy the end of step 3 and
 * the start of step 4 of real cells 0-5-1, 0-5-2 and 0-5-9 (20 Dec 2026 batch). The whole batch
 * also runs against the recorded files when CELL_MATCHING_LFP_DIR names their folder.
 */
import { existsSync, readFileSync } from 'node:fs';
import * as XLSX from 'xlsx';
import { describe, expect, it } from 'vitest';
import { convertSamples, flattenedNames, machineColumns, parseReport, type Sample } from '../../src/lib/cellGrouping/lfpConvert.ts';
import { fixedFastR } from '../../src/lib/cellMatching/fastR.ts';

/** A cell: 40 full-current discharge rows 12 s apart, then the given step-3 tail and step-4 head. */
function cell(tail3: Array<[number, number]>, head4: Array<[number, number, number]>): Sample[] {
  const s: Sample[] = [];
  let t = 0;
  for (let k = 0; k < 40; k++) s.push({ step: 3, i: -10000, v: 3300 - k * 10, q: k * 33, t: (t += 12) });
  for (const [i, v] of tail3) s.push({ step: 3, i, v, q: 1400, t: (t += 12) });
  const stop = t;
  for (const [i, v, dt] of head4) s.push({ step: 4, i, v, q: 0, t: stop + dt });
  return s;
}

describe('fixedFastR', () => {
  it('0-5-2: reads the 12 s row, not the 1 s row still at -38 mA (old value 2.3)', () => {
    const r = fixedFastR(cell([[-10000, 2845], [-10000, 2818], [-10000, 2801]], [[-38, 2824, 1], [0, 2864, 12], [0, 2876, 24]]));
    expect(r).toMatchObject({ value: 6.3, vDcEnd: 2801, vRest: 2864, amps: 10, restSeconds: 12, reason: null });
  });

  it('0-5-9: the 1 s row at -2277 mA is skipped the same way, so both cells are read alike', () => {
    expect(fixedFastR(cell([[-10000, 2824], [-10000, 2801]], [[-2277, 2823, 1], [0, 2864, 13]])).value).toBe(6.3);
  });

  it('0-5-1: the last step-3 rows are the -41 mA tail, so V_DC_end is the last full-current row (old value 0)', () => {
    const r = fixedFastR(cell([[-10000, 2801], [-41, 2835], [-41, 2835]], [[-14, 2835, 0], [-6, 2895, 12], [-6, 2908, 23]]));
    expect(r).toMatchObject({ value: 9.4, vDcEnd: 2801, vRest: 2895 });
  });

  it('the median ignores the ramp rows at the start of the discharge', () => {
    const s = cell([[-10000, 2801]], [[0, 2864, 12]]);
    s.unshift({ step: 3, i: 0, v: 3470, q: 0, t: 0 }, { step: 3, i: -9288, v: 3387, q: 13, t: 1 });
    expect(fixedFastR(s)).toMatchObject({ amps: 10, value: 6.3 });
  });

  it('gives a reason instead of a value when there is no usable rest row', () => {
    expect(fixedFastR(cell([[-10000, 2801]], [[-38, 2824, 1]])).reason).toBe('No rest row 10 s or more after the discharge with current below 50 mA');
    expect(fixedFastR(cell([[-10000, 2801]], []))).toMatchObject({ value: null, reason: 'No step 4 rows' });
    expect(fixedFastR([]).reason).toBe('No step 3 rows');
  });

  it('thresholds are parameters', () => {
    const s = cell([[-10000, 2801]], [[-38, 2824, 1], [0, 2864, 12]]);
    expect(fixedFastR(s, { minRestSeconds: 1 }).value).toBe(2.3);
  });

  // set CELL_MATCHING_LFP_DIR to the folder holding 0-5-1.xlsx ... 0-5-25.xlsx of 20 Dec 2026
  const dir = process.env.CELL_MATCHING_LFP_DIR;
  const expected = [9.4, 6.3, 6.6, 5.9, 6.2, 5.0, 5.6, 5.8, 6.3, 6.3, 5.8, 4.9, 5.0, 5.9, 6.0, 6.6, 5.3, 5.2, 5.6, 7.6, 8.7, 7.4, 7.1, 6.2, 9.6];
  const files = expected.map((_, k) => `${dir}/0-5-${k + 1}.xlsx`);
  it.skipIf(!dir || !files.every((f) => existsSync(f)))('recorded batch 0-5-1 to 0-5-25: one consistent group, conversion uses it (KAN-267)', () => {
    const names = flattenedNames(machineColumns());
    const oldCol = names.indexOf('4Fast_R(mOhm)');
    files.forEach((f, k) => {
      const wb = XLSX.read(readFileSync(f), { cellDates: true });
      const parsed = parseReport(XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: true }));
      expect(fixedFastR(parsed.samples).value, `0-5-${k + 1}`).toBe(expected[k]);
      // KAN-267: the grading conversion now writes the same value (0-5-1 was 0 with the old rule)
      expect(Number(convertSamples(`0-5-${k + 1}`, k + 1, parsed.samples)[oldCol]), `0-5-${k + 1}`).toBe(expected[k]);
    });
  }, 120_000);
});
