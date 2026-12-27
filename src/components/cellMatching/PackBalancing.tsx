/**
 * KAN-246: Pack balancing, a separate page in Pack manufacturing, worked like the Job Optimizer with the IR added
 * (owner, 27 Dec 2026). The operator types each cell's Ah (mAh), voltage (V) and IR (mOhm) into the S x P grid,
 * then applies the suggested swap or iterates until no swap helps. The Job Optimizer is not changed.
 * Nothing is saved to the database; the draft stays on this computer.
 */
import React, { useEffect, useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import { applySwap, bestSwap, demoGrid, emptyGrid, iterate, packStat, resizeGrid, tableRows } from '../../lib/cellMatching/groupBalance.ts';
import type { Grid, GridCell } from '../../lib/cellMatching/groupBalance.ts';
import { ConfirmButton, Field, KindNotice, field } from '../vehicleService/ui.tsx';

const DRAFT_KEY = 'genie.packBalancing.draft.v2';
const today = () => new Date().toISOString().slice(0, 10);

export interface Draft {
  customer: string;
  jobCard: string;
  date: string;
  spec: string;
  s: number;
  p: number;
  tol: number;
  irGap: number;
  grid: Grid;
}
const fresh = (): Draft => ({ customer: '', jobCard: '', date: today(), spec: '', s: 16, p: 4, tol: 20, irGap: 1, grid: emptyGrid(16, 4) });

function loadDraft(): Draft {
  try {
    const d = JSON.parse(localStorage.getItem(DRAFT_KEY) ?? 'null') as Draft | null;
    if (d && Array.isArray(d.grid)) return { ...fresh(), ...d, grid: resizeGrid(d.grid, d.s, d.p) };
  } catch {
    /* no draft */
  }
  return fresh();
}

const num = (text: string): number | null => {
  const n = Number(text.trim().replace(',', '.'));
  return text.trim() === '' || !Number.isFinite(n) ? null : n;
};
const show = (x: number | null | undefined, dp: number) => (x === null || x === undefined ? '—' : x.toFixed(dp));

/** `initial` is for the screen check (tools/ui-audit) only. */
export default function PackBalancing({ initial }: { initial?: Partial<Draft> } = {}) {
  const [d, setD] = useState<Draft>(() => (initial ? { ...fresh(), ...initial } : loadDraft()));
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const set = (patch: Partial<Draft>) => setD((x) => ({ ...x, ...patch }));
  useEffect(() => {
    if (initial) return;
    try {
      localStorage.setItem(DRAFT_KEY, JSON.stringify(d));
    } catch {
      /* private mode: no draft */
    }
  }, [d, initial]);

  const opts = useMemo(() => ({ toleranceMah: d.tol, irGapMohm: d.irGap }), [d.tol, d.irGap]);
  const stat = useMemo(() => packStat(d.grid, opts), [d.grid, opts]);
  const suggestion = useMemo(() => bestSwap(d.grid, opts), [d.grid, opts]);

  const setSize = (s: number, p: number) => set({ s, p, grid: resizeGrid(d.grid, s, p) });
  const setCell = (i: number, j: number, key: keyof GridCell, text: string) =>
    setD((x) => ({ ...x, grid: x.grid.map((row, a) => (a !== i ? row : row.map((c, b) => (b !== j ? c : { ...c, [key]: num(text) })))) }));

  const runIterate = () => {
    setBusy(true);
    setMessage(null);
    setTimeout(() => {
      const r = iterate(d.grid, opts);
      setD((x) => ({ ...x, grid: r.grid }));
      setMessage(r.swaps ? `${r.swaps} swaps made. Move the cells as the table now shows.` : 'No swap helps: the pack is as even as these cells allow.');
      setBusy(false);
    }, 20);
  };

  const meta = () => ({ Customer: d.customer, 'Job card #': d.jobCard, Date: d.date, 'Battery spec': d.spec, Pack: `${d.s}S${d.p}P` });
  const fileName = (ext: string) => `Pack_balancing_${d.jobCard || 'Job'}_${d.s}Sx${d.p}P.${ext}`;
  const download = (blob: Blob, name: string) => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 0);
  };
  const asText = (sep: string) =>
    tableRows(d.grid, stat, meta())
      .map((r) => r.map((x) => (sep === ',' && /[",\n]/.test(String(x)) ? `"${String(x).replace(/"/g, '""')}"` : String(x))).join(sep))
      .join('\n');
  const copy = (sep: string, label: string) => {
    if (!navigator.clipboard) return setMessage('Copy does not work here; use Export instead.');
    navigator.clipboard.writeText(asText(sep)).then(
      () => setMessage(`Table copied as ${label}.`),
      () => setMessage('Copy does not work here; use Export instead.'),
    );
  };
  const exportCsv = () => download(new Blob([asText(',')], { type: 'text/csv;charset=utf-8' }), fileName('csv'));
  const exportXlsx = () => {
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(tableRows(d.grid, stat, meta())), 'Report');
    const out = XLSX.write(wb, { type: 'array', bookType: 'xlsx' });
    download(new Blob([out], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), fileName('xlsx'));
  };

  const ring = (i: number, j: number) => {
    if (!suggestion) return '';
    if (suggestion.a[0] === i && suggestion.a[1] === j) return 'ring-2 ring-genie-warning-fg';
    if (suggestion.b[0] === i && suggestion.b[1] === j) return 'ring-2 ring-genie-primary';
    return '';
  };

  return (
    <div className="flex flex-col gap-4">
      <section className="genie-card">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="genie-card-title">Pack balancing · Ah, voltage and IR</h3>
            <p className="text-sm text-genie-text-secondary">
              Like the Job Optimizer, with the IR of each cell added. Every series group should have the same Ah and the same resistance, and the cells inside a group close IR.
            </p>
          </div>
          <ConfirmButton question="Clear this job and start a new one?" confirmLabel="Start new job" onConfirm={() => setD(fresh())}>
            New job
          </ConfirmButton>
        </div>
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          <Field label="Customer name" className="">
            <input className={field} value={d.customer} onChange={(e) => set({ customer: e.target.value })} />
          </Field>
          <Field label="Job card #" className="">
            <input className={field} value={d.jobCard} onChange={(e) => set({ jobCard: e.target.value })} />
          </Field>
          <Field label="Date" className="">
            <input className={field} type="date" value={d.date} onChange={(e) => set({ date: e.target.value })} />
          </Field>
          <Field label="Battery specification" className="">
            <input className={field} value={d.spec} placeholder="e.g. 51.2V 60Ah LFP" onChange={(e) => set({ spec: e.target.value })} />
          </Field>
        </div>
      </section>

      <section className="genie-card">
        <div className="grid gap-4 md:grid-cols-4">
          <Field label="Series (S)" className="">
            <input className={field} type="number" min={1} value={d.s} onChange={(e) => setSize(Math.max(1, Number(e.target.value) || 1), d.p)} />
          </Field>
          <Field label="Parallel (P)" className="">
            <input className={field} type="number" min={1} value={d.p} onChange={(e) => setSize(d.s, Math.max(1, Number(e.target.value) || 1))} />
          </Field>
          <Field label="Tolerance (mAh)" className="">
            <input className={field} type="number" min={0} value={d.tol} onChange={(e) => set({ tol: Number(e.target.value) || 0 })} />
          </Field>
          <Field label="IR gap inside a group (mΩ)" className="">
            <input className={field} type="number" min={0} step="0.1" value={d.irGap} onChange={(e) => set({ irGap: Number(e.target.value) || 0 })} />
          </Field>
        </div>

        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          <Metric label="AH spread" value={`${show(stat.ahSpread, 0)} mAh`} bad={stat.ahOk === false} />
          <Metric label="Row extremes" value={`Max S${stat.rMax + 1} · Min S${stat.rMin + 1}`} />
          <Metric label="Avg V (max | min)" value={`${show(stat.rows[stat.rMax]?.avgV, 3)} | ${show(stat.rows[stat.rMin]?.avgV, 3)}`} />
          <Metric label="Voltage difference" value={`${show(stat.vDiff, 3)} V`} />
          <Metric
            label="Group resistance gap"
            value={stat.rSpreadMicro === null ? '— (enter IR for every cell)' : `${stat.rSpreadMicro.toFixed(0)} µΩ · high S${stat.rHigh + 1} · low S${stat.rLow + 1}`}
          />
          <Metric label="Widest IR gap inside a group" value={stat.worstIrGap === null ? '—' : `${stat.worstIrGap.toFixed(2)} mΩ · S${stat.worstIrRow + 1}`} bad={stat.irOk === false} />
        </div>

        {stat.irRange !== null && stat.irRange > d.irGap + 1e-9 && stat.irOk === false && !suggestion && (
          <KindNotice title={`These cells span ${stat.irRange.toFixed(2)} mΩ of IR, more than the ${d.irGap} mΩ allowed inside a group`}>
            Some groups then get low-IR cells and others high-IR cells, so the groups cannot all have the same resistance. Use cells of one resistance band for one pack.
          </KindNotice>
        )}

        <div className="rounded-genie-md border border-genie-border px-4 py-4">
          {suggestion ? (
            <div className="flex flex-col gap-2">
              <p className="text-sm font-semibold">Suggested swap</p>
              <p className="text-sm">
                Swap <b>S{suggestion.a[0] + 1}:P{suggestion.a[1] + 1}</b> with <b>S{suggestion.b[0] + 1}:P{suggestion.b[1] + 1}</b>.
              </p>
              <p className="text-xs text-genie-text-secondary">
                After: AH spread {show(suggestion.after.ahSpread, 0)} mAh (now {show(suggestion.before.ahSpread, 0)})
                {suggestion.after.rSpreadMicro !== null && ` · group resistance gap ${suggestion.after.rSpreadMicro.toFixed(0)} µΩ (now ${show(suggestion.before.rSpreadMicro, 0)})`}
                {suggestion.after.worstIrGap !== null && ` · widest IR gap ${suggestion.after.worstIrGap.toFixed(2)} mΩ (now ${show(suggestion.before.worstIrGap, 2)})`}
              </p>
              <div className="flex flex-wrap gap-2">
                <button type="button" className="genie-btn-primary" disabled={busy} onClick={() => set({ grid: applySwap(d.grid, suggestion) })}>
                  Apply suggested swap
                </button>
                <button type="button" className="genie-btn-secondary" disabled={busy} onClick={runIterate}>
                  {busy ? 'Working…' : 'Iterate to balance'}
                </button>
              </div>
            </div>
          ) : (
            <p className="text-sm text-genie-text-secondary">
              {stat.filled === 0
                ? 'Enter the Ah, voltage and IR of every cell to get swap suggestions.'
                : stat.ahSpread === null
                  ? 'Enter the Ah of every cell to get swap suggestions.'
                  : 'No swap helps: the pack is as even as these cells allow.'}
            </p>
          )}
          {message && <p className="mt-2 text-sm">{message}</p>}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-genie-text-secondary">
          <p>Enter Ah (mAh), V and IR (mΩ) of each cell directly in the matrix, as written on the cell.</p>
          <button type="button" className="genie-btn-secondary" onClick={() => set({ grid: demoGrid(d.s, d.p) })}>
            Generate demo data
          </button>
        </div>
      </section>

      <section className="genie-card">
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" className="genie-btn-secondary" onClick={() => copy('\t', 'TSV')}>
            Copy table TSV
          </button>
          <button type="button" className="genie-btn-secondary" onClick={() => copy(',', 'CSV')}>
            Copy table CSV
          </button>
          <button type="button" className="genie-btn-secondary" onClick={exportCsv}>
            Export table CSV
          </button>
          <button type="button" className="genie-btn-secondary" onClick={exportXlsx}>
            Export table Excel
          </button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs text-genie-text-secondary">
                <th className="px-2 py-2">Series\Parallel</th>
                {Array.from({ length: d.p }, (_, j) => (
                  <th key={j} className="px-2 py-2">
                    P{j + 1}
                  </th>
                ))}
                <th className="px-2 py-2">Total AH</th>
                <th className="px-2 py-2">Avg V</th>
                <th className="px-2 py-2">Total V</th>
                <th className="px-2 py-2">Group R (mΩ)</th>
                <th className="px-2 py-2">IR gap (mΩ)</th>
              </tr>
            </thead>
            <tbody>
              {d.grid.map((row, i) => {
                const r = stat.rows[i];
                const bg = stat.ahSpread !== null && stat.ahSpread > 0 ? (i === stat.rMax ? 'bg-genie-warning-bg' : i === stat.rMin ? 'bg-genie-success-bg' : '') : '';
                const irBad = r.irGap !== null && stat.hasIr && r.irGap > d.irGap + 1e-9;
                return (
                  <tr key={i} className={`border-t border-genie-border ${bg}`}>
                    <td className="px-2 py-2 font-semibold">S{i + 1}</td>
                    {row.map((c, j) => (
                      <td key={j} className="px-1 py-2 align-top">
                        <CellInputs cell={c} ring={ring(i, j)} onChange={(k, t) => setCell(i, j, k, t)} label={`S${i + 1} P${j + 1}`} />
                      </td>
                    ))}
                    <td className="px-2 py-2 font-semibold">{r.totalAh === null ? '—' : Math.round(r.totalAh)}</td>
                    <td className="px-2 py-2">{show(r.avgV, 3)}</td>
                    <td className="px-2 py-2">{show(r.totalV, 3)}</td>
                    <td className={`px-2 py-2 ${stat.hasIr && stat.rHigh !== stat.rLow && (i === stat.rHigh || i === stat.rLow) ? 'font-semibold' : ''}`}>{show(r.groupR, 3)}</td>
                    <td className={`px-2 py-2 ${irBad ? 'font-semibold text-genie-danger-fg' : ''}`}>{show(r.irGap, 2)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="text-xs text-genie-text-secondary">
          Amber row = most Ah, green row = least Ah. The suggested swap is ringed: amber = the first cell, navy = the cell to swap it with. IR gap in red = above the allowed gap.
        </p>
      </section>
    </div>
  );
}

function Metric({ label, value, bad }: { label: string; value: string; bad?: boolean }) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-genie-md border border-genie-border px-4 py-3">
      <span className="text-xs text-genie-text-secondary">{label}</span>
      <span className={`text-sm font-semibold ${bad ? 'text-genie-danger-fg' : ''}`}>{value}</span>
    </div>
  );
}

/** The three readings of one cell. */
function CellInputs({ cell, ring, onChange, label }: { cell: GridCell; ring: string; onChange: (k: keyof GridCell, text: string) => void; label: string }) {
  const box = `${field} min-w-[84px] px-2 py-1 text-sm ${ring}`;
  const one = (k: keyof GridCell, name: string, step: string) => (
    <label className="block">
      <span className="text-xs text-genie-text-secondary">{name}</span>
      <input aria-label={`${label} ${name}`} className={box} type="number" step={step} inputMode="decimal" value={cell[k] ?? ''} onChange={(e) => onChange(k, e.target.value)} />
    </label>
  );
  return (
    <div className="flex flex-col gap-1">
      {one('ah', 'AH', '1')}
      {one('v', 'V', 'any')}
      {one('ir', 'IR', 'any')}
    </div>
  );
}
