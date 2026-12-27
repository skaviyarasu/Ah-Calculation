/**
 * KAN-246: Pack balancing, a separate page in Pack manufacturing, worked like the Job Optimizer with the IR added
 * (owner, 27 Dec 2026). The operator types each cell's Ah (mAh), voltage (V) and IR (mOhm) into the S x P grid,
 * then applies the suggested swap or iterates until no swap helps. The Job Optimizer is not changed.
 * Nothing is saved to the database; the draft stays on this computer.
 */
import React, { useEffect, useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import { DEFAULT_IR_TOLERANCE, applySwap, bestSwap, changes, demoGrid, emptyGrid, iterate, packStat, resizeGrid, tableRows } from '../../lib/cellMatching/groupBalance.ts';
import type { Change, Grid, GridCell, PackStat } from '../../lib/cellMatching/groupBalance.ts';
import { ConfirmButton, Field, field } from '../vehicleService/ui.tsx';

const DRAFT_KEY = 'genie.packBalancing.draft.v3';
const today = () => new Date().toISOString().slice(0, 10);

export interface Draft {
  customer: string;
  jobCard: string;
  date: string;
  spec: string;
  s: number;
  p: number;
  tol: number;
  /** mOhm between the highest and lowest series average IR */
  irTol: number;
  grid: Grid;
}
const fresh = (): Draft => ({ customer: '', jobCard: '', date: today(), spec: '', s: 16, p: 4, tol: 20, irTol: DEFAULT_IR_TOLERANCE, grid: emptyGrid(16, 4) });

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

/** `initial` and `iterateOnOpen` are for the screen check (tools/ui-audit) only. */
export default function PackBalancing({ initial, iterateOnOpen }: { initial?: Partial<Draft>; iterateOnOpen?: boolean } = {}) {
  const [opened] = useState(() => {
    const start = initial ? { ...fresh(), ...initial } : loadDraft();
    if (!iterateOnOpen) return { start, run: null };
    const o = { toleranceMah: start.tol, irToleranceMohm: start.irTol };
    const r = iterate(start.grid, o);
    return { start: { ...start, grid: r.grid }, run: { before: packStat(start.grid, o), after: packStat(r.grid, o), swaps: r.swaps } };
  });
  const [d, setD] = useState<Draft>(opened.start);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  /** KAN-247: the last iterate run, before -> after */
  const [lastRun, setLastRun] = useState<{ before: PackStat; after: PackStat; swaps: number } | null>(opened.run);
  const set = (patch: Partial<Draft>) => setD((x) => ({ ...x, ...patch }));
  useEffect(() => {
    if (initial) return;
    try {
      localStorage.setItem(DRAFT_KEY, JSON.stringify(d));
    } catch {
      /* private mode: no draft */
    }
  }, [d, initial]);

  const opts = useMemo(() => ({ toleranceMah: d.tol, irToleranceMohm: d.irTol }), [d.tol, d.irTol]);
  const stat = useMemo(() => packStat(d.grid, opts), [d.grid, opts]);
  const suggestion = useMemo(() => bestSwap(d.grid, opts), [d.grid, opts]);

  const setSize = (s: number, p: number) => set({ s, p, grid: resizeGrid(d.grid, s, p) });
  const setCell = (i: number, j: number, key: keyof GridCell, text: string) => {
    setLastRun(null);
    setD((x) => ({ ...x, grid: x.grid.map((row, a) => (a !== i ? row : row.map((c, b) => (b !== j ? c : { ...c, [key]: num(text) })))) }));
  };

  const runIterate = () => {
    setBusy(true);
    setMessage(null);
    setTimeout(() => {
      const r = iterate(d.grid, opts);
      setLastRun(r.swaps ? { before: packStat(d.grid, opts), after: packStat(r.grid, opts), swaps: r.swaps } : null);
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
              Like the Job Optimizer, with the IR of each cell added. The swaps even the Ah and spread the IR across the series, so every series has the same Ah and the same
              average IR.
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
          <Field label="IR tolerance between series (mΩ)" className="">
            <input className={field} type="number" min={0} step="0.01" value={d.irTol} onChange={(e) => set({ irTol: Number(e.target.value) || 0 })} />
          </Field>
        </div>

        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
          <Metric label="AH spread" value={`${show(stat.ahSpread, 0)} mAh`} bad={stat.ahOk === false} />
          <Metric label="AH row extremes" value={`Max S${stat.rMax + 1} · Min S${stat.rMin + 1}`} />
          <Metric label="Avg V (max | min)" value={`${show(stat.rows[stat.rMax]?.avgV, 3)} | ${show(stat.rows[stat.rMin]?.avgV, 3)}`} />
          <Metric label="Voltage difference" value={`${show(stat.vDiff, 3)} V`} />
          <Metric label="IR difference (avg IR)" value={stat.irDiff === null ? '— (enter IR for every cell)' : `${stat.irDiff.toFixed(3)} mΩ`} bad={stat.irOk === false} />
          <Metric label="IR row extremes" value={stat.irDiff === null ? '—' : `Max S${stat.irMax + 1} · Min S${stat.irMin + 1}`} />
          <Metric
            label="Avg IR (max | min)"
            value={stat.irDiff === null ? '—' : `${show(stat.rows[stat.irMax]?.avgIr, 3)} | ${show(stat.rows[stat.irMin]?.avgIr, 3)} mΩ`}
          />
          <Metric label="Group resistance difference" value={stat.rSpreadMicro === null ? '—' : `${stat.rSpreadMicro.toFixed(0)} µΩ`} />
        </div>

        <div className="rounded-genie-md border border-genie-border px-4 py-4">
          {suggestion ? (
            <div className="flex flex-col gap-2">
              <p className="text-sm font-semibold">Suggested swap</p>
              <p className="text-sm">
                Swap <b>S{suggestion.a[0] + 1}:P{suggestion.a[1] + 1}</b> with <b>S{suggestion.b[0] + 1}:P{suggestion.b[1] + 1}</b>.
              </p>
              <ul className="text-sm">
                {[suggestion.a[0], suggestion.b[0]].map((row) => {
                  const was = suggestion.before.rows[row];
                  const now = suggestion.after.rows[row];
                  return (
                    <li key={row}>
                      S{row + 1}: Ah {show(was.totalAh, 0)} → <b>{show(now.totalAh, 0)}</b> mAh
                      {now.avgIr !== null && (
                        <>
                          {' '}
                          · avg IR {show(was.avgIr, 3)} → <b>{show(now.avgIr, 3)}</b> mΩ
                        </>
                      )}
                    </li>
                  );
                })}
              </ul>
              <ChangeTiles items={changes(suggestion.before, suggestion.after)} />
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  className="genie-btn-primary"
                  disabled={busy}
                  onClick={() => {
                    setLastRun(null);
                    setMessage(null);
                    set({ grid: applySwap(d.grid, suggestion) });
                  }}
                >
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
          {lastRun && (
            <div className="mt-3 flex flex-col gap-2 border-t border-genie-border pt-3">
              <p className="text-sm font-semibold">Iterate result: {lastRun.swaps} swaps, before → after</p>
              <ChangeTiles items={changes(lastRun.before, lastRun.after)} from="Before" />
            </div>
          )}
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
                <th className="px-2 py-2">Avg IR (mΩ)</th>
                <th className="px-2 py-2">Group R (mΩ)</th>
              </tr>
            </thead>
            <tbody>
              {d.grid.map((row, i) => {
                const r = stat.rows[i];
                const bg = stat.ahSpread !== null && stat.ahSpread > 0 ? (i === stat.rMax ? 'bg-genie-warning-bg' : i === stat.rMin ? 'bg-genie-success-bg' : '') : '';
                const irEdge = stat.irDiff !== null && stat.irDiff > 0 && (i === stat.irMax || i === stat.irMin);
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
                    <td className={`px-2 py-2 ${irEdge ? `font-semibold ${stat.irOk === false ? 'text-genie-danger-fg' : ''}` : ''}`}>
                      {show(r.avgIr, 3)}
                      {irEdge && <span className="block text-xs font-normal">{i === stat.irMax ? 'highest' : 'lowest'}</span>}
                    </td>
                    <td className="px-2 py-2">{show(r.groupR, 3)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="text-xs text-genie-text-secondary">
          Amber row = most Ah, green row = least Ah. The suggested swap is ringed: amber = the first cell, navy = the cell to swap it with. Avg IR marks the highest and lowest series; red = their difference is above the IR tolerance.
        </p>
      </section>
    </div>
  );
}

/** KAN-247: now, after and the improvement for each pack figure, like the Job Optimizer's Improvement / After Spread. */
function ChangeTiles({ items, from = 'Now' }: { items: Change[]; from?: string }) {
  return (
    <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
      {items.map((x) => {
        const better = x.improvement > 10 ** -(x.dp + 1);
        const worse = x.improvement < -(10 ** -(x.dp + 1));
        return (
          <div key={x.key} className="flex flex-col gap-1 rounded-genie-md border border-genie-border px-4 py-3">
            <span className="text-xs text-genie-text-secondary">{x.label}</span>
            <span className="text-sm">
              {from} {x.now.toFixed(x.dp)} → after{' '}
              <b className={x.withinAfter === false ? 'text-genie-danger-fg' : ''}>
                {x.after.toFixed(x.dp)} {x.unit}
              </b>
            </span>
            <span className={`text-sm font-semibold ${better ? 'text-genie-success-fg' : worse ? 'text-genie-danger-fg' : 'text-genie-text-secondary'}`}>
              {better ? `Improvement ${x.improvement.toFixed(x.dp)} ${x.unit}` : worse ? `Worse by ${(-x.improvement).toFixed(x.dp)} ${x.unit}` : 'No change'}
            </span>
          </div>
        );
      })}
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
