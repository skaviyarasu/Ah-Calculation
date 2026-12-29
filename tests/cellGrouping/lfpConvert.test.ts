/**
 * LFP per-cell report conversion (spec: LFP-to-grading-report-conversion.md, section 9).
 * TC-GRD-020/021 also run against a real report named by LFP_SAMPLE_REPORT, and TC-GRD-028
 * against a real machine export named by CELL_GROUPING_RAW_INPUT. They are skipped when unset.
 */
import { existsSync, readFileSync } from 'node:fs';
import * as XLSX from 'xlsx';
import { describe, expect, it } from 'vitest';
import { applySteps, summarizeGroups } from '../../src/lib/cellGrouping/engine.ts';
import {
  batchPreprocess,
  cellIdFromFileName,
  convertBatch,
  flattenedNames,
  isPerCellReport,
  machineColumns,
  machineSheetRows,
  parseReport,
  roundText,
} from '../../src/lib/cellGrouping/lfpConvert.ts';
import type { TableCell } from '../../src/lib/cellGrouping/lfpConvert.ts';
import { parseRules } from '../../src/lib/cellGrouping/loadRules.ts';
import { preprocessExcel, preprocessSheetRows } from '../../src/lib/cellGrouping/preprocess.ts';
import { unzipSync } from 'fflate';
import { batchToXlsx, mergedFileXlsx, mergedFiles, rawFilesZip, readReportInputs, readReportTable } from '../../src/lib/cellGrouping/reportFiles.ts';

const HEADER = ['Voltage(mV)', 'Current(mA)', 'Capacity(mAh)', 'h/m/s', 'Current Step', 'Cycles', 'Status', 'Time'];

/** A plausible LFP per-cell report following the machine program (spec 2.2), one sample every 10 s. */
function makeReport(opts: { skipStep?: number; maxV1?: number; capScale?: number; tail?: boolean } = {}): string[][] {
  const rows: string[][] = [HEADER];
  let t = Date.UTC(2026, 10, 11, 10, 45, 50) / 1000;
  const push = (v: number, i: number, q: number, step: number, status: string) => {
    if (step === opts.skipStep) return;
    const d = new Date(t * 1000);
    const time = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')} ${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}:${String(d.getUTCSeconds()).padStart(2, '0')}`;
    rows.push([String(Math.round(v)), String(Math.round(i)), String(Math.round(q)), '0:0:0', String(step), '0', status, time]);
    t += 10;
  };
  const scale = opts.capScale ?? 1;
  const maxV1 = opts.maxV1 ?? 3662;
  // 1: CC at 7500 mA from 3290 to 3650, then CV taper
  let q = 0;
  for (let k = 0; k < 540; k++) {
    q += (7500 * 10) / 3600;
    push(Math.min(3290 + k * 0.68, maxV1), 7500, q, 1, 'Con-C&V Charge');
  }
  for (let k = 0; k < 40; k++) {
    const i = 7500 * Math.exp(-k / 15);
    q += (i * 10) / 3600;
    push(Math.min(3651, maxV1), Math.max(i, 478), q, 1, 'Con-C&V Charge');
  }
  for (let k = 0; k < 30; k++) push(3640 - k * 4, 0, 0, 2, 'Idle');
  // 3: CC discharge at 10000 mA down to 2800
  q = 0;
  for (let k = 0; k < 540 * scale; k++) {
    q += (10000 * 10) / 3600;
    push(3490 - (k / (540 * scale)) * 690, -10000, q, 3, 'Con-C Discharge');
  }
  // KAN-267: the step can end on a row already at the about -40 mA tail (the old Fast_R read such cells as about 0)
  if (opts.tail) push(2845, -40, q, 3, 'Con-C Discharge');
  push(2830, -1819, 0, 4, 'Idle');
  for (let k = 0; k < 29; k++) push(2850 + k * 3, k % 2 ? 1 : -1, 0, 4, 'Idle');
  q = 0;
  for (let k = 0; k < 360; k++) {
    q += (7500 * 10) / 3600;
    push(2940 + k, 7500, q, 5, 'Con-C&V Charge');
  }
  return rows;
}

const csvOf = (rows: string[][]) => new TextEncoder().encode(rows.map((r) => r.join(',')).join('\r\n') + '\r\n');
function workbookOf(rows: unknown[][], bookType: XLSX.BookType): Uint8Array {
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), 'sheet0');
  return new Uint8Array(XLSX.write(wb, { type: 'array', bookType }) as ArrayBuffer);
}
const named = (batchIdx: number, batch: ReturnType<typeof convertBatch>) =>
  Object.fromEntries(flattenedNames(batch.columns).map((n, i) => [n, batch.reports[batchIdx].values[i]]));

describe('roundText (round half to even, spec 5.8)', () => {
  it.each([
    [2.5, 0, '2'],
    [3.5, 0, '4'],
    [-2.5, 0, '-2'],
    [0.125, 2, '0.12'],
    [98.6, 2, '98.6'],
    [5, 1, '5'],
    [Number.NaN, 0, ''],
    [Infinity, 1, ''],
  ])('round(%s, %s) = %s', (x, dp, expected) => expect(roundText(x, dp)).toBe(expected));
});

describe('layout (spec 5.1)', () => {
  it('has the 59 machine columns in order, then the 3 LFP extras', () => {
    const cols = machineColumns();
    expect(cols).toHaveLength(62);
    const flat = flattenedNames(cols);
    expect(flat.slice(0, 4)).toEqual(['Number', 'cell No.', '1Open Voltage(mV)', '1Ave_Voltage(mV)']);
    expect(flat).toContain('3SD (%)');
    expect(flat).toContain('3#3000mV(%)');
    expect(flat[58]).toBe('ERROR');
    expect(flat.slice(59)).toEqual(['4Fast_R(mOhm)', 'CC_Ratio_Corr(%)', '5SOC_set(%)']);
    expect(cols[27].name).toBe('SD (%)  ');
  });
  it.each([
    ['C:\\exports\\CELL-0042.xls', 'CELL-0042'],
    ['batch/CELL 7.report.xlsx', 'CELL 7.report'],
    [' 01-2-1.xls', ' 01-2-1'],
    ['01-2-1 .xls', '01-2-1'],
  ])('cell ID from %s', (path, id) => expect(cellIdFromFileName(path)).toBe(id));

  it('sorts rows by channel and numbers cell No. in that order (leading spaces kept in Number)', () => {
    const t = makeReport();
    const b = convertBatch(['  01-2-10.csv', ' 01-2-1.csv', ' 02-1-1.csv', ' 01-2-2.csv'].map((fileName) => ({ fileName, table: t })));
    expect(b.reports.map((r) => [r.values[0], r.values[1]])).toEqual([
      [' 01-2-1', '1'],
      [' 01-2-2', '2'],
      ['  01-2-10', '3'],
      [' 02-1-1', '4'],
    ]);
  });
  it('treats " 01-2-1" and "01-2-1" as the same cell (duplicate)', () => {
    const t = makeReport();
    const b = convertBatch([' 01-2-1.xls', '01-2-1.csv'].map((fileName) => ({ fileName, table: t })));
    expect(b.reports.map((r) => r.error)).toEqual([
      'Duplicate cell ID: another report has the same file name',
      'Duplicate cell ID: another report has the same file name',
    ]);
  });
});

describe('conversion of a generated report', () => {
  const ok = convertBatch([{ fileName: 'CELL-0001.csv', table: makeReport() }]);

  it('converts and fills every column', () => {
    expect(ok.converted).toBe(1);
    const row = named(0, ok);
    expect(row.ERROR).toBe('---');
    expect(row['cell No.']).toBe('1');
    expect(row['3DC_Ratio(%)']).toBe('***');
    expect(row['5CC_Ratio(%)']).toBe('100');
    expect(Number(row['3Capacity(mAh)'])).toBeCloseTo(15000, -1);
    expect(row['4Fast_R(mOhm)']).not.toBe('');
  });
  it('KAN-267: 4Fast_R is read the fixed-timing way (last full-current row, rest row 10 s or more later)', () => {
    // last full-current step-3 row 2801.28 mV (written 2801), rest row 2850 mV, 10 A: (2850 - 2801) / 10
    expect(named(0, ok)['4Fast_R(mOhm)']).toBe('4.9');
    const tail = convertBatch([{ fileName: 'CELL-0001.csv', table: makeReport({ tail: true }) }]);
    // a -40 mA tail row at the end of step 3 is not the discharge end any more (the old rule gave 0.5)
    expect(named(0, tail)['4Fast_R(mOhm)']).toBe('4.9');
  });
  it('finds columns by header name when they are reordered', () => {
    const t = makeReport();
    const order = [7, 4, 2, 0, 1, 3, 5, 6];
    const reordered = convertBatch([{ fileName: 'CELL-0001.csv', table: t.map((r) => order.map((i) => r[i])) }]);
    expect(reordered.reports[0].values).toEqual(ok.reports[0].values);
  });
  it('TC-GRD-021: the same report read from .xlsx, .xls and .csv gives identical rows', () => {
    const t = makeReport();
    const inputs = readReportInputs([
      { name: 'A.xlsx', data: workbookOf(t, 'xlsx') },
      { name: 'B.xls', data: workbookOf(t, 'biff8') },
      { name: 'C.csv', data: csvOf(t) },
    ]);
    const b = convertBatch(inputs);
    expect(b.converted).toBe(3);
    const strip = (v: string[]) => v.slice(2);
    expect(strip(b.reports[1].values)).toEqual(strip(b.reports[0].values));
    expect(strip(b.reports[2].values)).toEqual(strip(b.reports[0].values));
  });
});

describe('validation (spec 3)', () => {
  const errorOf = (table: TableCell[][]) => convertBatch([{ fileName: 'X.csv', table }]).reports[0];

  it('TC-GRD-022: missing step 3', () => {
    const r = errorOf(makeReport({ skipStep: 3 }));
    expect(r.error).toBe('Missing step 3');
    // every other data column is empty
    expect(r.values.slice(2, 58).every((v) => v === '')).toBe(true);
    expect(r.values[58]).toBe('Missing step 3');
  });
  it('TC-GRD-023: step 1 capped at 3600 mV', () => {
    expect(errorOf(makeReport({ maxV1: 3600 })).error).toBe('Step 1 never reached 3650 mV');
  });
  it('TC-GRD-024: header only / empty table', () => {
    expect(errorOf([HEADER]).error).toBe('File has no readable data rows');
    expect(errorOf([]).error).toBe('File has no readable data rows');
  });
  it('no discharge data in step 3', () => {
    expect(errorOf(makeReport({ capScale: 0.01 })).error).toBe('No discharge data in step 3');
  });
  it('TC-GRD-025: duplicates (case-insensitive) and an unreadable file', () => {
    const t = makeReport();
    const b = convertBatch(
      readReportInputs([
        { name: 'CELL-A.csv', data: csvOf(t) },
        { name: 'cell-a.xls', data: workbookOf(t, 'biff8') },
        { name: 'BROKEN.xlsx', data: new Uint8Array([1, 2, 3, 4, 5]) },
        { name: 'CELL-B.csv', data: csvOf(t) },
      ]),
    );
    // rows in channel order: BROKEN, CELL-A, cell-a, CELL-B
    expect(b.reports.map((r) => [r.fileName, r.error])).toEqual([
      ['BROKEN.xlsx', 'File cannot be read: not a valid .xlsx file'],
      ['CELL-A.csv', 'Duplicate cell ID: another report has the same file name'],
      ['cell-a.xls', 'Duplicate cell ID: another report has the same file name'],
      ['CELL-B.csv', null],
    ]);
    expect([b.converted, b.failed]).toEqual([1, 3]);
  });
});

describe('machine layout, download and grouping', () => {
  const t = makeReport();
  const batch = convertBatch([
    { fileName: 'CELL-0001.csv', table: t },
    { fileName: 'CELL-0002.csv', table: makeReport({ skipStep: 5 }) },
  ]);

  it('writes the 4 header rows like the machine (spec 6)', () => {
    const rows = machineSheetRows(batch);
    expect(rows[0][0]).toBe('Charge & Discharge Data');
    expect(rows[1][0]).toBe('WorkName: LFP per-cell reports  CabinetTag: -  test time: 2026-11-11 10:45:50 ');
    expect(rows[2].slice(0, 3)).toEqual(['', 'data issues', ' 1(1)C_CV 7500mA']);
    expect(new Set(rows[2])).toEqual(
      new Set(['', 'data issues', ' 1(1)C_CV 7500mA', ' 2(1)REST ', ' 3(1)D_CC 10000mA  ', ' 4(1)REST ', ' 5(1)C_CV 7500mA']),
    );
    expect(rows[3]).toEqual(machineColumns().map((c) => c.name));
    expect(rows).toHaveLength(6);
  });
  it('TC-GRD-029: the .xlsx download read back equals the converted rows', () => {
    const pre = batchPreprocess(batch);
    expect(preprocessExcel(batchToXlsx(batch), pre).csvText).toBe(preprocessSheetRows(machineSheetRows(batch), pre).csvText);
    const back = XLSX.utils.sheet_to_json<string[]>(XLSX.read(batchToXlsx(batch), { type: 'array' }).Sheets.Sheet1, {
      header: 1,
      raw: false,
      defval: '',
    });
    expect(back.slice(4)).toEqual(batch.reports.map((r) => r.values));
  });
  it('uses the rules header (59 names → the 3 extras are added) and groups failed cells as unmatched (TC-GRD-026/030)', () => {
    const header59 = flattenedNames(machineColumns()).slice(0, 59);
    const rules = parseRules(`preprocess:
  skip_rows: 3
  header: ${JSON.stringify(header59)}
steps:
  - name: C2R1
    filter:
      all:
        - { col: "3Capacity(mAh)", between: [14000, 16000] }
        - { col: "4Fast_R(mOhm)", between: [0, 100] }
  - name: NA
`).rules!;
    const pre = batchPreprocess(batch, rules.preprocess);
    expect(pre.header).toHaveLength(62);
    const { frame } = preprocessSheetRows(machineSheetRows(batch), pre);
    const groups = summarizeGroups(applySteps(frame, rules, { groupCol: 'Category' }));
    expect(groups.map((g) => [g.label, g.rows])).toEqual([
      ['C2R1', [0]],
      ['NA', [1]],
    ]);
  });
});

const SAMPLE = process.env.LFP_SAMPLE_REPORT ?? '';
const MACHINE = process.env.CELL_GROUPING_RAW_INPUT ?? '';

/** Why a real-file suite is skipped, or '' when its file is present. */
function realFileSkip(envVar: string, path: string): string {
  if (!path) return `skipped: set ${envVar} to the real file to run`;
  if (!existsSync(path)) return `skipped: ${envVar} file not found: ${path}`;
  return '';
}
const SAMPLE_SKIP = realFileSkip('LFP_SAMPLE_REPORT', SAMPLE);
const MACHINE_SKIP = realFileSkip('CELL_GROUPING_RAW_INPUT', MACHINE);
if (SAMPLE_SKIP) console.warn(`TC-GRD-020/021 ${SAMPLE_SKIP}`);
if (MACHINE_SKIP) console.warn(`TC-GRD-028 ${MACHINE_SKIP}`);

describe.skipIf(SAMPLE_SKIP !== '')(`TC-GRD-020/021: the real sample report (spec 9.1)${SAMPLE_SKIP && ` [${SAMPLE_SKIP}]`}`, () => {
  const expected: Record<string, string> = {
    Number: '01-2-1',
    'cell No.': '1',
    ERROR: '---',
    '1Open Voltage(mV)': '3292',
    '1Ave_Voltage(mV)': '3420',
    '1End Voltage(mV)': '3651',
    '1Time(minute)': '97.3',
    '1Capacity(mAh)': '11555',
    '1Energy(mWh)': '39321',
    '1End Current(mA)': '478',
    '1CC_Time(min)': '90.8',
    '1CC_Capacity(mAh)': '11349',
    '1CC_Ratio(%)': '98.22',
    '2Open Voltage(mV)': '3651',
    '2Ave_Voltage(mV)': '3542',
    '2End Voltage(mV)': '3496',
    '2Time(minute)': '5',
    '3Open Voltage(mV)': '3496',
    '3Ave_Voltage(mV)': '3233',
    '3End Voltage(mV)': '2802',
    '3Time(minute)': '90.2',
    '3Capacity(mAh)': '15043',
    '3Energy(mWh)': '48539',
    '3End Current(mA)': '10000',
    '3Capacity Spoilage(mAh)': '-3488',
    '3Discharge Efficiency(%)': '130.19',
    '3Loss Rate(%)': '-30.19',
    '3DC_Ratio(%)': '***',
    '3SD (%)': '***',
    '3Mid_V(mV)': '3254',
    '3#3600mV(min)': '0',
    '3#3600mV(mAh)': '0',
    '3#3600mV(%)': '0',
    '3#3500mV(min)': '0',
    '3#3500mV(mAh)': '0',
    '3#3500mV(%)': '0',
    '3#3400mV(min)': '0.2',
    '3#3400mV(mAh)': '10',
    '3#3400mV(%)': '0.07',
    '3#3300mV(min)': '0.6',
    '3#3300mV(mAh)': '82',
    '3#3300mV(%)': '0.55',
    '3#3000mV(min)': '88.3',
    '3#3000mV(mAh)': '14721',
    '3#3000mV(%)': '97.86',
    '4Open Voltage(mV)': '2828',
    '4Ave_Voltage(mV)': '2920',
    '4End Voltage(mV)': '2936',
    '4Time(minute)': '5',
    '5Open Voltage(mV)': '2936',
    '5Ave_Voltage(mV)': '3320',
    '5End Voltage(mV)': '3371',
    '5Time(minute)': '60.1',
    '5Capacity(mAh)': '7497',
    '5Energy(mWh)': '24866',
    '5End Current(mA)': '7500',
    '5CC_Time(min)': '60.1',
    '5CC_Capacity(mAh)': '7497',
    '5CC_Ratio(%)': '100',
    '4Fast_R(mOhm)': '4.5',
    'CC_Ratio_Corr(%)': '98.63',
    '5SOC_set(%)': '49.8',
  };

  it('every value in section 9.1', () => {
    const batch = convertBatch(readReportInputs([{ name: SAMPLE, data: readFileSync(SAMPLE) }]));
    expect(named(0, batch)).toEqual(expected);
    expect(machineSheetRows(batch)[1][0]).toBe('WorkName: LFP per-cell reports  CabinetTag: -  test time: 2026-11-11 10:45:50 ');
  });
  it('the same report saved as .csv converts identically', () => {
    const table = readReportTable(readFileSync(SAMPLE), SAMPLE);
    expect(isPerCellReport(table)).toBe(true);
    const csv = new TextEncoder().encode(table.map((r) => r.map((c) => String(c ?? '')).join(',')).join('\n'));
    const b = convertBatch(readReportInputs([{ name: '01-2-1.csv', data: csv }]));
    expect(named(0, b)).toEqual(expected);
    expect(parseReport(table).samples).toHaveLength(6397);
  });
});

describe.skipIf(MACHINE_SKIP !== '')(`TC-GRD-028: converted columns follow the real machine report${MACHINE_SKIP && ` [${MACHINE_SKIP}]`}`, () => {
  it('the 59 machine column names equal row 4 of REDCELL23112026.xlsx, in order', () => {
    const rows = XLSX.utils.sheet_to_json<string[]>(XLSX.read(readFileSync(MACHINE), { type: 'buffer' }).Sheets.Sheet1, {
      header: 1,
      raw: false,
      defval: '',
    });
    expect(
      machineColumns()
        .slice(0, 59)
        .map((c) => c.name),
    ).toEqual(rows[3].slice(0, 59));
    // and the step of each column matches the machine's row-3 step labels
    const steps = rows[2].slice(0, 59).map((l) => (/^\s*(\d+)\s*\(/.exec(l)?.[1] ? Number(/^\s*(\d+)\s*\(/.exec(l)![1]) : null));
    expect(
      machineColumns()
        .slice(2, 58)
        .map((c) => c.step),
    ).toEqual(steps.slice(2, 58));
  });
});

describe('download name', () => {
  it('is LFP_<n>_reports_<first>_to_<last>, without the leading spaces', async () => {
    const { batchFileStem } = await import('../../src/lib/cellGrouping/lfpConvert.ts');
    const t = makeReport();
    const b = convertBatch([' 01-2-2.csv', ' 01-2-1.csv'].map((fileName) => ({ fileName, table: t })));
    expect(batchFileStem(b)).toBe('LFP_2_reports_01-2-1_to_01-2-2');
  });
});

/**
 * A power cut splits one cell's test over several files: the later part is named like the first
 * plus "(n)" or "_n", resumes in the step where it stopped, and counts that step's capacity from 0.
 */
describe('tests split by a power cut', () => {
  const full = makeReport();
  const TIME = HEADER.indexOf('Time');
  const STEP = HEADER.indexOf('Current Step');
  const CAP = HEADER.indexOf('Capacity(mAh)');
  const shift = (text: string, seconds: number) => {
    const d = new Date(Date.parse(text.replace(' ', 'T') + 'Z') + seconds * 1000);
    return d.toISOString().slice(0, 19).replace('T', ' ');
  };
  /** Data rows [from, to) of the full report as a file of its own, like the tester writes after a restart. */
  function part(from: number, to: number, gapSeconds = 0): string[][] {
    const rows = full.slice(1).slice(from, to).map((r) => [...r]);
    if (from > 0) {
      const stopStep = full[from][STEP]; // last row before the cut (full[0] is the header)
      const qAtCut = Number(full[from][CAP]);
      for (const r of rows) {
        if (r[STEP] !== stopStep) break;
        r[CAP] = String(Number(r[CAP]) - qAtCut); // the resumed step counts from 0 again
      }
    }
    for (const r of rows) r[TIME] = shift(r[TIME], gapSeconds);
    return [HEADER, ...rows];
  }
  const dataRows = full.length - 1;
  const firstOfStep = (n: number) => full.slice(1).findIndex((r) => r[STEP] === String(n));
  const cutInDischarge = firstOfStep(3) + 200;
  const unsplit = convertBatch([{ fileName: '01-2-1.csv', table: full }]);

  it('merges "(1)" and "_2" parts into one cell, in recorded order, and converts it', () => {
    const cut2 = firstOfStep(5) + 50;
    const b = convertBatch([
      { fileName: '01-2-1_2.csv', table: part(cut2, dataRows, 7200) },
      { fileName: '01-2-1.csv', table: part(0, cutInDischarge) },
      { fileName: '01-2-1 (1).csv', table: part(cutInDischarge, cut2, 3600) },
    ]);
    expect(b.reports).toHaveLength(1);
    const r = b.reports[0];
    expect(r.error).toBeNull();
    expect(r.cellId).toBe('01-2-1');
    expect(r.parts).toEqual(['01-2-1.csv', '01-2-1 (1).csv', '01-2-1_2.csv']);
    expect(r.fileName).toBe('01-2-1.csv + 01-2-1 (1).csv + 01-2-1_2.csv');
  });

  it('adds the capacity reached before the cut to the resumed step', () => {
    const b = convertBatch([
      { fileName: '01-2-1.csv', table: part(0, cutInDischarge) },
      { fileName: '01-2-1(1).csv', table: part(cutInDischarge, dataRows, 3600) },
    ]);
    const merged = named(0, b);
    const whole = named(0, unsplit);
    expect(merged.ERROR).toBe('---');
    for (const col of ['1Capacity(mAh)', '3Capacity(mAh)', '5Capacity(mAh)', '5SOC_set(%)', 'CC_Ratio_Corr(%)']) {
      expect(merged[col], col).toBe(whole[col]);
    }
  });

  it('leaves the power-off time out of the step time', () => {
    const b = convertBatch([
      { fileName: '01-2-1.csv', table: part(0, cutInDischarge) },
      { fileName: '01-2-1(1).csv', table: part(cutInDischarge, dataRows, 3 * 3600) },
    ]);
    // one 10 s sample interval is lost at the cut (values are written to 0.1 min); the 3 h outage is not added
    const merged = Number(named(0, b)['3Time(minute)']);
    const whole = Number(named(0, unsplit)['3Time(minute)']);
    expect(Math.abs(merged - (whole - 10 / 60))).toBeLessThanOrEqual(0.1);
  });

  it('a cut between steps needs no capacity change', () => {
    const b = convertBatch([
      { fileName: '01-2-1.csv', table: part(0, firstOfStep(3)) },
      { fileName: '01-2-1(1).csv', table: [HEADER, ...full.slice(1 + firstOfStep(3)).map((r) => [...r.slice(0, TIME), shift(r[TIME], 600)])] },
    ]);
    expect(named(0, b)['3Capacity(mAh)']).toBe(named(0, unsplit)['3Capacity(mAh)']);
  });

  it('a single part still fails as an incomplete test', () => {
    const b = convertBatch([{ fileName: '01-2-1.csv', table: part(0, cutInDischarge) }]);
    expect(b.reports[0].error).toBe('Missing step 4, 5');
  });

  it('rejects a part that goes back to an earlier step', () => {
    const b = convertBatch([
      { fileName: '01-2-1.csv', table: part(0, cutInDischarge) },
      { fileName: '01-2-1(1).csv', table: part(0, dataRows, 3600) },
    ]);
    expect(b.reports[0].error).toBe('Part 01-2-1(1).csv starts at step 1, but an earlier part already reached step 3');
  });

  describe('a part restarted with a shorter program (step numbers start again)', () => {
    // cut inside the step 5 charge; the rest of that charge is run as a charge-only program, so the tester writes it as step 1
    const cut5 = firstOfStep(5) + 120;
    const restarted = () => part(cut5, dataRows, 3000).map((r, k) => (k === 0 ? r : [...r.slice(0, STEP), '1', ...r.slice(STEP + 1)]));

    it('merges it as the rest of the interrupted step and adds the capacity up', () => {
      const b = convertBatch([
        { fileName: '0-8-1_1.csv', table: part(0, cut5) },
        { fileName: '0-8-1_2.csv', table: restarted() },
      ]);
      const r = b.reports[0];
      expect(r.error).toBeNull();
      expect(r.parts).toEqual(['0-8-1_1.csv', '0-8-1_2.csv']);
      const merged = named(0, b);
      const whole = named(0, unsplit);
      for (const col of ['1Capacity(mAh)', '3Capacity(mAh)', '5Capacity(mAh)', '5SOC_set(%)']) expect(merged[col], col).toBe(whole[col]);
    });

    it('writes the renumbered step in the merged raw file, which converts on its own', () => {
      const b = convertBatch([
        { fileName: '0-8-1_1.csv', table: part(0, cut5) },
        { fileName: '0-8-1_2.csv', table: restarted() },
      ]);
      const table = b.reports[0].mergedTable!;
      expect(table.at(-1)![STEP]).toBe('5');
      expect(table.at(-1)!.at(-1)).toBe('0-8-1_2.csv');
      expect(convertBatch([{ fileName: '0-8-1.xlsx', table }]).reports[0].values).toEqual(b.reports[0].values);
    });

    it('also after a cut in the step 3 discharge: the rest of the test restarted as steps 1, 2, 3', () => {
      const renumbered = part(cutInDischarge, dataRows, 3000).map((r, k) => (k === 0 ? r : [...r.slice(0, STEP), String(Number(r[STEP]) - 2), ...r.slice(STEP + 1)]));
      expect(renumbered[1][STEP]).toBe('1');
      const b = convertBatch([
        { fileName: '0-8-1_1.csv', table: part(0, cutInDischarge) },
        { fileName: '0-8-1_2.csv', table: renumbered },
      ]);
      expect(b.reports[0].error).toBeNull();
      const merged = named(0, b);
      const whole = named(0, unsplit);
      for (const col of ['1Capacity(mAh)', '3Capacity(mAh)', '5Capacity(mAh)', '5SOC_set(%)', 'CC_Ratio_Corr(%)']) expect(merged[col], col).toBe(whole[col]);
    });

    it('still rejects a restarted part whose steps do not match the remaining ones', () => {
      // cut in step 5, then steps 1..2 (charge, rest): step 6 does not exist
      const tooLong = [HEADER, ...restarted().slice(1), ...full.slice(1 + firstOfStep(2), 1 + firstOfStep(3)).map((r) => [...r.slice(0, TIME), shift(r[TIME], 99999)])];
      const b = convertBatch([
        { fileName: '0-8-1_1.csv', table: part(0, cut5) },
        { fileName: '0-8-1_2.csv', table: tooLong },
      ]);
      expect(b.reports[0].error).toBe('Part 0-8-1_2.csv starts at step 1, but an earlier part already reached step 5');
    });

    // set LFP_RESTART_PARTS_DIR to the folder holding the recorded 0-8-1_1.xlsx and 0-8-1_2.xlsx to run
    const dir = process.env.LFP_RESTART_PARTS_DIR;
    const real = ['0-8-1_1.xlsx', '0-8-1_2.xlsx'].map((f) => `${dir}/${f}`);
    it.skipIf(!dir || !real.every((f) => existsSync(f)))('converts the recorded 0-8-1 files (cut in step 5, finished as step 1)', () => {
      const b = convertBatch(readReportInputs(real.map((f) => ({ name: f.split('/').pop()!, data: new Uint8Array(readFileSync(f)) }))));
      expect(b.reports).toHaveLength(1);
      expect(b.reports[0].error).toBeNull();
      expect(named(0, b)['5Capacity(mAh)']).toBe(String(13967 + 1263));
    });

    // the recorded 0-8-2 files: _1 is the whole test, _2 the charge-only top-up of an already-full cell (4 rows)
    const real2 = ['0-8-2_1.xlsx', '0-8-2_2.xlsx'].map((f) => `${dir}/${f}`);
    it.skipIf(!dir || !real2.every((f) => existsSync(f)))('converts the recorded 0-8-2 files (whole test, then a 15 mAh top-up as step 1)', () => {
      const b = convertBatch(readReportInputs(real2.map((f) => ({ name: f.split('/').pop()!, data: new Uint8Array(readFileSync(f)) }))));
      expect(b.reports[0].error).toBeNull();
      expect(named(0, b)['5Capacity(mAh)']).toBe(String(15171 + 15));
    });

    it('a top-up of a few rows, most at 0 mA, after a finished step 5 is still a charge', () => {
      const t = full.at(-1)![TIME];
      const row = (i: number, q: number, s: number) => ['3600', String(i), String(q), '0:0:0', '1', '0', 'CC&CV Charge', shift(t, 7200 + s)];
      const topUp = [HEADER, row(0, 0, 0), row(5531, 7, 11), row(0, 15, 19), row(0, 15, 20)];
      const b = convertBatch([
        { fileName: '0-8-2_1.csv', table: full },
        { fileName: '0-8-2_2.csv', table: topUp },
      ]);
      expect(b.reports[0].error).toBeNull();
      expect(named(0, b)['5Capacity(mAh)']).toBe(String(Number(named(0, unsplit)['5Capacity(mAh)']) + 15));
    });
  });

  it('names the part that cannot be read', () => {
    const b = convertBatch([
      { fileName: '01-2-1.csv', table: part(0, cutInDischarge) },
      { fileName: '01-2-1(1).csv', readError: 'corrupt file' },
    ]);
    expect(b.reports[0].error).toBe('File cannot be read: 01-2-1(1).csv: corrupt file');
  });

  it('does not merge suffixed names without the plain file (e.g. CELL_1 and CELL_2 are two cells)', () => {
    const b = convertBatch([
      { fileName: 'CELL_1.csv', table: full },
      { fileName: 'CELL_2.csv', table: full },
    ]);
    expect(b.reports.map((r) => [r.cellId, r.error])).toEqual([
      ['CELL_1', null],
      ['CELL_2', null],
    ]);
  });

  it('still reports exactly repeated names as duplicates, one row each', () => {
    const b = convertBatch([
      { fileName: 'a/01-2-1.csv', table: full },
      { fileName: 'b/01-2-1.csv', table: full },
    ]);
    expect(b.reports.map((r) => r.error)).toEqual([
      'Duplicate cell ID: another report has the same file name',
      'Duplicate cell ID: another report has the same file name',
    ]);
  });

  it('numbers cells after merging (cell No. counts cells, not files)', () => {
    const b = convertBatch([
      { fileName: '01-2-2.csv', table: full },
      { fileName: '01-2-1.csv', table: part(0, cutInDischarge) },
      { fileName: '01-2-1(1).csv', table: part(cutInDischarge, dataRows, 600) },
    ]);
    expect(b.reports.map((r) => [r.cellNo, r.cellId, r.error])).toEqual([
      [1, '01-2-1', null],
      [2, '01-2-2', null],
    ]);
  });
  it('merges any number of parts (cuts in steps 1, 3 and 5)', () => {
    const cuts = [firstOfStep(1) + 300, cutInDischarge, firstOfStep(5) + 100];
    const bounds = [0, ...cuts, dataRows];
    const b = convertBatch(
      bounds.slice(0, -1).map((from, k) => ({
        fileName: k === 0 ? '01-2-1.xls' : `01-2-1(${k}).xls`,
        table: part(from, bounds[k + 1], k * 1800),
      })),
    );
    const r = b.reports[0];
    expect(r.error).toBeNull();
    expect(r.parts).toHaveLength(4);
    const merged = named(0, b);
    const whole = named(0, unsplit);
    for (const col of ['1Capacity(mAh)', '3Capacity(mAh)', '5Capacity(mAh)', 'CC_Ratio_Corr(%)', '5SOC_set(%)']) expect(merged[col], col).toBe(whole[col]);
  });

  it('reports a merged test that still misses a step, and writes no merged file for it', () => {
    const b = convertBatch([
      { fileName: '01-2-1.csv', table: part(0, cutInDischarge) },
      { fileName: '01-2-1(1).csv', table: part(cutInDischarge, firstOfStep(5), 600) },
    ]);
    expect(b.reports[0].error).toBe('Merged parts are still incomplete: Missing step 5');
    expect(b.reports[0].mergedTable).toBeUndefined();
    expect(mergedFiles(b)).toEqual([]);
  });

  it('works with .xls parts whose Time cells are Excel dates', () => {
    const withDates = (rows: string[][]) =>
      rows.map((r, k) => (k === 0 ? r : r.map((v, c) => (c === TIME ? new Date(v.replace(' ', 'T')) : v))));
    const xls = (rows: string[][]) => workbookOf(withDates(rows), 'biff8');
    const inputs = readReportInputs([
      { name: '01-2-1.xls', data: xls(part(0, cutInDischarge)) },
      { name: '01-2-1(1).xls', data: xls(part(cutInDischarge, dataRows, 3600)) },
    ]);
    expect(inputs[0].table![1][TIME]).toBeInstanceOf(Date);
    const b = convertBatch(inputs);
    expect(b.reports[0].error).toBeNull();
    expect(named(0, b)['3Capacity(mAh)']).toBe(named(0, unsplit)['3Capacity(mAh)']);
    const [{ name, data }] = mergedFiles(b);
    expect(convertBatch(readReportInputs([{ name, data }])).reports[0].values).toEqual(b.reports[0].values);
  });

  describe('channel names (1-2-1_x): every part carries the suffix, several cells per upload', () => {
    const cut2 = firstOfStep(5) + 50;
    const split = (channel: string, gap: number) => [
      { fileName: `${channel}_1.xls`, table: part(0, cutInDischarge) },
      { fileName: `${channel}_2.xls`, table: part(cutInDischarge, cut2, gap) },
      { fileName: `${channel}_3.xls`, table: part(cut2, dataRows, 2 * gap) },
    ];
    // shuffled upload: two split cells, one whole cell, one cell named _1 that was never split
    const [a1, a2, a3] = split('1-2-1', 3600);
    const [b1, b2, b3] = split('1-2-2', 600);
    const b = convertBatch([b3, a2, { fileName: '1-2-3.xls', table: full }, a1, b1, { fileName: '1-2-4_1.xls', table: full }, a3, b2]);

    it('merges the parts of each channel into its own cell, cells in channel order', () => {
      expect(b.reports.map((r) => [r.cellNo, r.cellId, r.error, r.parts ?? null])).toEqual([
        [1, '1-2-1', null, ['1-2-1_1.xls', '1-2-1_2.xls', '1-2-1_3.xls']],
        [2, '1-2-2', null, ['1-2-2_1.xls', '1-2-2_2.xls', '1-2-2_3.xls']],
        [3, '1-2-3', null, null],
        [4, '1-2-4', null, null],
      ]);
      expect(b.converted).toBe(4);
    });
    it('each merged cell has the values of its uninterrupted test', () => {
      for (const idx of [0, 1]) {
        for (const col of ['1Capacity(mAh)', '3Capacity(mAh)', '5Capacity(mAh)', 'CC_Ratio_Corr(%)']) {
          expect(named(idx, b)[col], `${b.reports[idx].cellId} ${col}`).toBe(named(0, unsplit)[col]);
        }
      }
    });
    it('writes one merged raw file per split channel, named by channel', () => {
      expect(mergedFiles(b).map((m) => [m.name, m.parts])).toEqual([
        ['1-2-1.xlsx', ['1-2-1_1.xls', '1-2-1_2.xls', '1-2-1_3.xls']],
        ['1-2-2.xlsx', ['1-2-2_1.xls', '1-2-2_2.xls', '1-2-2_3.xls']],
      ]);
    });
    it('keeps channels apart: parts of 1-2-1 never join 1-2-10 or 1-2-11', () => {
      const c = convertBatch([
        { fileName: '1-2-10_1.xls', table: part(0, cutInDischarge) },
        { fileName: '1-2-1_1.xls', table: part(0, cutInDischarge) },
        { fileName: '1-2-10_2.xls', table: part(cutInDischarge, dataRows, 60) },
        { fileName: '1-2-1_2.xls', table: part(cutInDischarge, dataRows, 60) },
        { fileName: '1-2-11.xls', table: full },
      ]);
      expect(c.reports.map((r) => [r.cellId, r.error, r.parts?.length ?? 1])).toEqual([
        ['1-2-1', null, 2],
        ['1-2-10', null, 2],
        ['1-2-11', null, 1],
      ]);
    });
    it('a missing part of one channel only fails that cell', () => {
      const c = convertBatch([a1, a3, b1, b2, b3]);
      expect(c.reports.map((r) => [r.cellId, r.error])).toEqual([
        ['1-2-1', 'Merged parts are still incomplete: Missing step 4'],
        ['1-2-2', null],
      ]);
    });
  });

  describe('the merged raw file', () => {
    const b = convertBatch([
      { fileName: '01-2-1.csv', table: part(0, cutInDischarge) },
      { fileName: '01-2-1(1).csv', table: part(cutInDischarge, firstOfStep(5) + 40, 3600) },
      { fileName: '01-2-1_2.csv', table: part(firstOfStep(5) + 40, dataRows, 9000) },
    ]);
    const table = b.reports[0].mergedTable!;

    it('has every sample of every part, all 5 steps, and where each row came from', () => {
      expect(table[0]).toEqual([...HEADER, 'Original Time', 'Source File']);
      expect(table).toHaveLength(full.length);
      expect(new Set(table.slice(1).map((r) => String(r[STEP])))).toEqual(new Set(['1', '2', '3', '4', '5']));
      expect(table[1].at(-1)).toBe('01-2-1.csv');
      expect(table.at(-1)!.at(-1)).toBe('01-2-1_2.csv');
      // a resumed row keeps its recorded time; Time is continuous and capacity added up
      const firstResumed = table[1 + cutInDischarge];
      expect(firstResumed.at(-1)).toBe('01-2-1(1).csv');
      expect(firstResumed.at(-2)).toBe(shift(full[1 + cutInDischarge][TIME], 3600));
      expect(Number(firstResumed[CAP])).toBe(Number(full[1 + cutInDischarge][CAP]));
    });

    it('converts on its own to the same row as the merged parts (as a table and as .xlsx)', () => {
      const alone = convertBatch([{ fileName: '01-2-1.xlsx', table }]);
      expect(alone.reports[0].error).toBeNull();
      expect(alone.reports[0].values).toEqual(b.reports[0].values);
      const [{ name, data }] = mergedFiles(b);
      expect(name).toBe('01-2-1.xlsx');
      const reread = convertBatch(readReportInputs([{ name, data }]));
      expect(reread.reports[0].values).toEqual(b.reports[0].values);
      expect(mergedFileXlsx(table)[0]).toBe(0x50); // a real .xlsx (zip)
    });

    it('is backed up with every uploaded part in the run ZIP', () => {
      const uploaded = ['01-2-1.csv', '01-2-1(1).csv', '01-2-1_2.csv'].map((name) => ({ name, data: new TextEncoder().encode(name) }));
      const zip = unzipSync(rawFilesZip(uploaded, mergedFiles(b)));
      expect(Object.keys(zip).sort()).toEqual(['01-2-1(1).csv', '01-2-1.csv', '01-2-1_2.csv', 'merged/01-2-1.xlsx', 'merged/README.txt']);
      expect(new TextDecoder().decode(zip['merged/README.txt'])).toContain('01-2-1.xlsx: 01-2-1.csv -> 01-2-1(1).csv -> 01-2-1_2.csv');
    });
  });
});
