import React, { useCallback, useEffect, useState } from 'react';
import { checkBeforeResume, DEFAULT_RESUME_LIMITS, parseRules, readReportInputs, resumeLimitsProblem, withResumeLimits } from '../lib/cellGrouping/index.ts';
import type { PublishedRules, ReportInput, ResumeVerdict } from '../lib/cellGrouping/index.ts';
import { ErrorBox, errorText, Field, KindNotice } from './vehicleService/ui';

export interface ResumeCheckProps {
  loadRules: () => Promise<Record<string, PublishedRules | undefined>>;
  /** Grading admin only: saves the limits as a new version of the LFP rules. */
  publishRules?: (chemistry: string, fileName: string, yamlText: string) => Promise<unknown>;
}

const CHEMISTRY = 'LFP';

const VERDICT: Record<ResumeVerdict, { label: (step: number | null) => string; summary: string; pill: string }> = {
  resume: { label: (s) => `Resume from step ${s}`, summary: 'Resume', pill: 'border-genie-info-border bg-genie-info-bg text-genie-info-fg' },
  finished: { label: () => 'Finished', summary: 'Finished, do not resume', pill: 'border-genie-success-border bg-genie-success-bg text-genie-success-fg' },
  full_test: { label: () => 'Full test again', summary: 'Full test again', pill: 'border-genie-warning-border bg-genie-warning-bg text-genie-warning-fg' },
  not_checked: { label: () => 'Not checked', summary: 'Not checked', pill: 'border-genie-danger bg-[#fdecec] text-genie-danger-fg' },
};
const ORDER: ResumeVerdict[] = ['resume', 'finished', 'full_test', 'not_checked'];

/**
 * Check before resume (KAN-269): the operator uploads the reports of the stopped LFP tests and sees,
 * per cell, whether to resume. Nothing is graded or saved.
 */
export default function ResumeCheck({ loadRules, publishRules }: ResumeCheckProps) {
  const [limits, setLimits] = useState(DEFAULT_RESUME_LIMITS);
  const [rulesError, setRulesError] = useState('');
  const [inputs, setInputs] = useState<ReportInput[] | null>(null);
  const [reading, setReading] = useState(false);
  const [readError, setReadError] = useState('');

  const [mahText, setMahText] = useState('');
  const [restText, setRestText] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [saved, setSaved] = useState(false);

  const load = useCallback(async () => {
    try {
      const published = (await loadRules())[CHEMISTRY];
      const l = (published && parseRules(published.yaml_text).rules?.resumeCheck) || DEFAULT_RESUME_LIMITS;
      setLimits(l);
      setMahText(String(l.maxDischargeMah));
      setRestText(String(l.minRestSeconds));
      setRulesError('');
    } catch (e) {
      setRulesError(errorText(e));
    }
  }, [loadRules]);
  useEffect(() => {
    load();
  }, [load]);

  const onFiles = async (files: File[]) => {
    setReading(true);
    setReadError('');
    setInputs(null);
    try {
      const read = await Promise.all(files.map(async (f) => ({ name: f.name, data: new Uint8Array(await f.arrayBuffer()) })));
      setInputs(readReportInputs(read));
    } catch (e) {
      setReadError(`Could not read the files: ${errorText(e)}`);
    } finally {
      setReading(false);
    }
  };

  const rows = React.useMemo(() => (inputs ? checkBeforeResume(inputs, limits) : []), [inputs, limits]);

  const saveLimits = async () => {
    if (!publishRules) return;
    const next = { maxDischargeMah: mahText.trim() ? Number(mahText) : NaN, minRestSeconds: restText.trim() ? Number(restText) : NaN };
    setSaved(false);
    const problem = resumeLimitsProblem(next);
    setSaveError(problem ?? '');
    if (problem) return;
    setSaving(true);
    try {
      // the newest rules, so that a version published meanwhile is not overwritten
      const latest = (await loadRules())[CHEMISTRY];
      if (!latest) throw new Error('No LFP rules are published yet. Publish them on the Group cells page first.');
      const text = withResumeLimits(latest.yaml_text, next);
      const check = parseRules(text);
      if (!check.rules) throw new Error(`The LFP rules would not be valid: ${check.errors[0]?.message ?? ''}`);
      await publishRules(CHEMISTRY, latest.file_name, text);
      setLimits(next);
      setSaved(true);
    } catch (e) {
      setSaveError(errorText(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex flex-col gap-6">
      <section className="genie-card">
        <h3 className="genie-card-title">Check before resume</h3>
        <p className="text-sm leading-[1.4] text-genie-text-secondary">
          When LFP tests stop, upload their reports here before you press resume. Nothing is graded or saved.
        </p>
        <label className="flex cursor-pointer flex-col items-center justify-center gap-1 rounded-genie-md border border-dashed border-genie-border-strong bg-genie-muted px-4 py-6 text-center text-sm leading-[1.4] text-genie-text-secondary transition-colors focus-within:border-genie-primary hover:border-genie-primary">
          <span className="font-medium text-genie-text">{reading ? 'Reading the reports…' : 'Upload the LFP reports (.xls, .xlsx, .csv)'}</span>
          <span>Select all stopped cells at once. If a cell already has two files, include both.</span>
          <input
            type="file"
            accept=".xls,.xlsx,.csv"
            multiple
            disabled={reading}
            className="hidden"
            onChange={(e) => {
              const files = Array.from(e.target.files ?? []);
              e.target.value = '';
              if (files.length) onFiles(files);
            }}
          />
        </label>
        <ErrorBox message={readError || null} />
        {rulesError && (
          <KindNotice title="The saved limits could not be loaded" next="Next: the check still works, with the standard limits shown below.">
            {rulesError}
          </KindNotice>
        )}
        <p className="text-xs leading-[1.4] text-genie-text-secondary">
          Full test again when the discharge (step 3) stopped at {limits.maxDischargeMah.toLocaleString('en-US')} mAh or more, or the rest after it (step 4) had less than {limits.minRestSeconds} seconds.
        </p>
      </section>

      {rows.length > 0 && (
        <section className="genie-card">
          <h3 className="genie-card-title">Result</h3>
          <div className="flex flex-wrap gap-2">
            {ORDER.map((v) => ({ v, n: rows.filter((r) => r.verdict === v).length }))
              .filter(({ n }) => n > 0)
              .map(({ v, n }) => (
                <span key={v} className={`genie-pill ${VERDICT[v].pill}`}>
                  {VERDICT[v].summary}: {n}
                </span>
              ))}
          </div>
          <div className="w-full overflow-x-auto">
            <table className="w-full min-w-[720px] text-left text-sm leading-[1.4]">
              <thead>
                <tr className="text-genie-text-secondary">
                  {['Cell', 'Decision', 'What to do', 'Stopped at', 'Why'].map((h) => (
                    <th key={h} className="py-2 pr-4 font-medium">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((r, k) => (
                  <tr key={k} className="border-t border-genie-border align-top text-genie-text">
                    <td className="whitespace-nowrap py-2 pr-4 font-medium">
                      {r.cellId}
                      {r.files.length > 1 && <span className="block text-xs font-normal text-genie-text-secondary">{r.files.length} files</span>}
                    </td>
                    <td className="py-2 pr-4">
                      <span className={`genie-pill whitespace-nowrap ${VERDICT[r.verdict].pill}`}>{VERDICT[r.verdict].label(r.step)}</span>
                    </td>
                    <td className="py-2 pr-4">{r.action}</td>
                    <td className="py-2 pr-4">{r.stoppedAt}</td>
                    <td className="py-2 text-genie-text-secondary">{r.reason}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {publishRules && !rulesError && (
        <section className="genie-card">
          <h3 className="genie-card-title">Set the limits (admin)</h3>
          <p className="text-sm leading-[1.4] text-genie-text-secondary">
            Saving publishes a new version of the LFP rules with these limits. The groups do not change.
          </p>
          <div className="flex flex-wrap items-end gap-4">
            <Field label="Highest discharge to resume (mAh)">
              <input type="number" min={1} value={mahText} onChange={(e) => { setMahText(e.target.value); setSaved(false); }} className="genie-field" />
            </Field>
            <Field label="Shortest rest to resume (seconds)">
              <input type="number" min={10} value={restText} onChange={(e) => { setRestText(e.target.value); setSaved(false); }} className="genie-field" />
            </Field>
            <button type="button" onClick={saveLimits} disabled={saving} className="genie-btn-secondary">
              {saving ? 'Saving…' : 'Save limits'}
            </button>
          </div>
          {saved && <p role="status" className="text-sm text-genie-success-fg">Limits saved.</p>}
          <ErrorBox message={saveError || null} />
        </section>
      )}
    </div>
  );
}
