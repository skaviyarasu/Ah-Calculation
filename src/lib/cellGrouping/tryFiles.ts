/**
 * Try files on the Unassigned cells (NA) page without saving a grading run (KAN-164): group raw
 * files with the published rules exactly like Cell grading does, and give the result as a run
 * report the NA workbench can use. Nothing is uploaded or recorded.
 */
import { CHEMISTRIES } from './chemistry.ts';
import { readCsv, resultToCsv } from './csv.ts';
import { applySteps, DEFAULT_GROUP_COL } from './engine.ts';
import { batchPreprocess, convertBatch, isPerCellReport, machineSheetRows } from './lfpConvert.ts';
import type { RunReport } from './naWorkbench.ts';
import { preprocessExcel, preprocessSheetRows } from './preprocess.ts';
import { readReportInputs } from './reportFiles.ts';
import type { RuleSet } from './types.ts';

export interface TriedFiles {
  report: RunReport;
  /** Per-cell reports that could not be converted (their cells stay NA with the reason). */
  notConverted: number;
}

/**
 * One grading-machine export (Excel, or CSV when the rules have no preprocessing), or several
 * per-cell reports for a chemistry that takes them (LFP): converted, preprocessed and grouped with
 * the given rules. The report is read back from the grouped CSV, the same form as a saved run.
 */
export function groupFilesForTry(files: Array<{ name: string; data: Uint8Array }>, chemistry: string, rules: RuleSet, label: string): TriedFiles {
  if (!files.length) throw new Error('Choose one or more files.');
  const chem = CHEMISTRIES.find((c) => c.id === chemistry);
  const pre = rules.preprocess;
  const inputs = readReportInputs(files);
  const perCell = files.length > 1 || inputs.some((i) => i.table && isPerCellReport(i.table));
  let grouped;
  let notConverted = 0;
  if (perCell) {
    if (!chem?.perCellReports) throw new Error(`${chem?.label ?? chemistry} takes one grading-machine export, not per-cell reports.`);
    const batch = convertBatch(inputs);
    notConverted = batch.failed;
    const out = preprocessSheetRows(machineSheetRows(batch), batchPreprocess(batch, pre));
    grouped = applySteps(out.frame, rules, { groupCol: DEFAULT_GROUP_COL });
  } else {
    const file = files[0];
    const isCsv = /\.csv$/i.test(file.name);
    if (isCsv && pre) throw new Error(`The ${chemistry} rules expect the raw grading-machine export (Excel), not a CSV.`);
    const frame = isCsv ? readCsv(file.data) : pre ? preprocessExcel(file.data, pre).frame : null;
    if (!frame) throw new Error(`The ${chemistry} rules have no preprocessing: upload the converted CSV.`);
    grouped = applySteps(frame, rules, { groupCol: DEFAULT_GROUP_COL });
  }
  const frame = readCsv(resultToCsv(grouped));
  return { report: { runId: `try:${label}`, label, chemistry, frame, groupCol: DEFAULT_GROUP_COL }, notConverted };
}
