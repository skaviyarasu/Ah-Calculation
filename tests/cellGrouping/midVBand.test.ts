/**
 * KAN-224 (owner, 23 Dec 2026): the grade + 3Mid_V band is only in the Category (AG1, from the
 * published NMC rules, KAN-223). No separate "Mid_V band" column anywhere: not in the result, the
 * CSV, the Excel or a rerun report. Operators download the Cell List only: Number, Category,
 * 3Capacity(mAh).
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import * as XLSX from 'xlsx';
import { frameFromCsvText, resultToCsv } from '../../src/lib/cellGrouping/csv.ts';
import { applySteps } from '../../src/lib/cellGrouping/engine.ts';
import { buildResultWorkbook, exportCellList } from '../../src/lib/cellGrouping/excel.ts';
import { parseRules } from '../../src/lib/cellGrouping/loadRules.ts';
import { MID_V_BAND_COLUMN, withoutMidVBand } from '../../src/lib/cellGrouping/midVBand.ts';

const rules = parseRules(readFileSync(new URL('../../rules/GroupingRules-NMC.yaml', import.meta.url), 'utf8')).rules!;

/** Real cells of the 23-12-26 NMC BLUE CELL run. */
const BATCH = `Number,1Capacity(mAh),3End Voltage(mV),3Capacity(mAh),5Time(minute),5CC_Ratio(%),3Mid_V(mV)
01-2-1,3042,2982,4300,132.8,90.74,3676
01-2-4,3170,2979,4310,136.6,89.98,3666
02-2-7,4197,3000,4250,169.7,72.2,3472
06-2-4,0,2999,4100,134.5,91.03,3301
`;
const graded = () => applySteps(frameFromCsvText(BATCH), rules, { groupCol: 'Category' });

describe('No Mid_V band column, Cell List for operators (KAN-224)', () => {
  it('has the band only in the Category, with no band column in the result or the CSV', () => {
    const r = graded();
    expect(r.frame.data.Category).toEqual(['AG1', 'BG2', 'Unassigned', 'RC']);
    expect(r.frame.columns).not.toContain(MID_V_BAND_COLUMN);
    expect(resultToCsv(r).split(/\r?\n/)[0]).not.toContain(MID_V_BAND_COLUMN);
    const wb = buildResultWorkbook(r);
    expect(wb.SheetNames).not.toContain('Bins');
  });

  it('gives operators one sheet with Number, Category and 3Capacity(mAh) only', () => {
    const wb = XLSX.read(exportCellList(graded()), { type: 'array' });
    expect(wb.SheetNames).toEqual(['Cell List']);
    const rows = XLSX.utils.sheet_to_json<Array<string | number>>(wb.Sheets['Cell List'], { header: 1 });
    expect(rows[0]).toEqual(['Number', 'Category', '3Capacity(mAh)']);
    expect(rows.slice(1).map((x) => x[1])).toEqual(['AG1', 'BG2', 'Unassigned', 'RC']);
    expect(rows[1]).toEqual(['01-2-1', 'AG1', 4300]);
  });

  it('drops the band column of a report saved on 23 Dec 2026 when it is rerun', () => {
    const saved = frameFromCsvText(`Number,3Mid_V(mV),Category,Mid_V band\n01-2-1,3676,AG,M1\n02-2-7,3472,Unassigned,\n`);
    const out = withoutMidVBand(saved);
    expect(out.columns).toEqual(['Number', '3Mid_V(mV)', 'Category']);
    expect(out.data[MID_V_BAND_COLUMN]).toBeUndefined();
    expect(withoutMidVBand(out)).toBe(out);
  });
});
