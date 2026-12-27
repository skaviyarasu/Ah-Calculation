/**
 * KAN-246: Pack balancing, a separate page in Pack manufacturing (the Job Optimizer is not changed).
 * The operator enters the values written on each cell (Ah, voltage, IR); the page numbers the cells and places
 * them so every series group has the same Ah and the same group resistance, and the cells inside a group are close
 * in IR. Nothing is saved to the database; the draft stays on this computer.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { balancePack, balanceProblem, layoutCsv, parseCells } from '../../lib/cellMatching/groupBalance.ts';
import type { BalanceSummary } from '../../lib/cellMatching/groupBalance.ts';
import { ErrorBox, Field, KindNotice, field } from '../vehicleService/ui.tsx';

const DRAFT_KEY = 'genie.packBalancing.draft';

interface Draft {
  s: string;
  p: string;
  tol: string;
  ir: string;
  text: string;
}
const EMPTY: Draft = { s: '16', p: '4', tol: '20', ir: '1.0', text: '' };

function loadDraft(): Draft {
  try {
    return { ...EMPTY, ...(JSON.parse(localStorage.getItem(DRAFT_KEY) ?? '{}') as Partial<Draft>) };
  } catch {
    return EMPTY;
  }
}

const ah = (mah: number) => `${(mah / 1000).toFixed(3)} Ah`;
const mohm = (x: number | null) => (x === null ? '—' : `${x.toFixed(2)} mΩ`);

/** `initial` and `balanceNow` are for the screen check (tools/ui-audit) only. */
export default function PackBalancing({ initial, balanceNow }: { initial?: Partial<Draft>; balanceNow?: boolean } = {}) {
  const [draft, setDraft] = useState<Draft>(() => (initial ? { ...EMPTY, ...initial } : loadDraft()));
  const [result, setResult] = useState<BalanceSummary | null>(() => {
    if (!balanceNow || !initial) return null;
    const d = { ...EMPTY, ...initial };
    return balancePack(parseCells(d.text).cells, Number(d.s), Number(d.p), { toleranceMah: Number(d.tol), irSpreadMohm: Number(d.ir) });
  });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (patch: Partial<Draft>) => {
    setDraft((d) => ({ ...d, ...patch }));
    setResult(null);
  };
  useEffect(() => {
    try {
      localStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
    } catch {
      /* private mode: no draft */
    }
  }, [draft]);

  const parsed = useMemo(() => parseCells(draft.text), [draft.text]);
  const s = Number(draft.s);
  const p = Number(draft.p);
  const problem = parsed.errors.length ? `Fix line ${parsed.errors[0].line}: ${parsed.errors[0].text}` : balanceProblem(parsed.cells, s, p);

  const run = () => {
    setError(null);
    setBusy(true);
    // let the button show "Balancing…" before the work starts
    setTimeout(() => {
      try {
        setResult(balancePack(parsed.cells, s, p, { toleranceMah: Number(draft.tol) || 20, irSpreadMohm: Number(draft.ir) || 1 }));
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
      } finally {
        setBusy(false);
      }
    }, 20);
  };

  const download = () => {
    if (!result) return;
    const blob = new Blob([layoutCsv(result)], { type: 'text/csv' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `pack-balancing-${s}S${p}P-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <div className="flex flex-col gap-4">
      <section className="genie-card">
        <h3 className="genie-card-title">Pack</h3>
        <p className="text-sm text-genie-text-secondary">
          Every series group should give the same: the same Ah, so all groups reach cut-off together, and the same resistance, so they drop the same voltage under load. Inside a
          group the cells should be close in IR, so they share the current evenly.
        </p>
        <div className="flex flex-wrap gap-4">
          <Field label="Series (S)" className="basis-28">
            <input className={field} inputMode="numeric" value={draft.s} onChange={(e) => set({ s: e.target.value })} />
          </Field>
          <Field label="Parallel (P)" className="basis-28">
            <input className={field} inputMode="numeric" value={draft.p} onChange={(e) => set({ p: e.target.value })} />
          </Field>
          <Field label="Ah gap between groups, at most (mAh)" className="basis-64">
            <input className={field} inputMode="decimal" value={draft.tol} onChange={(e) => set({ tol: e.target.value })} />
          </Field>
          <Field label="IR gap inside a group, at most (mΩ)" className="basis-64">
            <input className={field} inputMode="decimal" value={draft.ir} onChange={(e) => set({ ir: e.target.value })} />
          </Field>
        </div>
      </section>

      <section className="genie-card">
        <h3 className="genie-card-title">Cells</h3>
        <p className="text-sm text-genie-text-secondary">
          One cell per line, as written on the cell: Ah, voltage, IR. Paste from Excel or type, e.g. <span className="font-mono">15.12 3.312 4.6</span>. A label first is allowed
          (e.g. <span className="font-mono">0-5-12 15.12 3.312 4.6</span>). Ah or mAh, V or mV, IR in mΩ. Write the number the page gives on each cell.
        </p>
        <Field label={`Cells (${parsed.cells.length} read${s > 0 && p > 0 ? `, ${s * p} needed` : ''})`} className="basis-full">
          <textarea className={`${field} h-48 font-mono`} value={draft.text} onChange={(e) => set({ text: e.target.value })} spellCheck={false} />
        </Field>
        {parsed.errors.length > 0 && (
          <ul className="text-sm text-genie-danger-fg">
            {parsed.errors.slice(0, 5).map((e) => (
              <li key={e.line}>
                Line {e.line}: {e.text}
              </li>
            ))}
            {parsed.errors.length > 5 && <li>… and {parsed.errors.length - 5} more lines.</li>}
          </ul>
        )}
        {parsed.cells.length > 0 && (
          <details>
            <summary className="cursor-pointer text-sm">Cell numbers ({parsed.cells.length})</summary>
            <div className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 text-sm md:grid-cols-4">
              {parsed.cells.map((c) => (
                <span key={c.no}>
                  <span className="font-semibold">#{c.no}</span> {c.label && `${c.label} · `}
                  {ah(c.mah)}
                  {c.mohm !== null ? ` · ${c.mohm} mΩ` : ''}
                </span>
              ))}
            </div>
          </details>
        )}
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" className="genie-btn-primary" disabled={Boolean(problem) || busy} onClick={run}>
            {busy ? 'Balancing…' : 'Balance the pack'}
          </button>
          {problem && <span className="text-sm text-genie-text-secondary">{problem}</span>}
        </div>
      </section>

      <ErrorBox message={error} />
      {result && <Result result={result} onDownload={download} />}
    </div>
  );
}

function Result({ result, onDownload }: { result: BalanceSummary; onDownload: () => void }) {
  const p = result.groups[0]?.cells.length ?? 0;
  const maxR = Math.max(...result.groups.map((g) => g.mohm ?? 0));
  const minR = Math.min(...result.groups.map((g) => g.mohm ?? 0));
  const allOk = result.ahOk && result.irOk !== false;
  return (
    <>
      {allOk ? (
        <section className="genie-card border-genie-success-border">
          <h3 className="genie-card-title">Balanced</h3>
          <Checks result={result} />
        </section>
      ) : (
        <KindNotice title="Not fully balanced with these cells" next="Next: add more cells to choose from, or replace the cells shown in red, then balance again.">
          <Checks result={result} />
        </KindNotice>
      )}
      <section className="genie-card">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="genie-card-title">Where each cell goes</h3>
          <button type="button" className="genie-btn-secondary" onClick={onDownload}>
            Download (CSV)
          </button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm">
            <thead>
              <tr className="text-left text-xs text-genie-text-secondary">
                <th className="py-2 pr-3">Group</th>
                {Array.from({ length: p }, (_, i) => (
                  <th key={i} className="py-2 pr-3">
                    P{i + 1}
                  </th>
                ))}
                <th className="py-2 pr-3">Group Ah</th>
                <th className="py-2 pr-3">Group resistance</th>
                <th className="py-2 pr-3">IR gap inside</th>
                {result.vSpread !== null && <th className="py-2 pr-3">Avg voltage</th>}
              </tr>
            </thead>
            <tbody>
              {result.groups.map((g) => {
                const irBad = g.irSpread !== null && g.irSpread > result.irSpreadMohm + 1e-9;
                return (
                  <tr key={g.s} className="border-t border-genie-border">
                    <td className="py-2 pr-3 font-semibold">S{g.s}</td>
                    {g.cells.map((c) => (
                      <td key={c.no} className="py-2 pr-3">
                        <span className="font-semibold">#{c.no}</span>
                        <span className="block text-xs text-genie-text-secondary">
                          {c.label && `${c.label} · `}
                          {ah(c.mah)}
                          {c.mohm !== null ? ` · ${c.mohm} mΩ` : ''}
                        </span>
                      </td>
                    ))}
                    <td className="py-2 pr-3">{ah(g.mah)}</td>
                    <td className={`py-2 pr-3 ${g.mohm !== null && maxR > minR && (g.mohm === maxR || g.mohm === minR) ? 'font-semibold' : ''}`}>{g.mohm === null ? '—' : `${g.mohm.toFixed(3)} mΩ`}</td>
                    <td className={`py-2 pr-3 ${irBad ? 'font-semibold text-genie-danger-fg' : ''}`}>{mohm(g.irSpread)}</td>
                    {result.vSpread !== null && <td className="py-2 pr-3">{g.mv === null ? '—' : `${Math.round(g.mv)} mV`}</td>}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {result.spares.length > 0 && (
          <p className="text-sm">
            <span className="font-semibold">Spare cells ({result.spares.length}), not in this pack:</span> {result.spares.map((c) => `#${c.no}`).join(', ')}
          </p>
        )}
      </section>
    </>
  );
}

function Checks({ result }: { result: BalanceSummary }) {
  return (
    <ul className="flex flex-col gap-1 text-sm">
      <li className={result.ahOk ? '' : 'font-semibold text-genie-danger-fg'}>
        Ah gap between groups: {result.ahSpread.toFixed(0)} mAh (at most {result.toleranceMah} mAh) {result.ahOk ? '✓' : '✗'}
      </li>
      {result.rSpreadMicro !== null && <li>Resistance gap between groups: {result.rSpreadMicro.toFixed(0)} µΩ (as small as the cells allow)</li>}
      {result.worstIrSpread !== null && (
        <li className={result.irOk ? '' : 'font-semibold text-genie-danger-fg'}>
          Widest IR gap inside a group: {result.worstIrSpread.toFixed(2)} mΩ (at most {result.irSpreadMohm} mΩ) {result.irOk ? '✓' : '✗'}
        </li>
      )}
      {result.vSpread !== null && <li>Average voltage gap between groups: {result.vSpread.toFixed(0)} mV</li>}
      {result.irRange !== null && result.irRange > result.irSpreadMohm + 1e-9 && (
        <li className="text-genie-warning-fg">
          These cells span {result.irRange.toFixed(2)} mΩ of IR, more than the {result.irSpreadMohm} mΩ allowed inside a group. Then some groups get low-IR cells and others
          high-IR cells, so the groups cannot have the same resistance. Use cells of one resistance band for one pack.
        </li>
      )}
    </ul>
  );
}
