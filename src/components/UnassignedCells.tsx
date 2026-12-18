import React, { useMemo, useState } from 'react';
import {
  actionableCells,
  addOnlyProblems,
  applySuggestions,
  groupFilesForTry,
  latestCellRows,
  ruleColumns,
  CHEMISTRIES,
  compareRules,
  parseRules,
  readCsv,
  reportGroupColumn,
  suggestSteps,
  suggestionsForEveryBand,
  unassignedCells,
  validateProposal,
  validationSheetCsv,
} from '../lib/cellGrouping/index.ts';
import type { DuplicateCell, PublishedRules, RulesComparison, RunReport, Suggestion, UnassignedCell, ValidationReport } from '../lib/cellGrouping/index.ts';
import type { GradingRun } from './GradingHistory';
import iconChevronDown from '../assets/genie/icon-chevron-down.svg';
import { ConfirmButton, KindNotice } from './vehicleService/ui';

type PublishedMap = Record<string, PublishedRules | undefined>;

export interface UnassignedCellsProps {
  /** Runs, newest first (admins only). Dates are ISO strings. */
  listRuns: (filters: { from?: string; to?: string; chemistry?: string }) => Promise<GradingRun[]>;
  /** A saved run file as text (the grouped report CSV). */
  runFileText: (path: string) => Promise<string>;
  /** Newest published rules per chemistry. */
  loadRules: () => Promise<PublishedMap>;
  /** Publishes a new version for one chemistry. Missing = the user may not publish. */
  publishRules?: (chemistry: string, fileName: string, yamlText: string) => Promise<unknown>;
}

/** Reports downloaded at once, and at most per load. */
const PARALLEL = 4;
const MAX_RUNS = 300;

const formatDate = (iso: string) => new Date(iso).toLocaleString();

function Kpi({ label, value, caption }: { label: string; value: React.ReactNode; caption?: string }) {
  return (
    <div className="genie-kpi">
      <p className="text-sm font-medium text-genie-text-secondary">{label}</p>
      <p className="truncate text-[28px] font-semibold text-genie-text">{value}</p>
      <p className="min-h-[17px] truncate text-xs text-genie-text-secondary">{caption ?? ''}</p>
    </div>
  );
}

/** Saves text as a file through the browser (it goes to the Downloads folder or where the user picks). */
function downloadText(text: string, name: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

/** "GroupingRules-LFP.yaml" → "GroupingRules-LFP-2026-11-27.yaml" (the date the proposal was saved). */
function proposalFileName(publishedName: string | undefined, chemistry: string): string {
  const base = (publishedName ?? `GroupingRules-${chemistry}.yaml`).replace(/\.(ya?ml)$/i, '').replace(/-\d{4}-\d{2}-\d{2}$/, '');
  return `${base}-${new Date().toISOString().slice(0, 10)}.yaml`;
}

function ChangeList({ title, tone, items }: { title: string; tone: 'success' | 'danger' | 'muted'; items: ValidationReport['changed'] }) {
  if (!items.length) return null;
  const color = tone === 'success' ? 'text-genie-success-fg' : tone === 'danger' ? 'text-genie-danger-fg' : 'text-genie-text-secondary';
  return (
    <div className="min-w-[260px] flex-1">
      <p className={`mb-1 text-sm font-medium ${color}`}>
        {title} ({items.length})
      </p>
      <div className="max-h-56 overflow-auto rounded-genie-md border border-genie-border">
        <table className="w-full text-left text-xs">
          <tbody>
            {items.map((c, i) => (
              <tr key={i} className="border-t border-genie-border first:border-t-0">
                <td className="px-2 py-1 text-genie-text-secondary">{c.runLabel}</td>
                <td className="px-2 py-1 font-medium">{c.cellId}</td>
                <td className="whitespace-nowrap px-2 py-1">
                  {c.from || 'NA'} → <span className="font-medium">{c.to || 'NA'}</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function StepLines({ lines, tone }: { lines: string[]; tone?: string }) {
  return (
    <ul className={`font-mono text-xs leading-[1.5] ${tone ?? ''}`}>
      {lines.map((l, i) => (
        <li key={i}>{l}</li>
      ))}
    </ul>
  );
}

/** What changes against the published rules, step by step. */
function RulesDiff({ comparison: c }: { comparison: RulesComparison }) {
  if (c.same) return <p className="text-sm text-genie-text-secondary">The proposed rules are the same as the published rules.</p>;
  return (
    <div className="rounded-genie-md border border-genie-border p-4">
      <p className="mb-2 text-sm font-medium">Changes to the published rules</p>
      <div className="flex flex-col gap-3 text-sm">
        {c.added.map((a) => (
          <div key={`a-${a.name}`}>
            <p className="text-genie-success-fg">
              + New group <span className="font-medium">{a.name}</span> (step {a.position})
            </p>
            <StepLines lines={a.lines} />
          </div>
        ))}
        {c.changed.map((ch) => (
          <div key={`c-${ch.name}`}>
            <p className="text-genie-warning-fg">
              ~ Changed <span className="font-medium">{ch.name}</span>
            </p>
            <div className="flex flex-wrap gap-6">
              <div>
                <p className="text-xs text-genie-text-secondary">Published</p>
                <StepLines lines={ch.before} tone="text-genie-text-secondary line-through" />
              </div>
              <div>
                <p className="text-xs text-genie-text-secondary">Proposed</p>
                <StepLines lines={ch.after} />
              </div>
            </div>
          </div>
        ))}
        {c.removed.map((r) => (
          <div key={`r-${r.name}`}>
            <p className="text-genie-danger-fg">
              − Removed <span className="font-medium">{r.name}</span>
            </p>
            <StepLines lines={r.lines} tone="text-genie-text-secondary line-through" />
          </div>
        ))}
        {c.reordered && <p className="text-genie-warning-fg">The order of the steps changed: a cell gets the first group it matches.</p>}
        {c.other.map((o) => (
          <p key={o} className="text-genie-warning-fg">
            {o}
          </p>
        ))}
      </div>
    </div>
  );
}

/** A rules file checked against every cell of the loaded runs, and against the add-only rule. */
interface CheckResult {
  text: string;
  report: ValidationReport;
  /** Why the file is not only new groups added to the published rules (KAN-164). */
  problems: string[];
  comparison: RulesComparison | null;
}

/** Only new groups, valid, every run groups, and no graded cell would change group. */
const checkPassed = (c: CheckResult) => !c.report.errors.length && !c.report.runErrors.length && !c.report.changed.length && !c.problems.length;

const dropZone =
  'flex min-h-12 cursor-pointer flex-col items-center justify-center gap-1 rounded-genie-md border border-dashed border-genie-border-strong bg-genie-muted px-4 py-4 text-center text-sm leading-[1.4] text-genie-text-secondary transition-colors hover:border-genie-primary';

function FilePicker({ label, accept, onFile, onFiles, multiple = false, disabled }: { label: React.ReactNode; accept: string; onFile?: (f: File) => void; onFiles?: (fs: File[]) => void; multiple?: boolean; disabled?: boolean }) {
  return (
    <label className={`${dropZone} ${disabled ? 'pointer-events-none opacity-40' : ''}`}>
      {label}
      <input
        type="file"
        accept={accept}
        multiple={multiple}
        disabled={disabled}
        className="hidden"
        onChange={(e) => {
          const fs = Array.from(e.target.files ?? []);
          if (fs.length && onFiles) onFiles(fs);
          else if (fs[0] && onFile) onFile(fs[0]);
          e.target.value = '';
        }}
      />
    </label>
  );
}

const stopBox = 'rounded-genie-md border border-[rgba(211,47,47,0.4)] bg-[#fdecec] px-4 py-3 text-sm text-genie-danger-fg';

/** What a rules file does to the cells of the loaded runs, and whether it may go live. */
function CheckReport({ result, title }: { result: CheckResult; title?: string }) {
  const { report, problems, comparison } = result;
  if (report.errors.length)
    return (
      <div className={stopBox}>
        <p className="font-medium">{title ? `${title}: the` : 'The'} rules file has errors:</p>
        <ul className="list-disc pl-5">
          {report.errors.map((e) => (
            <li key={e}>{e}</li>
          ))}
        </ul>
      </div>
    );
  return (
    <div className="flex flex-col gap-3">
      {title && <p className="text-sm font-medium">{title}</p>}
      <p className="text-sm">
        Checked {report.cellsChecked} cell(s): <span className="text-genie-success-fg">{report.nowGrouped.length} NA cell(s) get a group</span>,{' '}
        {report.stillUnassigned.length} with complete data stay NA
        {report.incomplete.length > 0 && <span className="text-genie-text-secondary"> (+ {report.incomplete.length} incomplete, ignored)</span>},{' '}
        <span className={report.changed.length ? 'font-medium text-genie-danger-fg' : ''}>{report.changed.length} already graded cell(s) would change group</span>.
      </p>
      {report.gradedEarlier.length > 0 && (
        <p className="text-xs text-genie-text-secondary">
          {report.gradedEarlier.length} cell(s) were graded with older rules: their saved group differs from what the published rules give them today (for
          example an older group name). The new groups give them the same group as the published rules, so they do not block.
        </p>
      )}
      <p className="text-xs text-genie-text-secondary">
        Cells per group:{' '}
        {Object.entries(report.groupCounts)
          .map(([g, n]) => `${g} ${n}`)
          .join(' · ')}
      </p>
      {(problems.length > 0 || report.changed.length > 0) && (
        <div className={stopBox}>
          <p className="font-medium">Cannot go live: only new groups may be added, and no graded cell may change group.</p>
          <ul className="list-disc pl-5">
            {problems.map((p) => (
              <li key={p}>{p}</li>
            ))}
            {report.changed.length > 0 && <li>{report.changed.length} already graded cell(s) would change group (listed below).</li>}
          </ul>
        </div>
      )}
      {report.runErrors.length > 0 && (
        <div className={stopBox}>
          <p className="font-medium">These runs could not be grouped with these rules:</p>
          <ul className="list-disc pl-5">
            {report.runErrors.map((e) => (
              <li key={e.runLabel}>
                {e.runLabel}: {e.message}
              </li>
            ))}
          </ul>
        </div>
      )}
      {checkPassed(result) && (
        <p className="text-sm text-genie-success-fg">Passed: only new groups are added, and no already graded cell changes group.</p>
      )}
      {comparison && <RulesDiff comparison={comparison} />}
      {report.warnings.length > 0 && <p className="text-xs text-genie-warning-fg">Warnings: {report.warnings.join('; ')}</p>}
      <div className="flex flex-wrap gap-4">
        <ChangeList title="Would change group" tone="danger" items={report.changed} />
        <ChangeList title="NA → grouped" tone="success" items={report.nowGrouped} />
        <ChangeList title="Still NA (complete data)" tone="muted" items={report.stillUnassigned} />
        <ChangeList title="Graded with older rules (no change from the new groups)" tone="muted" items={report.gradedEarlier} />
      </div>
    </div>
  );
}

export default function UnassignedCells({ listRuns, runFileText, loadRules, publishRules }: UnassignedCellsProps) {
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [chemistry, setChemistry] = useState('');
  const [loading, setLoading] = useState(false);
  const [progress, setProgress] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [runs, setRuns] = useState<RunReport[] | null>(null);
  const [skipped, setSkipped] = useState<string[]>([]);
  /** Copies of cells graded again in a newer run (same test data): counted once, in the newest run. */
  const [duplicates, setDuplicates] = useState<DuplicateCell[]>([]);
  const [runsRead, setRunsRead] = useState(0);
  const [published, setPublished] = useState<PublishedMap>({});
  // workbench
  const [workChem, setWorkChem] = useState('');
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  /** Suggested new groups ticked to add. */
  const [selected, setSelected] = useState<Set<string>>(new Set());
  /** Add each ticked new range to every other band too. */
  const [everyBand, setEveryBand] = useState(false);
  /** Check of the ticked new groups (step 3). */
  const [checked, setChecked] = useState<CheckResult | null>(null);
  /** The validated rules file loaded back, and its check (step 5). */
  const [uploaded, setUploaded] = useState<(CheckResult & { name: string }) | null>(null);
  const [publishing, setPublishing] = useState(false);
  // try files without saving a run
  const [tryChem, setTryChem] = useState('');
  const [trying, setTrying] = useState(false);

  const field = 'genie-field';

  const rulesFor = (chem: string) => {
    const p = published[chem];
    return p ? parseRules(p.yaml_text).rules : undefined;
  };

  const allCells: UnassignedCell[] = useMemo(() => {
    if (!runs) return [];
    return [...new Set(runs.map((r) => r.chemistry))].flatMap((chem) => {
      const rules = rulesFor(chem);
      return rules ? unassignedCells(runs.filter((r) => r.chemistry === chem), rules) : [];
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [runs, published]);

  /** Only NA cells with complete data and no group identified yet are shown and get rules generated. */
  const cells = actionableCells(allCells);
  /** NA in the saved report, but the published rules already give them a group: a rerun is pending. */
  const identified = allCells.filter((c) => c.complete && c.identifiedGroup);
  /** Not converted or a value missing (e.g. a step of the test is missing): ignored. */
  const incomplete = allCells.filter((c) => !c.complete);
  const chemsWithNa = [...new Set(cells.map((c) => c.chemistry))];
  const cellsChecked = runs?.reduce((n, r) => n + r.frame.length, 0) ?? 0;

  const load = async () => {
    setLoading(true);
    setError('');
    setNotice('');
    resetWork();
    setProgress('Loading runs…');
    try {
      const toExclusive = to ? new Date(new Date(to).getTime() + 86400000).toISOString().slice(0, 10) : undefined;
      const [list, rules] = await Promise.all([listRuns({ from: from || undefined, to: toExclusive, chemistry: chemistry || undefined }), loadRules()]);
      setPublished(rules);
      // a run whose NA cells were rerun is replaced by its rerun (database/25_cell_grouping_na_reruns.sql)
      const rerunOf = new Set(list.map((r) => r.rerun_of).filter(Boolean));
      const withReport = list.filter((r) => r.report_path && !rerunOf.has(r.id));
      const picked = withReport.slice(0, MAX_RUNS);
      if (withReport.length > MAX_RUNS) setNotice(`Only the newest ${MAX_RUNS} of ${withReport.length} runs were loaded; narrow the dates to see older runs.`);
      const loaded: RunReport[] = [];
      const failed: string[] = [];
      let done = 0;
      const queue = [...picked];
      const worker = async () => {
        for (let r = queue.shift(); r; r = queue.shift()) {
          const label = `${formatDate(r.created_at)} · ${r.input_file_name}`;
          try {
            const frame = readCsv(await runFileText(r.report_path!));
            loaded.push({ runId: r.id, label, chemistry: r.chemistry, frame, groupCol: reportGroupColumn(frame.columns) });
          } catch (e) {
            failed.push(`${label}: ${(e as Error).message}`);
          }
          setProgress(`Reading reports… ${++done} of ${picked.length}`);
        }
      };
      await Promise.all(Array.from({ length: PARALLEL }, worker));
      const order = new Map(picked.map((r, i) => [r.id, i]));
      loaded.sort((a, b) => order.get(a.runId)! - order.get(b.runId)!);
      // repeat gradings: compare only the values the grouping rules use (capacity, Fast_R, CC ratio, ...)
      const latest = latestCellRows(loaded, (chem) => {
        const p = rules[chem];
        const parsed = p ? parseRules(p.yaml_text).rules : undefined;
        return parsed ? ruleColumns(parsed) : undefined;
      });
      setRuns(latest.runs);
      setDuplicates(latest.duplicates);
      setRunsRead(loaded.length);
      setSkipped(failed);
      const first = loaded.find((r) => rules[r.chemistry]);
      setWorkChem((c) => (c && loaded.some((r) => r.chemistry === c) ? c : chemistry || first?.chemistry || ''));
    } catch (e) {
      setError(`${(e as Error).message}. Grading history needs database/21_cell_grouping_runs.sql.`);
    } finally {
      setLoading(false);
      setProgress('');
    }
  };

  const workRules = workChem ? rulesFor(workChem) : undefined;
  const workRuns = runs?.filter((r) => r.chemistry === workChem) ?? [];
  const workCells = cells.filter((c) => c.chemistry === workChem);
  const workPublished = workChem ? published[workChem] : undefined;

  /** Clears the add-new-groups work (chemistry or data changed). */
  const resetWork = () => {
    setSuggestions([]);
    setSelected(new Set());
    setEveryBand(false);
    setChecked(null);
    setUploaded(null);
  };

  const suggest = () => {
    if (!workRules) return;
    const s = suggestSteps(workCells, workRules);
    setSuggestions(s);
    // ranges right next to the published ones are ticked; ranges further out (outliers) are not
    setSelected(new Set(s.filter((x) => x.bandsAway === 1).map((x) => x.name)));
    setEveryBand(false);
    setChecked(null);
    setUploaded(null);
    setError('');
  };

  const copies = useMemo(
    () => (everyBand && workRules ? suggestionsForEveryBand(suggestions.filter((s) => selected.has(s.name)), workRules) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [everyBand, suggestions, selected, workChem, published],
  );
  const chosen = [...suggestions.filter((s) => selected.has(s.name)), ...copies];
  /** The published rules with the chosen new groups added before NA; existing groups as published. */
  const proposal = workPublished && workRules && chosen.length ? applySuggestions(workPublished.yaml_text, chosen, workRules) : '';
  /** Only the text that is added (the new groups), to show; the rest of the file is unchanged. */
  const addedText = (() => {
    const base = workPublished?.yaml_text ?? '';
    if (!proposal || proposal.length <= base.length) return '';
    let i = 0;
    while (i < base.length && base[i] === proposal[i]) i++;
    // the new groups start on a line of their own: back up to it (the NA line starts the same way)
    i = base.lastIndexOf('\n', i - 1) + 1;
    return proposal.slice(i, i + proposal.length - base.length);
  })();

  const toggle = (name: string) => {
    setSelected((cur) => {
      const next = new Set(cur);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });
    setChecked(null);
  };

  const checkRules = (text: string): CheckResult | null => {
    if (!workRules) return null;
    const next = parseRules(text).rules;
    return {
      text,
      report: validateProposal(text, workRuns, workRules),
      problems: next ? addOnlyProblems(workRules, next) : [],
      comparison: next ? compareRules(workRules, next) : null,
    };
  };

  const check = () => {
    setChecked(checkRules(proposal));
    setUploaded(null);
  };

  const checkedNow = checked !== null && checked.text === proposal ? checked : null;
  const stem = proposalFileName(workPublished?.file_name, workChem);

  const downloadSheet = (c: CheckResult) => {
    const cols = workRules ? ruleColumns(workRules) : [];
    downloadText('﻿' + validationSheetCsv(c.report, workRuns, cols), stem.replace(/\.yaml$/i, '-validation.csv'), 'text/csv;charset=utf-8');
  };

  /** Step 5: the validated file, loaded back, is checked again before it can go live. */
  const onValidatedFile = async (file: File) => {
    setError('');
    try {
      const text = await file.text();
      const result = checkRules(text);
      if (result) setUploaded({ ...result, name: file.name });
    } catch (e) {
      setError(`Could not read ${file.name}: ${(e as Error).message}`);
    }
  };

  const canPublish = Boolean(publishRules) && uploaded !== null && checkPassed(uploaded) && uploaded.text !== workPublished?.yaml_text;

  const publish = async () => {
    if (!publishRules || !workPublished || !uploaded) return;
    setPublishing(true);
    setError('');
    try {
      await publishRules(workChem, workPublished.file_name, uploaded.text);
      const fresh = await loadRules();
      setPublished(fresh);
      setNotice(
        `Published new ${workChem} rules from ${uploaded.name}: they are live. Runs with NA cells now appear under "Runs with NA cells to refresh" on Group cells, ` +
          `for operators and admins, to rerun their NA cells. Cells that already have a group keep it.`,
      );
      resetWork();
    } catch (e) {
      setError(`Could not publish: ${(e as Error).message}`);
    } finally {
      setPublishing(false);
    }
  };

  /** Try files: group raw files with the published rules on this page; nothing is saved. */
  const tryFiles = async (files: File[]) => {
    if (!tryChem) return;
    setTrying(true);
    setError('');
    try {
      const rules = Object.keys(published).length ? published : await loadRules();
      setPublished(rules);
      const p = rules[tryChem];
      const parsed = p ? parseRules(p.yaml_text).rules : undefined;
      if (!parsed) throw new Error(`No ${tryChem} rules are published.`);
      const data = await Promise.all(files.map(async (f) => ({ name: f.name, data: new Uint8Array(await f.arrayBuffer()) })));
      const label = `Tried, not saved · ${files.length === 1 ? files[0].name : `${files.length} files`}`;
      const { report: tried, notConverted } = groupFilesForTry(data, tryChem, parsed, label);
      setRuns((cur) => [...(cur ?? []).filter((r) => r.runId !== tried.runId), tried]);
      setRunsRead((n) => n + 1);
      setWorkChem(tryChem);
      resetWork();
      setNotice(`${label}: ${tried.frame.length} cell(s) grouped with the published ${tryChem} rules${notConverted ? `, ${notConverted} not converted` : ''}. Nothing was saved.`);
    } catch (e) {
      setError(`Could not try the files: ${(e as Error).message}`);
    } finally {
      setTrying(false);
    }
  };

  /** One navy button per screen: the next step's button. */
  const stage = !runs ? 'load' : !suggestions.length ? 'suggest' : !checkedNow ? 'check' : uploaded && checkPassed(uploaded) ? 'publish' : 'validate';
  const btn = (s: typeof stage) => (stage === s ? 'genie-btn-primary' : 'genie-btn-secondary');

  return (
    <div className="flex flex-col gap-6">
      <section className="genie-card">
        <div className="flex flex-wrap items-center gap-3">
          <h3 className="genie-card-title">Unassigned cells (NA)</h3>
          <span className="genie-pill border-genie-info-border bg-genie-info-bg text-genie-info-fg">Admin only</span>
        </div>
        <p className="text-xs leading-[1.4] text-genie-text-secondary">
          Cells that no grouping rule matched, read from the grouping reports saved in the grading history. For each one you see the nearest group
          and the condition it missed; below you can generate rules that group them, validate them against every cell of these runs, and publish.
        </p>
        <div className="flex flex-wrap items-end gap-4">
          <label className="flex basis-44 flex-col gap-1">
            <span className="genie-label">From</span>
            <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className={field} />
          </label>
          <label className="flex basis-44 flex-col gap-1">
            <span className="genie-label">To</span>
            <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className={field} />
          </label>
          <label className="flex basis-48 flex-col gap-1">
            <span className="genie-label">Chemistry</span>
            <span className="relative block">
              <select value={chemistry} onChange={(e) => setChemistry(e.target.value)} className={`${field} appearance-none pr-10`}>
                <option value="">All</option>
                {CHEMISTRIES.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
              </select>
              <img src={iconChevronDown} alt="" width={16} height={16} className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2" />
            </span>
          </label>
          <button type="button" onClick={load} disabled={loading} className={btn('load')}>
            {loading ? 'Loading…' : runs ? 'Reload' : 'Load NA cells'}
          </button>
          {progress && <span className="text-sm text-genie-text-secondary">{progress}</span>}
        </div>
        <details className="text-sm">
          <summary className="flex min-h-12 cursor-pointer items-center font-medium">Or try files without saving a run</summary>
          <div className="flex flex-col gap-3 pt-2">
            <p className="text-xs leading-[1.4] text-genie-text-secondary">
              A grading-machine export, or LFP per-cell reports, grouped here with the published rules like Cell grading does. Nothing is saved and no
              run is recorded; the cells are added to the list below to work on.
            </p>
            <div className="flex flex-wrap items-end gap-4">
              <label className="flex basis-48 flex-col gap-1">
                <span className="genie-label">Chemistry</span>
                <span className="relative block">
                  <select value={tryChem} onChange={(e) => setTryChem(e.target.value)} className={`${field} appearance-none pr-10`}>
                    <option value="">Choose…</option>
                    {CHEMISTRIES.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                  <img src={iconChevronDown} alt="" width={16} height={16} className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2" />
                </span>
              </label>
              <div className="min-w-[260px] flex-1">
                <FilePicker
                  label={trying ? 'Grouping…' : tryChem ? 'Choose the files (.xlsx, .xls, .csv)' : 'Choose a chemistry first'}
                  accept=".xlsx,.xls,.csv"
                  multiple
                  disabled={!tryChem || trying}
                  onFiles={tryFiles}
                />
              </div>
            </div>
          </div>
        </details>
        {runs && (
          <div className="flex flex-wrap gap-4">
            <Kpi label="Runs read" value={runsRead} caption={skipped.length ? `${skipped.length} report(s) could not be read` : ''} />
            <Kpi label="Cells checked" value={cellsChecked} caption={duplicates.length ? `${duplicates.length} repeat grading(s) counted once` : 'Each cell once'} />
            <Kpi
              label="NA cells to group"
              value={cells.length}
              caption={chemsWithNa.map((c) => `${c} ${cells.filter((x) => x.chemistry === c).length}`).join(' · ') || 'Complete data, no group yet'}
            />
            <Kpi label="Group identified" value={identified.length} caption="Not shown: rerun them on Group cells" />
            <Kpi label="Incomplete data" value={incomplete.length} caption="Steps missing: ignored" />
          </div>
        )}
        {notice && <div className="rounded-genie-md border border-genie-info-border bg-genie-info-bg px-4 py-3 text-sm text-genie-info-fg">{notice}</div>}
        {error && <div className="rounded-genie-md border border-[rgba(211,47,47,0.4)] bg-[#fdecec] px-4 py-3 text-sm text-genie-danger-fg">{error}</div>}
        {duplicates.length > 0 && (
          <details className="text-xs text-genie-text-secondary">
            <summary>Cells graded more than once, counted once in their newest run ({duplicates.length} older copies skipped)</summary>
            <ul className="mt-1 list-disc pl-5">
              {duplicates.map((d, i) => (
                <li key={i}>
                  <span className="font-medium text-genie-text">{d.cellId}</span> in {d.runLabel}: same grouping values as in {d.keptIn}
                </li>
              ))}
            </ul>
          </details>
        )}
        {skipped.length > 0 && (
          <details className="text-xs text-genie-text-secondary">
            <summary>Reports that could not be read ({skipped.length})</summary>
            <ul className="mt-1 list-disc pl-5">
              {skipped.map((s) => (
                <li key={s}>{s}</li>
              ))}
            </ul>
          </details>
        )}
      </section>

      {runs && (
        <section className="genie-card">
          <h3 className="genie-card-title">NA cells and their nearest group</h3>
          <p className="text-xs leading-[1.4] text-genie-text-secondary">
            Only cells with complete test data (all steps, a value in every column the rules check) and no group yet. Cells with missing steps,
            and cells the published rules already group, are left out (listed below).
          </p>
          {!cells.length ? (
            <p className="text-sm text-genie-text-secondary">No NA cells with complete data that still need a group.</p>
          ) : (
            <div className="w-full overflow-x-auto">
              <table className="w-full text-left text-sm leading-[1.4]">
                <thead>
                  <tr className="text-genie-text-secondary">
                    <th className="py-2 pr-4 font-medium">Run</th>
                    <th className="py-2 pr-4 font-medium">Chemistry</th>
                    <th className="py-2 pr-4 font-medium">Cell</th>
                    <th className="py-2 pr-4 font-medium">Nearest group</th>
                    <th className="py-2 font-medium">Missed</th>
                  </tr>
                </thead>
                <tbody>
                  {cells.map((c) => {
                    const best = c.nearest[0];
                    return (
                      <tr key={`${c.runId}-${c.row}`} className="border-t border-genie-border align-top">
                        <td className="py-2 pr-4 text-genie-text-secondary">{c.runLabel}</td>
                        <td className="py-2 pr-4">{c.chemistry}</td>
                        <td className="py-2 pr-4 font-medium">{c.cellId}</td>
                        {c.error ? (
                          <>
                            <td className="py-2 pr-4 text-genie-text-secondary">—</td>
                            <td className="py-2 text-genie-danger-fg">Not converted: {c.error}</td>
                          </>
                        ) : (
                          <>
                            <td className="py-2 pr-4 font-medium">
                              {best?.name ?? '—'}
                              {c.nearest.length > 1 && (
                                <span className="block text-xs font-normal text-genie-text-secondary">
                                  then {c.nearest.slice(1).map((n) => `${n.name} (${n.failed.length} missed)`).join(', ')}
                                </span>
                              )}
                            </td>
                            <td className="py-2">
                              {best?.failed.map((f) => (
                                <span key={f.text} className="block">
                                  {f.text}: <span className="text-genie-warning-fg">{f.detail}</span>
                                </span>
                              ))}
                            </td>
                          </>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          {identified.length > 0 && (
            <details className="text-xs text-genie-text-secondary">
              <summary>Group identified, not shown ({identified.length}): rerun these runs on Group cells</summary>
              <ul className="mt-1 list-disc pl-5">
                {identified.map((c) => (
                  <li key={`${c.runId}-${c.row}`}>
                    {c.runLabel}: <span className="font-medium text-genie-text">{c.cellId}</span> → {c.identifiedGroup}
                  </li>
                ))}
              </ul>
            </details>
          )}
          {incomplete.length > 0 && (
            <details className="text-xs text-genie-text-secondary">
              <summary>Incomplete data, ignored ({incomplete.length})</summary>
              <ul className="mt-1 list-disc pl-5">
                {incomplete.map((c) => (
                  <li key={`${c.runId}-${c.row}`}>
                    {c.runLabel}: <span className="font-medium text-genie-text">{c.cellId}</span> —{' '}
                    {c.error ? `not converted: ${c.error}` : `no value for ${c.missing.join(', ')}`}
                  </li>
                ))}
              </ul>
            </details>
          )}
        </section>
      )}

      {runs && (
        <section className="genie-card">
          <div className="flex flex-wrap items-center gap-3">
            <h3 className="genie-card-title">Add new groups for the NA cells</h3>
            <span className="genie-pill border-genie-info-border bg-genie-info-bg text-genie-info-fg">Existing groups stay as published</span>
          </div>
          <p className="text-xs leading-[1.4] text-genie-text-secondary">
            Only new groups are added, just before NA. The ranges of the existing groups are never changed here, so no cell that is already graded
            changes group. Steps: suggest, tick the new groups, check, download the rules and the validation sheet, check them, then load the validated
            file to publish it.
          </p>
          <div className="flex flex-wrap items-end gap-4">
            <label className="flex basis-48 flex-col gap-1">
              <span className="genie-label">Chemistry</span>
              <span className="relative block">
                <select
                  value={workChem}
                  onChange={(e) => {
                    setWorkChem(e.target.value);
                    resetWork();
                  }}
                  className={`${field} appearance-none pr-10`}
                >
                  <option value="">Choose…</option>
                  {[...new Set(runs.map((r) => r.chemistry))].map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
                <img src={iconChevronDown} alt="" width={16} height={16} className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2" />
              </span>
            </label>
            <button type="button" onClick={suggest} disabled={!workRules || !workCells.length} className={btn('suggest')}>
              1. Suggest new groups
            </button>
          </div>
          {workChem && !workPublished && <p className="text-sm text-genie-danger-fg">No {workChem} rules are published.</p>}
          {workPublished && (
            <p className="text-xs text-genie-text-secondary">
              Published: {workPublished.file_name}, {formatDate(workPublished.uploaded_at)}. {workCells.length} NA cell(s) and{' '}
              {workRuns.reduce((n, r) => n + r.frame.length, 0)} cell(s) in {workRuns.length} run(s) are used to check.
            </p>
          )}
          {workRules && !suggestions.length && workCells.length > 0 && (
            <p className="text-sm text-genie-text-secondary">
              Suggestions are made for NA cells that miss their nearest group by one range. Cells that miss by more than one range get none.
            </p>
          )}

          {suggestions.length > 0 && (
            <div className="flex flex-col gap-1 rounded-genie-md bg-genie-muted p-4 text-sm leading-[1.4]">
              <p className="font-medium">2. Tick the new groups to add</p>
              <ul className="flex flex-col">
                {suggestions.map((s) => (
                  <li key={s.name}>
                    <label className="flex min-h-12 cursor-pointer items-start gap-3 py-1">
                      <input type="checkbox" className="mt-0.5 h-5 w-5 shrink-0 accent-genie-primary" checked={selected.has(s.name)} onChange={() => toggle(s.name)} />
                      <span>
                        <span className="font-medium">{s.name}</span>: like {s.fromStep}, with {s.col} {s.between[0]} – {s.between[1]}. Groups {s.cells.length} NA
                        cell(s): {s.cells.map((c) => c.split(': ').pop()).join(', ')}
                        {s.bandsAway > 1 && (
                          <span className="block text-xs text-genie-warning-fg">
                            {s.bandsAway} ranges away from {s.fromStep}, not next to it: probably outliers to retest.
                          </span>
                        )}
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
              <label className="flex min-h-12 cursor-pointer items-center gap-3 border-t border-genie-border pt-1">
                <input
                  type="checkbox"
                  className="h-5 w-5 shrink-0 accent-genie-primary"
                  checked={everyBand}
                  onChange={() => {
                    setEveryBand((v) => !v);
                    setChecked(null);
                  }}
                />
                <span>Add each ticked new range to every other band too (groups that differ only in another range)</span>
              </label>
              {everyBand && (
                <p className="text-xs text-genie-text-secondary">
                  {copies.length
                    ? `Also added: ${copies.map((c) => `${c.name} (like ${c.fromStep})`).join(', ')}. They have no NA cells yet.`
                    : 'No other band has the same range to add to.'}
                </p>
              )}
            </div>
          )}

          {proposal !== '' && (
            <div className="flex flex-col gap-2">
              <p className="genie-label">
                New groups added before NA ({chosen.length}); the {workRules ? workRules.steps.length : 0} published steps stay as they are
              </p>
              <pre className="max-h-80 overflow-auto rounded-genie-md border border-genie-border bg-genie-surface p-3 font-mono text-xs leading-[1.5]">{addedText}</pre>
              <div className="flex flex-wrap items-center gap-4">
                <button type="button" onClick={check} className={btn('check')}>
                  3. Check the new groups
                </button>
                {checked && !checkedNow && <span className="text-xs text-genie-warning-fg">The ticked groups changed since the last check: check again.</span>}
              </div>
            </div>
          )}

          {checkedNow && <CheckReport result={checkedNow} />}

          {checkedNow && checkPassed(checkedNow) && (
            <div className="flex flex-col gap-2">
              <p className="text-sm font-medium">4. Download for validation</p>
              <div className="flex flex-wrap items-center gap-4">
                <button type="button" onClick={() => downloadText(checkedNow.text, stem, 'application/x-yaml;charset=utf-8')} className="genie-btn-secondary">
                  Download rules (.yaml)
                </button>
                <button type="button" onClick={() => downloadSheet(checkedNow)} className="genie-btn-secondary">
                  Download validation sheet (.csv)
                </button>
              </div>
              <p className="text-xs text-genie-text-secondary">
                The rules file is the published file with only the new groups added. The sheet lists each cell with the values the rules check, its group
                now and its new group.
              </p>

              <p className="mt-2 text-sm font-medium">5. Load the validated rules and publish</p>
              <FilePicker label={uploaded ? `Validated file: ${uploaded.name} (choose another)` : 'Choose the validated rules file (.yaml)'} accept=".yaml,.yml" onFile={onValidatedFile} />
              {uploaded && <CheckReport result={uploaded} title={`Check of ${uploaded.name}`} />}
              {uploaded && checkPassed(uploaded) && uploaded.text === workPublished?.yaml_text && (
                <KindNotice title="This file is the published rules">It has no new groups, so there is nothing to publish.</KindNotice>
              )}
              {uploaded && (
                <div className="flex flex-wrap items-center gap-4">
                  <ConfirmButton
                    className={btn('publish')}
                    disabled={!canPublish || publishing}
                    question={`Publish ${uploaded.name} as the ${workChem} rules? Every grading uses them from now on.`}
                    confirmLabel="Publish"
                    onConfirm={publish}
                  >
                    {publishing ? 'Publishing…' : 'Publish (go live)'}
                  </ConfirmButton>
                  {!publishRules && <span className="text-xs text-genie-text-secondary">Publishing needs the manage grouping rules permission.</span>}
                </div>
              )}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
