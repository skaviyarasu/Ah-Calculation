/** Check before resume (KAN-269). */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { convertBatch } from '../../src/lib/cellGrouping/lfpConvert.ts';
import type { TableCell } from '../../src/lib/cellGrouping/lfpConvert.ts';
import { parseRules } from '../../src/lib/cellGrouping/loadRules.ts';
import { checkBeforeResume, DEFAULT_RESUME_LIMITS, resumeLimitsProblem, unreliableFastR, withResumeLimits } from '../../src/lib/cellGrouping/resumeCheck.ts';

type Row = [v: number, i: number, q: number, step: number, t: number];
const HEADER = ['Voltage(mV)', 'Current(mA)', 'Capacity(mAh)', 'Current Step', 'Time'];
const time = (t: number) => new Date(Date.UTC(2026, 11, 28, 5) + t * 1000).toISOString().slice(0, 19).replace('T', ' ');
const table = (rows: Row[]): TableCell[][] => [HEADER, ...rows.map(([v, i, q, s, t]) => [v, i, q, s, time(t)])];

/** A whole test with a row every 12 s: charge, rest, discharge to 15,000 mAh, rest, final charge. */
function fullTest(maxV1 = 3655): Row[] {
  const rows: Row[] = [];
  let t = 0;
  const push = (v: number, i: number, q: number, step: number) => { rows.push([Math.round(v), i, Math.round(q), step, t]); t += 12; };
  for (let k = 0; k <= 440; k++) push(Math.min(3300 + k * 0.81, maxV1), 7500, k * 25, 1);
  push(Math.min(3640, maxV1), 0, 11000, 1);
  for (let k = 0; k < 25; k++) push(3600 - k * 6, 0, 0, 2);
  for (let k = 1; k <= 450; k++) push(k < 435 ? 3400 - k * 0.8 : 3052 - (k - 434) * 15.6, -10000, (k * 100) / 3, 3);
  for (let k = 0; k < 25; k++) push(2835 + k * 3, 0, 0, 4);
  for (let k = 0; k <= 600; k++) push(Math.min(2950 + k * 1.2, 3655), 7500, k * 25, 5);
  push(3640, 0, 15010, 5);
  return rows;
}
const FULL = fullTest();
const first = (ok: (r: Row) => boolean) => FULL.findIndex(ok);
const until = (ok: (r: Row) => boolean) => FULL.slice(0, first(ok) + 1);
const check = (rows: Row[], name = '0-5-1_1.csv') => checkBeforeResume([{ fileName: name, table: table(rows) }])[0];

/** The rest of the test after a break: starts an hour later, the interrupted step counts from 0 again. */
function rest(from: number): Row[] {
  const [, , q0, step] = FULL[from - 1];
  return FULL.slice(from).map(([v, i, q, s, t]) => [v, i, s === step ? q - q0 : q, s, t + 3600]);
}

describe('check before resume: one stopped file', () => {
  it.each([1, 2, 5])('resumes from step %i', (step) => {
    const a = check(FULL.slice(0, first((r) => r[3] === step) + 10));
    expect([a.verdict, a.step]).toEqual(['resume', step]);
  });

  it('resumes a discharge below 13,000 mAh and refuses one at the limit', () => {
    expect(check(until((r) => r[3] === 3 && r[2] >= 12900)).verdict).toBe('resume');
    const at = check(until((r) => r[3] === 3 && r[2] >= 13000));
    expect(at.verdict).toBe('full_test');
    expect(at.stoppedAt).toBe('Step 3 (discharge), 13,000 mAh');
  });

  it('refuses a weak cell that is almost empty below the mAh limit', () => {
    const rows = until((r) => r[3] === 3 && r[2] >= 9000);
    rows[rows.length - 1] = [2950, -10000, 9000, 3, rows[rows.length - 1][4]];
    expect(check(rows)).toMatchObject({ verdict: 'full_test', reason: expect.stringContaining('2950 mV') });
  });

  it('needs 30 s of rest after the discharge', () => {
    const start = first((r) => r[3] === 4);
    expect(check(FULL.slice(0, start + 3)).verdict).toBe('full_test'); // 24 s
    expect(check(FULL.slice(0, start + 4)).verdict).toBe('resume'); // 36 s
  });

  it('does not resume a finished test', () => {
    expect(check(FULL)).toMatchObject({ verdict: 'finished', step: 5 });
    expect(check(FULL.slice(0, -1)).verdict).toBe('resume'); // still charging
  });

  it('asks for a full test when step 1 never reached the CV voltage (grading refuses it)', () => {
    const rows = fullTest(3600);
    expect(check(rows.slice(0, rows.findIndex((r) => r[3] === 3) + 50)).verdict).toBe('full_test');
  });

  it('uses the limits it is given', () => {
    const rows = until((r) => r[3] === 3 && r[2] >= 12000);
    const inputs = [{ fileName: '0-5-1_1.csv', table: table(rows) }];
    expect(checkBeforeResume(inputs, { maxDischargeMah: 11000, minRestSeconds: 30 })[0].verdict).toBe('full_test');
  });
});

describe('check before resume: files', () => {
  it('names files it cannot check, without a decision', () => {
    const out = checkBeforeResume([
      { fileName: '0-5-1_1.csv', readError: 'broken' },
      { fileName: '0-5-2_2.csv', table: table(FULL.slice(0, 50)) },
      { fileName: '0-5-3_1.csv', table: table([]) },
      { fileName: 'stock.csv', table: [['Item', 'Qty'], ['Cell', 4]] },
    ]);
    expect(out.map((a) => [a.cellId, a.verdict])).toEqual([['0-5-1', 'not_checked'], ['0-5-2', 'not_checked'], ['0-5-3', 'not_checked'], ['stock.csv', 'not_checked']]);
    expect(out[1].reason).toBe('The first file of this test is missing.');
    expect(out[3].reason).toBe('This is not an LFP per-cell report.');
  });

  it('checks a test that broke twice on the merged rows', () => {
    const cut = first((r) => r[3] === 3 && r[2] >= 6000);
    const second = rest(cut);
    // the tester counts from 0 again: 5,967 mAh before the break + 7,100 mAh is over the limit
    const b = second.slice(0, second.findIndex((r) => r[2] >= 7100) + 1);
    const out = checkBeforeResume([{ fileName: '0-5-1_1.csv', table: table(FULL.slice(0, cut)) }, { fileName: '0-5-1_2.csv', table: table(b) }]);
    expect(out).toHaveLength(1);
    expect(out[0].verdict).toBe('full_test');
  });

  it('refuses a cell whose earlier break was unsafe, also when the test is finished', () => {
    const cut = first((r) => r[3] === 3 && r[2] >= 14000);
    const inputs = [{ fileName: '0-5-1_1.csv', table: table(FULL.slice(0, cut)) }, { fileName: '0-5-1_2.csv', table: table(rest(cut)) }];
    expect(checkBeforeResume(inputs)[0]).toMatchObject({ verdict: 'full_test', reason: expect.stringContaining('earlier break') });
  });
});

describe('warning after grading', () => {
  const graded = (cut: number) => convertBatch([{ fileName: '0-5-1_1.csv', table: table(FULL.slice(0, cut)) }, { fileName: '0-5-1_2.csv', table: table(rest(cut)) }]);
  it('names only cells that broke near the end of the discharge', () => {
    const bad = graded(first((r) => r[3] === 3 && r[2] >= 14000));
    expect(bad.failed).toBe(0);
    expect(unreliableFastR(bad).map((u) => u.cellId)).toEqual(['0-5-1']);
    expect(unreliableFastR(graded(first((r) => r[3] === 3 && r[2] >= 6000)))).toEqual([]);
    expect(unreliableFastR(graded(first((r) => r[3] === 5) + 50))).toEqual([]);
    expect(unreliableFastR(convertBatch([{ fileName: '0-5-1.csv', table: table(FULL) }]))).toEqual([]);
  });
});

describe('limits in the LFP rules', () => {
  const yaml = readFileSync(new URL('../../rules/GroupingRules-LFP.yaml', import.meta.url), 'utf8');
  const next = { maxDischargeMah: 12500, minRestSeconds: 45 };

  it('ships the standard limits', () => {
    const r = parseRules(yaml);
    expect(r.warnings).toEqual([]);
    expect(r.rules!.resumeCheck).toEqual(DEFAULT_RESUME_LIMITS);
  });

  it.each([
    ['one line', yaml],
    ['no block', yaml.replace(/^resume_check:.*\r?\n/m, '')],
    ['block over several lines', yaml.replace(/^resume_check:.*$/m, 'resume_check:\n  max_discharge_mah: 1\n  min_rest_seconds: 10')],
  ])('changes only the limits (%s)', (_name, text) => {
    const out = parseRules(withResumeLimits(text, next));
    expect(out.errors).toEqual([]);
    expect(out.rules!.resumeCheck).toEqual(next);
    expect({ ...out.rules, resumeCheck: null }).toEqual({ ...parseRules(yaml).rules, resumeCheck: null });
  });

  it('refuses limits that cannot work', () => {
    expect(resumeLimitsProblem({ maxDischargeMah: NaN, minRestSeconds: 30 })).not.toBeNull();
    expect(resumeLimitsProblem({ maxDischargeMah: 13000, minRestSeconds: 5 })).not.toBeNull();
    expect(parseRules(yaml.replace('min_rest_seconds: 30', 'min_rest_seconds: 5')).errors).toHaveLength(1);
  });
});
