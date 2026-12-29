/**
 * Check before resume (KAN-269): an LFP test stopped before it finished. Can it be resumed, or must the
 * cell be tested again? Read from the last row of the uploaded file(s), before any tester time is spent.
 *
 * 4Fast_R (cellMatching/fastR.ts) compares the voltage at the end of the discharge (step 3) with the rest
 * right after it (step 4). A break close to that moment lets the voltage recover while the tester is off,
 * so the value would be wrong; a break anywhere else can be resumed and merged.
 *
 * Pure: reads the same merged samples as grading (convertBatch), changes nothing.
 */
import { parseDocument } from 'yaml';
import { fixedFastR } from '../cellMatching/fastR.ts';
import { convertBatch, isPerCellReport, LFP_CONSTANTS } from './lfpConvert.ts';
import type { BatchResult, ConvertedReport, ReportInput, Sample } from './lfpConvert.ts';
import type { ResumeLimits } from './types.ts';

/** Suggested safety margins (owner, 29 Dec 2026), not yet confirmed on cells; `resume_check:` in the rules replaces them. */
export const DEFAULT_RESUME_LIMITS: ResumeLimits = { maxDischargeMah: 13000, minRestSeconds: 30 };

/** mV: below this the discharge is almost over, whatever the capacity (a weak cell ends before the mAh limit). */
export const NEAR_END_MV = 3000;

export type ResumeVerdict = 'resume' | 'finished' | 'full_test' | 'not_checked';

export interface ResumeAdvice {
  cellId: string;
  files: string[];
  verdict: ResumeVerdict;
  /** Step the test stopped in; null when the files could not be checked. */
  step: number | null;
  /** Where it stopped, e.g. "Step 3 (discharge), 6,200 mAh". */
  stoppedAt: string;
  /** What the operator does next. */
  action: string;
  reason: string;
}

const STEP_LABEL: Record<number, string> = { 1: 'charge', 2: 'rest', 3: 'discharge', 4: 'rest', 5: 'final charge' };
const PROGRAM: Record<number, string> = {
  1: 'Run the full program from step 1. Do not discharge the cell first.',
  2: 'Run: rest, discharge, rest, final charge.',
  3: 'Run: discharge, rest, final charge. Do not charge the cell first.',
  4: 'Run: rest, final charge. Do not start with the charge.',
  5: 'Run: final charge.',
};
const FULL_TEST = 'Run the full test again. Upload only the new file.';
const mah = (q: number) => `${Math.round(q).toLocaleString('en-US')} mAh`;

/** Why a break at the end of these samples makes 4Fast_R unreliable; null when it does not. */
export function unsafeBreak(samples: Sample[], limits: ResumeLimits = DEFAULT_RESUME_LIMITS): string | null {
  const last = samples[samples.length - 1];
  if (!last) return null;
  const inStep = samples.filter((s) => s.step === last.step);
  if (last.step === 3) {
    const q = inStep.reduce((m, s) => Math.max(m, s.q), 0);
    if (q >= limits.maxDischargeMah) return `Stopped too close to the end of the discharge (${mah(q)}, limit ${mah(limits.maxDischargeMah)}).`;
    if (last.v < NEAR_END_MV) return `Stopped too close to the end of the discharge (${Math.round(last.v)} mV, below ${NEAR_END_MV} mV).`;
  }
  if (last.step === 4) {
    const rested = last.t - inStep[0].t;
    if (rested < limits.minRestSeconds) return `Stopped only ${Math.round(rested)} s into the rest after the discharge (needs ${limits.minRestSeconds} s).`;
    if (fixedFastR(samples).value === null) return 'The rest after the discharge has no usable voltage reading yet.';
  }
  return null;
}

/** The final charge reached the CV voltage and the current has fallen to zero. */
function chargeFinished(samples: Sample[]): boolean {
  const last = samples[samples.length - 1];
  return last.step === 5 && Math.abs(last.i) < LFP_CONSTANTS.idleCurrent && samples.some((s) => s.step === 5 && s.v >= LFP_CONSTANTS.cvVoltage);
}

/** Earlier breaks of a merged test that make its 4Fast_R unreliable. */
function earlierUnsafeBreak(r: ConvertedReport, limits: ResumeLimits): string | null {
  for (const at of r.breaks ?? []) {
    const why = unsafeBreak(r.parsed!.samples.slice(0, at), limits);
    if (why) return why;
  }
  return null;
}

/** Number of the part in the file name ("0-5-1_2.xlsx" → 2), or null. */
function partNumber(fileName: string): number | null {
  const m = /^\s*\d+(?:-\d+)+\s*(?:\((\d+)\)|_(\d+))\s*\.\w+$/.exec(fileName.split(/[\\/]/).pop() ?? fileName);
  return m ? Number(m[1] ?? m[2]) : null;
}

function advise(r: ConvertedReport, limits: ResumeLimits): ResumeAdvice {
  const files = r.parts ?? [r.fileName];
  const base = { cellId: r.cellId.trim(), files };
  const notChecked = (reason: string, action: string): ResumeAdvice => ({ ...base, verdict: 'not_checked', step: null, stoppedAt: '—', action, reason });

  if (r.error && /^(Duplicate|File cannot be read|Part )/.test(r.error)) return notChecked(r.error, 'Check the files and upload them again.');
  const samples = r.parsed?.samples ?? [];
  if (!samples.length) return notChecked('The file has no test rows.', 'Export the report from the tester again.');
  const parts = files.map(partNumber);
  if (parts.every((n) => n !== null && n > 1)) return notChecked('The first file of this test is missing.', 'Upload every file of this cell together.');

  const last = samples[samples.length - 1];
  const step = last.step;
  if (!STEP_LABEL[step]) return notChecked(`Step ${step} is not part of the LFP test.`, 'Check that this is an LFP report.');
  for (let n = 1; n < step; n++) {
    if (!samples.some((s) => s.step === n)) return notChecked(`Step ${n} is missing before step ${step}.`, 'Upload every file of this cell together.');
  }

  const inStep = samples.filter((s) => s.step === step);
  const q = inStep.reduce((m, s) => Math.max(m, s.q), 0);
  const detail = step === 2 || step === 4 ? `${Math.round(last.t - inStep[0].t)} s` : mah(q);
  const at = { ...base, step, stoppedAt: `Step ${step} (${STEP_LABEL[step]}), ${detail}` };
  const fullTest = (reason: string): ResumeAdvice => ({ ...at, verdict: 'full_test', action: FULL_TEST, reason });

  if (step > 1 && !samples.some((s) => s.step === 1 && s.v >= LFP_CONSTANTS.cvVoltage)) {
    return fullTest(`Step 1 never reached ${LFP_CONSTANTS.cvVoltage} mV, so grading would not accept this test.`);
  }
  const earlier = earlierUnsafeBreak(r, limits);
  if (earlier) return fullTest(`An earlier break: ${earlier}`);
  const unsafe = unsafeBreak(samples, limits);
  if (unsafe) return fullTest(unsafe);
  if (chargeFinished(samples)) {
    if (r.error) return fullTest(`Grading would not accept this test: ${r.error}.`);
    return { ...at, verdict: 'finished', action: 'Do not resume. Grade this cell.', reason: 'The final charge is complete.' };
  }
  return { ...at, verdict: 'resume', action: PROGRAM[step], reason: step >= 4 ? '4Fast_R is already measured.' : '4Fast_R will be measured after the resume.' };
}

/** One answer per cell, in channel order; files that are not LFP reports are listed last. */
export function checkBeforeResume(inputs: ReportInput[], limits: ResumeLimits = DEFAULT_RESUME_LIMITS): ResumeAdvice[] {
  const isOther = (i: ReportInput) => i.table !== undefined && !isPerCellReport(i.table);
  const reports = inputs.filter((i) => !isOther(i));
  const checked = reports.length ? convertBatch(reports).reports.map((r) => advise(r, limits)) : [];
  const others = inputs.filter(isOther).map(
    (i): ResumeAdvice => ({
      cellId: i.fileName,
      files: [i.fileName],
      verdict: 'not_checked',
      step: null,
      stoppedAt: '—',
      action: 'Upload the report of one cell, as exported by the tester.',
      reason: 'This is not an LFP per-cell report.',
    }),
  );
  return [...checked, ...others];
}

/** Graded cells whose test broke where 4Fast_R may be unreliable (warning after grading). */
export function unreliableFastR(batch: BatchResult, limits: ResumeLimits = DEFAULT_RESUME_LIMITS): Array<{ cellId: string; reason: string }> {
  return batch.reports.flatMap((r) => {
    const reason = r.error === null && r.parsed ? earlierUnsafeBreak(r, limits) : null;
    return reason ? [{ cellId: r.cellId.trim(), reason }] : [];
  });
}

/** What is wrong with these limits; null when they can be used. */
export function resumeLimitsProblem(l: ResumeLimits): string | null {
  if (!Number.isFinite(l.maxDischargeMah) || l.maxDischargeMah <= 0) return 'The discharge limit must be a number above 0 mAh.';
  // 4Fast_R needs a row at least 10 s after the discharge
  if (!Number.isFinite(l.minRestSeconds) || l.minRestSeconds < 10) return 'The rest limit must be 10 seconds or more: 4Fast_R needs a reading 10 s after the discharge.';
  return null;
}

/** The rules text with these limits; every other line, comments included, stays as it is. */
export function withResumeLimits(yamlText: string, limits: ResumeLimits): string {
  const problem = resumeLimitsProblem(limits);
  if (problem) throw new Error(problem);
  const eol = yamlText.includes('\r\n') ? '\r\n' : '\n';
  const line = `resume_check: { max_discharge_mah: ${limits.maxDischargeMah}, min_rest_seconds: ${limits.minRestSeconds} }`;
  const doc = parseDocument(yamlText, { version: '1.1', uniqueKeys: false });
  const pair = (doc.contents as { items?: Array<{ key: { value?: unknown; range?: number[] }; value: { range?: number[] } | null }> } | null)?.items?.find(
    (p) => p.key?.value === 'resume_check',
  );
  if (pair?.key.range) {
    const end = pair.value?.range?.[1] ?? pair.key.range[1] + 1;
    const rest = yamlText.slice(end);
    return yamlText.slice(0, pair.key.range[0]) + line + (rest === '' || /^\s*(\r?\n|#)/.test(rest) ? rest : eol + rest);
  }
  return `# Check before resume (KAN-269): when a broken LFP test may be resumed.${eol}${line}${eol}${eol}${yamlText}`;
}
