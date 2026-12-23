/**
 * KAN-221: NMC results get a Mid_V band (15 mV, M0-M9) beside the group, so cells are binned by
 * grade + band (e.g. AG-M1). The band never changes the group.
 *
 * Runs on the 2-character NMC rules as published before KAN-223 (tests/fixtures/rules/GroupingRules-NMC-2char.yaml);
 * rules/GroupingRules-NMC.yaml now puts the 3Mid_V band in the code (nmcMidVCode.test.ts).
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { frameFromCsvText, resultToCsv } from '../../src/lib/cellGrouping/csv.ts';
import { applySteps } from '../../src/lib/cellGrouping/engine.ts';
import { buildResultWorkbook } from '../../src/lib/cellGrouping/excel.ts';
import * as XLSX from 'xlsx';
import { parseRules } from '../../src/lib/cellGrouping/loadRules.ts';
import { MID_V_BAND_COLUMN, binCounts, midVBand, withMidVBand, withMidVBandResult } from '../../src/lib/cellGrouping/midVBand.ts';

const rules = parseRules(readFileSync(new URL('../fixtures/rules/GroupingRules-NMC-2char.yaml', import.meta.url), 'utf8')).rules!;

/** Real cells of the 23-12-26 NMC BLUE CELL run (02-2-7 Unassigned, 06-2-4 RC), plus made-up edge cells. */
const BATCH = `Number,1Capacity(mAh),3End Voltage(mV),5Time(minute),5CC_Ratio(%),3Mid_V(mV)
01-2-1,3042,2982,132.8,90.74,3676
01-2-4,3170,2979,136.6,89.98,3666
02-2-7,4197,3000,169.7,72.2,3472
03-1-1,3228,2982,143.2,91.69,3668
05-1-1,3142,2990,142.1,83.69,3613
06-2-4,0,2999,134.5,91.03,3301
X-AG-low,3100,2990,134.0,91.0,3540
X-AG-blank,3100,2990,134.0,91.0,
X-AG-edge,3100,2990,134.0,91.0,3670
`;

function graded(chemistry = 'NMC') {
  return withMidVBandResult(applySteps(frameFromCsvText(BATCH), rules, { groupCol: 'Category' }), chemistry);
}
const byCell = (r: ReturnType<typeof graded>, col: string) =>
  Object.fromEntries((r.frame.data.Number as string[]).map((n, i) => [n, r.frame.data[col][i]]));

describe('Mid_V band (KAN-221)', () => {
  it('puts each Mid_V in its fixed 15 mV band', () => {
    expect(midVBand(3700)).toBe('Check test');
    expect(midVBand(3699.9)).toBe('M0');
    expect(midVBand(3685)).toBe('M0');
    expect(midVBand(3684)).toBe('M1');
    expect(midVBand(3670)).toBe('M1');
    expect(midVBand(3669.9)).toBe('M2');
    expect(midVBand(3655)).toBe('M2');
    expect(midVBand(3640)).toBe('M3');
    expect(midVBand(3564)).toBe('M9');
    expect(midVBand(3550)).toBe('M9');
    expect(midVBand(3549.9)).toBe('Not packed');
    expect(midVBand(0)).toBe('');
    expect(midVBand(null)).toBe('');
    expect(midVBand(Number.NaN)).toBe('');
  });

  it('adds the band right after the group column and never changes the group', () => {
    const r = graded();
    const plain = applySteps(frameFromCsvText(BATCH), rules, { groupCol: 'Category' });
    expect(r.frame.columns.indexOf(MID_V_BAND_COLUMN)).toBe(r.frame.columns.indexOf('Category') + 1);
    expect(r.frame.data.Category).toEqual(plain.frame.data.Category);
    const band = byCell(r, MID_V_BAND_COLUMN);
    expect(byCell(r, 'Category')['01-2-1']).toBe('AG');
    expect(band['01-2-1']).toBe('M1');
    expect(band['01-2-4']).toBe('M2');
    expect(band['05-1-1']).toBe('M5');
    expect(band['X-AG-edge']).toBe('M1');
    expect(band['X-AG-low']).toBe('Not packed');
  });

  it('gives no band to NA, retest (RC) cells or cells without a Mid_V', () => {
    const r = graded();
    const cat = byCell(r, 'Category');
    const band = byCell(r, MID_V_BAND_COLUMN);
    expect(cat['02-2-7']).toBe('Unassigned');
    expect(band['02-2-7']).toBe('');
    expect(cat['06-2-4']).toBe('RC');
    expect(band['06-2-4']).toBe('');
    expect(band['X-AG-blank']).toBe('');
  });

  it('writes the band in the downloaded CSV', () => {
    const csv = resultToCsv(graded()).split(/\r?\n/);
    expect(csv[0].endsWith(',Category,Mid_V band')).toBe(true);
    expect(csv.find((l) => l.startsWith('01-2-1,'))!.endsWith(',AG,M1')).toBe(true);
  });

  it('shows the band in the Excel Cell List and adds a Bins sheet', () => {
    const wb = buildResultWorkbook(graded());
    const list = XLSX.utils.sheet_to_json<string[]>(wb.Sheets['Cell List'], { header: 1 });
    expect(list[0]).toEqual(['Number', 'Category', 'Mid_V band', '3Capacity(mAh)']);
    expect(list.find((r) => r[0] === '01-2-1')!.slice(0, 3)).toEqual(['01-2-1', 'AG', 'M1']);
    const bins = XLSX.utils.sheet_to_json<Array<string | number>>(wb.Sheets.Bins, { header: 1 });
    expect(bins[0]).toEqual(['Bin', 'Group', 'Mid_V band', 'Cells']);
    expect(bins[1]).toEqual(['AG-M1', 'AG', 'M1', 2]);
  });

  it('leaves other chemistries unchanged', () => {
    const plain = applySteps(frameFromCsvText(BATCH), rules, { groupCol: 'Category' });
    expect(withMidVBandResult(plain, 'LFP')).toBe(plain);
    expect(withMidVBandResult(plain, 'LFP_6AH')).toBe(plain);
    expect(buildResultWorkbook(plain).SheetNames).not.toContain('Bins');
  });

  it('replaces an older band column (NA rerun of a saved report) instead of adding a second one', () => {
    const once = graded().frame;
    const twice = withMidVBand(once, 'Category', 'NMC', [rules]);
    expect(twice.columns.filter((c) => c === MID_V_BAND_COLUMN)).toHaveLength(1);
    expect(twice.data[MID_V_BAND_COLUMN]).toEqual(once.data[MID_V_BAND_COLUMN]);
  });

  it('counts the cells per bin (grade + band), largest grade first', () => {
    const r = graded();
    const bins = binCounts(r.frame, r.groupCol, r.outputRows);
    expect(bins.map((b) => [b.bin, b.cells])).toEqual([
      ['AG-M1', 2],
      ['AG-Not packed', 1],
      ['AI-M2', 1],
      ['BG-M2', 1],
      ['BI-M5', 1],
    ]);
  });
});
