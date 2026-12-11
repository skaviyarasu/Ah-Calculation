import React, { useEffect, useState } from 'react';
import type { Handover, JobCardBundle, QualityCheckInput, Technician, TestResult, VehicleServiceAccess, VehicleServiceApi } from '../../lib/vehicleService/index.ts';
import { HANDOVER_QUESTIONS, TEST_RESULT_LABEL, eligibleCheckers, firstTimeRight, itemPasses, qualityCheckBlocker } from '../../lib/vehicleService/index.ts';
import { Field, field, formatDateTime } from './ui.tsx';

type Run = (action: () => Promise<unknown>) => Promise<boolean>;

const PASS = 'border-genie-success-border bg-genie-success-bg text-genie-success-fg';
const FAIL = 'border-[rgba(211,47,47,0.4)] bg-[#fdecec] text-genie-danger-fg';

/** Final quality check (KAN-101): record a check, and the history of checks. */
export function QualityCheckTab({
  bundle,
  access,
  busy,
  run,
  api,
  technicians,
}: {
  bundle: JobCardBundle;
  access: VehicleServiceAccess;
  busy: boolean;
  run: Run;
  api: VehicleServiceApi;
  technicians: Technician[];
}) {
  const approved = bundle.problems.filter((p) => p.approval === 'approved');
  const blank = () => Object.fromEntries(approved.map((p) => [p.id, { fixed: p.status === 'fixed', test: 'not_tested' as TestResult, note: '' }]));
  const [rows, setRows] = useState<Record<string, { fixed: boolean; test: TestResult; note: string }>>(blank);
  const [checker, setChecker] = useState('');
  const [note, setNote] = useState('');
  const [result, setResult] = useState<boolean | null>(null);
  const statusKey = approved.map((p) => `${p.id}:${p.status}`).join(',');
  useEffect(() => {
    setRows(blank());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [statusKey]);

  const blocker = access.canManageJobCards ? qualityCheckBlocker(bundle) : 'Only a service advisor records the quality check.';
  const checkers = eligibleCheckers(technicians, bundle.problems, bundle.stageLogs);
  const name = (id: string) => technicians.find((t) => t.id === id)?.name ?? 'Technician';
  const problemName = (id: string) => bundle.problems.find((p) => p.id === id)?.description ?? 'Problem';
  const ftr = firstTimeRight(bundle.qualityChecks);
  const missingNote = approved.find((p) => {
    const r = rows[p.id];
    return r && !itemPasses(p.status, r.fixed, r.test) && !r.note.trim();
  });
  const why = !checker ? 'Pick the checker' : missingNote ? `Note what is wrong with “${missingNote.description}”` : null;

  const save = async () => {
    const items: QualityCheckInput[] = approved.map((p) => ({ problem_id: p.id, fixed: rows[p.id].fixed, test_result: rows[p.id].test, note: rows[p.id].note.trim() || null }));
    let passed: boolean | null = null;
    const ok = await run(async () => {
      passed = await api.recordQualityCheck(bundle.card.id, checker, items, note);
    });
    if (ok) {
      setResult(passed);
      setNote('');
    }
  };

  return (
    <section className="genie-card">
      <div className="flex flex-wrap items-center gap-3">
        <h3 className="genie-card-title">Final quality check</h3>
        {ftr !== null && <span className={`genie-pill ${ftr ? PASS : FAIL}`}>{ftr ? 'First time right' : 'Not right first time'}</span>}
      </div>
      <p className="text-xs text-genie-text-secondary">
        Before the job card is completed, someone who did not work on the job confirms each approved problem, with a road or function test where it applies. A failed
        check reopens the problem for rework; check again when it is fixed.
      </p>

      {result !== null && (
        <p className={`rounded-genie-md border px-4 py-2 text-sm ${result ? PASS : FAIL}`}>
          {result ? 'Check passed. The job card can be marked completed.' : 'Check failed. The failing problems are open again for rework.'}
        </p>
      )}

      {blocker ? (
        <p className="text-sm text-genie-text-secondary">{blocker}</p>
      ) : (
        <div className="flex flex-col gap-3">
          <div className="w-full overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="text-genie-text-secondary">
                  {['Problem', 'Recorded', 'Fixed?', 'Test', 'Note'].map((h) => (
                    <th key={h} className="py-1 pr-4 font-medium">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {approved.map((p) => {
                  const r = rows[p.id];
                  if (!r) return null;
                  const ok = itemPasses(p.status, r.fixed, r.test);
                  const set = (over: Partial<typeof r>) => setRows({ ...rows, [p.id]: { ...r, ...over } });
                  return (
                    <tr key={p.id} className="border-t border-genie-border align-top">
                      <td className="py-2 pr-4">
                        {p.description}
                        {!ok && <span className="block text-xs text-genie-danger-fg">fails: reopens for rework</span>}
                      </td>
                      <td className="py-2 pr-4 text-genie-text-secondary">{p.status === 'fixed' ? 'Fixed' : 'Not fixed'}</td>
                      <td className="py-2 pr-4">
                        <select className={field} value={r.fixed ? 'yes' : 'no'} disabled={busy} onChange={(e) => set({ fixed: e.target.value === 'yes' })}>
                          <option value="yes">Fixed</option>
                          <option value="no">Not fixed</option>
                        </select>
                      </td>
                      <td className="py-2 pr-4">
                        <select className={field} value={r.test} disabled={busy} onChange={(e) => set({ test: e.target.value as TestResult })}>
                          {(Object.keys(TEST_RESULT_LABEL) as TestResult[]).map((t) => (
                            <option key={t} value={t}>
                              {TEST_RESULT_LABEL[t]}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-2 pr-4">
                        <input className={field} value={r.note} disabled={busy} placeholder={ok ? 'Optional' : 'What is wrong (required)'} onChange={(e) => set({ note: e.target.value })} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="flex flex-wrap items-end gap-4">
            <Field label="Checked by" className="basis-56">
              <select className={field} value={checker} disabled={busy} onChange={(e) => setChecker(e.target.value)}>
                <option value="">— Choose —</option>
                {checkers.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Note (optional)" className="min-w-[240px] flex-1">
              <input className={field} value={note} disabled={busy} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Road test 5 km" />
            </Field>
            <button type="button" className="genie-btn-primary" disabled={busy || why !== null} title={why ?? ''} onClick={save}>
              Record check
            </button>
          </div>
          {checkers.length === 0 && (
            <p className="text-xs text-genie-warning-fg">Every active technician worked on this job; add or activate another technician to check it.</p>
          )}
        </div>
      )}

      {bundle.qualityChecks.length > 0 && (
        <div className="flex flex-col gap-2">
          <p className="text-sm font-medium text-genie-text">Checks</p>
          {[...bundle.qualityChecks].reverse().map((c) => (
            <div key={c.id} className="rounded-genie-md border border-genie-border px-3 py-2 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <span className={`genie-pill ${c.passed ? PASS : FAIL}`}>{c.passed ? 'Passed' : 'Failed'}</span>
                <span className="text-genie-text-secondary">
                  {formatDateTime(c.checked_at)} · {name(c.checker_id)}
                  {c.note && ` · ${c.note}`}
                </span>
              </div>
              <ul className="mt-1 text-xs text-genie-text-secondary">
                {c.items.map((i) => (
                  <li key={i.id} className={i.passed ? '' : 'text-genie-danger-fg'}>
                    {problemName(i.problem_id)}: {i.fixed ? 'fixed' : 'not fixed'}, {TEST_RESULT_LABEL[i.test_result].toLowerCase()}
                    {i.note && ` — ${i.note}`}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

export type HandoverDraft = Pick<Handover, 'work_explained' | 'old_parts_shown' | 'advice_given'> & { note: string };

export const emptyHandover = (): HandoverDraft => ({ work_explained: true, old_parts_shown: true, advice_given: true, note: '' });

export const handoverError = (h: HandoverDraft): string | null =>
  !(h.work_explained && h.old_parts_shown && h.advice_given) && !h.note.trim() ? 'Note why, for each handover question answered no.' : null;

/** Handover questions asked when the delivery is recorded (KAN-101). */
export function HandoverFields({ value, onChange, disabled }: { value: HandoverDraft; onChange: (h: HandoverDraft) => void; disabled: boolean }) {
  return (
    <div className="flex w-full flex-col gap-2">
      <p className="text-sm font-medium text-genie-text">Handover</p>
      <div className="flex flex-wrap gap-4">
        {HANDOVER_QUESTIONS.map((q) => (
          <Field key={q.key} label={q.label} className="basis-56">
            <select className={field} value={value[q.key] ? 'yes' : 'no'} disabled={disabled} onChange={(e) => onChange({ ...value, [q.key]: e.target.value === 'yes' })}>
              <option value="yes">Yes</option>
              <option value="no">No</option>
            </select>
          </Field>
        ))}
        <Field label="Note (required for a no)" className="min-w-[240px] flex-1">
          <input className={field} value={value.note} disabled={disabled} onChange={(e) => onChange({ ...value, note: e.target.value })} />
        </Field>
      </div>
    </div>
  );
}

export function HandoverSummary({ handover }: { handover: Handover }) {
  return (
    <p className="text-xs text-genie-text-secondary">
      Handover {formatDateTime(handover.recorded_at)}:{' '}
      {HANDOVER_QUESTIONS.map((q) => `${q.label.split(' (')[0].toLowerCase()} ${handover[q.key] ? 'yes' : 'no'}`).join(' · ')}
      {handover.note && ` · ${handover.note}`}
    </p>
  );
}
