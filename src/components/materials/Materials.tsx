import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { loadErrorText, readWithRetry, unsavedText } from '../../lib/connection.ts';
import type { Material, MaterialInput, MaterialKind, MaterialMove, MaterialRow, MaterialUnit, PlanningData, RecipeInput } from '../../lib/materials/index.ts';
import { KINDS, MOVE_LABEL, UNITS, emptyMaterial, formatQuantity, materialProblem, materialRows, parseQuantity, recipeProblem, toBuy } from '../../lib/materials/index.ts';
import { modelLabel } from '../../lib/production/index.ts';
import { Tabs } from '../production/productionParts.tsx';
import { ErrorBox, Field, KindNotice, LinkButton, errorText, field } from '../vehicleService/ui.tsx';

export interface SaveMaterialArgs {
  /** null = a new material */
  id: string | null;
  name: string;
  kind: MaterialKind;
  unit: MaterialUnit;
  low: number | null;
  active: boolean;
  firstCount: number | null;
}

export interface MaterialsApi {
  load(): Promise<PlanningData>;
  history(materialId: string): Promise<MaterialMove[]>;
  saveMaterial(args: SaveMaterialArgs): Promise<void>;
  count(materialId: string, counted: number, note: string): Promise<void>;
  add(materialId: string, quantity: number, kind: 'received' | 'returned', note: string): Promise<void>;
  saveRecipe(modelId: string, lines: { material_id: string; quantity: number }[]): Promise<void>;
}

export type MaterialsTab = 'stock' | 'list' | 'recipe';
type Act = (fn: () => Promise<unknown>, done: string) => Promise<boolean>;

/** Materials (supermarket phase 2), production planner and admin: stock, the predefined material list, battery recipes. */
export default function Materials({ api, initialTab, initialModel }: { api: MaterialsApi; initialTab?: MaterialsTab; initialModel?: string }) {
  const [data, setData] = useState<PlanningData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState<MaterialsTab>(initialTab ?? 'stock');

  const reload = useCallback(async (): Promise<string | null> => {
    try {
      setData(await readWithRetry(() => api.load(), errorText));
      return null;
    } catch (e) {
      return loadErrorText(errorText(e));
    }
  }, [api]);
  useEffect(() => {
    let stopped = false;
    const refresh = () => {
      if (document.visibilityState !== 'hidden') reload().then((problem) => !stopped && setError(problem));
    };
    refresh();
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener('online', refresh);
    return () => {
      stopped = true;
      document.removeEventListener('visibilitychange', refresh);
      window.removeEventListener('online', refresh);
    };
  }, [reload]);

  const act: Act = async (fn, text) => {
    setBusy(true);
    setDone(null);
    let problem: string | null = null;
    try {
      await fn();
    } catch (e) {
      problem = unsavedText(errorText(e));
    }
    const loadProblem = await reload();
    setError(problem ?? loadProblem);
    if (!problem) setDone(text);
    setBusy(false);
    return !problem;
  };
  const rows = useMemo(() => (data ? materialRows(data.materials, data.stock) : []), [data]);

  if (!data)
    return (
      <div className="flex flex-col gap-4">
        <ErrorBox message={error} />
        {error ? (
          <button type="button" className="genie-btn-secondary self-start" onClick={() => { setError(null); reload().then(setError); }}>
            Try again
          </button>
        ) : (
          <p className="text-sm text-genie-text-secondary">Loading the materials…</p>
        )}
      </div>
    );
  return (
    <div className="flex flex-col gap-4">
      <Tabs
        label="Materials"
        tabs={[{ id: 'stock' as MaterialsTab, label: 'Stock' }, { id: 'list' as MaterialsTab, label: 'Material list' }, { id: 'recipe' as MaterialsTab, label: 'Battery recipe' }]}
        value={tab}
        onPick={(t) => { setTab(t); setError(null); setDone(null); }}
      />
      <ErrorBox message={error} />
      {done && (
        <p role="status" className="rounded-genie-md border border-genie-success-border bg-genie-success-bg px-4 py-3 text-sm text-genie-success-fg">
          {done}
        </p>
      )}
      {tab === 'stock' && <Stock api={api} data={data} rows={rows} busy={busy} act={act} />}
      {tab === 'list' && <MaterialList api={api} data={data} rows={rows} busy={busy} act={act} />}
      {tab === 'recipe' && <Recipes api={api} data={data} busy={busy} act={act} initialModel={initialModel} />}
    </div>
  );
}

function Stock({ api, data, rows, busy, act }: { api: MaterialsApi; data: PlanningData; rows: MaterialRow[]; busy: boolean; act: Act }) {
  const [openId, setOpenId] = useState<string | null>(null);
  const [find, setFind] = useState('');
  const buy = toBuy(data, rows);
  const shown = rows.filter((r) => r.material.name.toLowerCase().includes(find.trim().toLowerCase()));
  return (
    <>
      {buy.length > 0 && (
        <KindNotice title="To buy for the waiting work orders" next="After the goods arrive, enter them here. Then release the work order.">
          <ul>
            {buy.map((n) => (
              <li key={n.material.id}>
                {n.material.name}: {formatQuantity(n.short, n.material.unit)}
              </li>
            ))}
          </ul>
        </KindNotice>
      )}
      <section className="genie-card">
        <h3 className="genie-card-title">Stock now</h3>
        {rows.length === 0 && <KindNotice title="There is no material yet." next="Add your materials under Material list first." />}
        {rows.length > 8 && (
          <Field label="Find">
            <input className={field} type="search" value={find} onChange={(e) => setFind(e.target.value)} />
          </Field>
        )}
        <ul className="flex flex-col divide-y divide-genie-border">
          {shown.map((r) => {
            const open = openId === r.material.id;
            const m = r.material;
            return (
              <li key={m.id} className="flex flex-col gap-3 py-3">
                <button type="button" className="flex w-full flex-wrap items-center justify-between gap-x-4 gap-y-1 text-left" aria-expanded={open} onClick={() => setOpenId(open ? null : m.id)}>
                  <span className="flex min-w-0 flex-col gap-1">
                    <span className="break-words text-sm font-semibold">{m.name}</span>
                    <span className="text-xs text-genie-text-secondary">
                      {KINDS[m.kind]} · {r.counted ? `${formatQuantity(r.onHand, m.unit)} on the shelf` : 'not counted yet'}
                      {r.reserved ? ` · ${formatQuantity(r.reserved)} reserved` : ''}
                    </span>
                    {r.onHand < 0 && <span className="text-xs font-semibold text-genie-danger-fg">More was used than counted. Count it again.</span>}
                  </span>
                  <span className="flex flex-wrap items-center gap-2">
                    {r.low && <span className="genie-pill border-genie-warning-border bg-genie-warning-bg text-genie-warning-fg">Low</span>}
                    <span className={`genie-pill ${r.free > 0 ? 'border-genie-success-border bg-genie-success-bg text-genie-success-fg' : 'border-genie-border bg-genie-muted text-genie-text-secondary'}`}>
                      {formatQuantity(Math.max(r.free, 0), m.unit)} free
                    </span>
                  </span>
                </button>
                {open && <StockForm api={api} row={r} busy={busy} act={act} />}
              </li>
            );
          })}
        </ul>
        {rows.length > 0 && shown.length === 0 && <p className="text-sm text-genie-text-secondary">No material with this name.</p>}
      </section>
    </>
  );
}

const CHANGES = { received: 'Goods received', count: 'Count', returned: 'Parts added back' } as const;
type Change = keyof typeof CHANGES;

function StockForm({ api, row, busy, act }: { api: MaterialsApi; row: MaterialRow; busy: boolean; act: Act }) {
  const m = row.material;
  const [change, setChange] = useState<Change>(row.counted ? 'received' : 'count');
  const [quantity, setQuantity] = useState('');
  const [note, setNote] = useState('');
  const [tried, setTried] = useState(false);
  const [moves, setMoves] = useState<MaterialMove[] | null>(null);
  const [showMoves, setShowMoves] = useState(false);
  const [movesError, setMovesError] = useState<string | null>(null);
  const n = parseQuantity(quantity, m.unit);
  const needsReason = change === 'count' && row.counted;
  const problem = n === null || (n === 0 && change !== 'count') ? `Type how much${m.unit === 'pcs' ? ' (a whole number)' : ''}.` : needsReason && !note.trim() ? 'Say why the stock is corrected.' : null;
  const loadMoves = () => {
    setMovesError(null);
    return api.history(m.id).then(setMoves, (e) => setMovesError(loadErrorText(errorText(e))));
  };
  const save = async () => {
    setTried(true);
    if (problem || n === null) return;
    const text = `${m.name}: ${change === 'count' ? `counted ${formatQuantity(n, m.unit)}` : `${formatQuantity(n, m.unit)} added`}.`;
    if (!(await act(() => (change === 'count' ? api.count(m.id, n, note.trim()) : api.add(m.id, n, change, note.trim())), text))) return;
    setQuantity('');
    setNote('');
    setTried(false);
    if (showMoves) await loadMoves();
  };
  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-3 gap-2 md:max-w-xl" role="radiogroup" aria-label="What changed">
        {(Object.keys(CHANGES) as Change[]).map((c) => (
          <button key={c} type="button" role="radio" aria-checked={change === c} className={`${change === c ? 'genie-choice-selected' : 'genie-choice'} h-auto min-h-12 w-full min-w-0 px-2 py-1`} onClick={() => { setChange(c); setTried(false); }}>
            {CHANGES[c]}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <Field label={change === 'count' ? `On the shelf now (${m.unit})` : `How much came in (${m.unit})`} className="basis-48">
          <input className={field} inputMode="decimal" value={quantity} onChange={(e) => setQuantity(e.target.value)} />
        </Field>
        <Field label={needsReason ? 'Why is it corrected?' : change === 'received' ? 'Supplier or bill (optional)' : 'Note (optional)'}>
          <input className={field} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
        <button type="button" className="genie-btn-primary" disabled={busy} onClick={save}>
          Save
        </button>
      </div>
      {tried && problem && <KindNotice title="Not saved yet." next={problem} />}
      <div>
        <LinkButton onClick={() => { setShowMoves(!showMoves); if (!showMoves) void loadMoves(); }}>{showMoves ? 'Hide history' : 'Show history'}</LinkButton>
      </div>
      {showMoves && (
        <>
          <ErrorBox message={movesError} />
          {!moves && !movesError && <p className="text-xs text-genie-text-secondary">Loading…</p>}
          {moves?.length === 0 && <p className="text-xs text-genie-text-secondary">Nothing yet.</p>}
          <ul className="flex flex-col gap-1 text-xs">
            {moves?.map((x) => (
              <li key={x.id}>
                <span className="font-semibold">{x.quantity > 0 ? '+' : ''}{formatQuantity(x.quantity, m.unit)}</span> {MOVE_LABEL[x.kind]}
                {x.pack_number ? ` for ${x.pack_number}` : ''}
                {x.note ? ` · ${x.note}` : ''} · {new Date(x.created_at).toLocaleString('en-IN')}
                {x.person ? ` · ${x.person}` : ''}
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

function MaterialList({ api, data, rows, busy, act }: { api: MaterialsApi; data: PlanningData; rows: MaterialRow[]; busy: boolean; act: Act }) {
  const [editId, setEditId] = useState<string | null>(null);
  const sorted = materialRows(data.materials.map((m) => ({ ...m, is_active: true })), []).map((r) => data.materials.find((m) => m.id === r.material.id)!);
  const save = (m: Material | null, input: MaterialInput, active: boolean) =>
    act(
      () =>
        api.saveMaterial({
          id: m?.id ?? null,
          name: input.name.trim(),
          kind: input.kind as MaterialKind,
          unit: input.unit,
          low: input.low.trim() ? parseQuantity(input.low, input.unit) : null,
          active,
          firstCount: input.firstCount.trim() ? parseQuantity(input.firstCount, input.unit) : null,
        }),
      m ? `${input.name.trim()} is saved.` : `${input.name.trim()} is added.`,
    );
  return (
    <>
      <MaterialForm title="Add a material" materials={data.materials} material={null} busy={busy} onSave={(input) => save(null, input, true)} />
      <section className="genie-card">
        <h3 className="genie-card-title">Material list</h3>
        {sorted.length === 0 && <p className="text-sm text-genie-text-secondary">Nothing here yet. Start with the cells, then the BMS.</p>}
        <ul className="flex flex-col divide-y divide-genie-border">
          {sorted.map((m) =>
            editId === m.id ? (
              <li key={m.id} className="py-3">
                <MaterialForm
                  title={m.name}
                  materials={data.materials}
                  material={m}
                  unitFixed={!!rows.find((r) => r.material.id === m.id)?.counted || data.recipe.some((r) => r.material_id === m.id)}
                  busy={busy}
                  onSave={async (input, active) => {
                    const ok = await save(m, input, active);
                    if (ok) setEditId(null);
                    return ok;
                  }}
                  onCancel={() => setEditId(null)}
                />
              </li>
            ) : (
              <li key={m.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                <span className="flex min-w-0 flex-col gap-1">
                  <span className="break-words text-sm font-semibold">{m.name}</span>
                  <span className="text-xs text-genie-text-secondary">
                    {KINDS[m.kind]} · counted in {m.unit}
                    {m.low_level !== null ? ` · low at ${formatQuantity(m.low_level)}` : ''}
                    {m.is_active ? '' : ' · not in use'}
                  </span>
                </span>
                <LinkButton onClick={() => setEditId(m.id)}>Change</LinkButton>
              </li>
            ),
          )}
        </ul>
      </section>
    </>
  );
}

function MaterialForm({ title, materials, material, unitFixed, busy, onSave, onCancel }: { title: string; materials: Material[]; material: Material | null; unitFixed?: boolean; busy: boolean; onSave: (input: MaterialInput, active: boolean) => Promise<boolean>; onCancel?: () => void }) {
  const [input, setInput] = useState<MaterialInput>(() => (material ? { name: material.name, kind: material.kind, unit: material.unit, low: material.low_level === null ? '' : String(material.low_level), firstCount: '' } : emptyMaterial()));
  const [active, setActive] = useState(material?.is_active ?? true);
  const [tried, setTried] = useState(false);
  const problem = materialProblem(input, materials, material?.id ?? null);
  const save = async () => {
    setTried(true);
    if (problem || !(await onSave(input, active)) || material) return;
    // the next one is often of the same type
    setInput({ ...emptyMaterial(), kind: input.kind, unit: input.unit });
    setTried(false);
  };
  const body = (
    <>
      <h3 className="genie-card-title">{title}</h3>
      <div className="flex flex-wrap gap-3">
        <Field label="Name" className="basis-72">
          <input className={field} maxLength={120} placeholder="Cell LFP 3.2 V 15 Ah" value={input.name} onChange={(e) => setInput({ ...input, name: e.target.value })} />
        </Field>
        <Field label="Type" className="basis-40">
          <select className={field} value={input.kind} onChange={(e) => setInput({ ...input, kind: e.target.value as MaterialKind })}>
            <option value="">Choose…</option>
            {Object.entries(KINDS).map(([k, label]) => (
              <option key={k} value={k}>
                {label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Counted in" className="basis-28">
          <select className={field} value={input.unit} disabled={unitFixed} onChange={(e) => setInput({ ...input, unit: e.target.value as MaterialUnit })}>
            {UNITS.map((u) => (
              <option key={u}>{u}</option>
            ))}
          </select>
        </Field>
        <Field label="Low at (optional)" className="basis-36">
          <input className={field} inputMode="decimal" value={input.low} onChange={(e) => setInput({ ...input, low: e.target.value })} />
        </Field>
        {!material && (
          <Field label="On the shelf now (optional)" className="basis-48">
            <input className={field} inputMode="decimal" value={input.firstCount} onChange={(e) => setInput({ ...input, firstCount: e.target.value })} />
          </Field>
        )}
      </div>
      {material && (
        <label className="flex min-h-11 items-center gap-2 text-sm">
          <input type="checkbox" className="h-5 w-5" checked={active} onChange={(e) => setActive(e.target.checked)} />
          In use
        </label>
      )}
      {tried && problem && <KindNotice title="Not saved yet." next={problem} />}
      <div className="flex flex-wrap gap-2">
        <button type="button" className="genie-btn-primary" disabled={busy} onClick={save}>
          {material ? 'Save' : 'Add material'}
        </button>
        {onCancel && (
          <button type="button" className="genie-btn-secondary" onClick={onCancel}>
            Back
          </button>
        )}
      </div>
    </>
  );
  return material ? <div className="flex flex-col gap-3">{body}</div> : <section className="genie-card">{body}</section>;
}

function Recipes({ api, data, busy, act, initialModel }: { api: MaterialsApi; data: PlanningData; busy: boolean; act: Act; initialModel?: string }) {
  const [modelId, setModelId] = useState(initialModel ?? '');
  const has = (id: string) => data.recipe.some((r) => r.pack_model_id === id);
  const models = data.models.filter((m) => m.active || has(m.id));
  const missing = models.filter((m) => m.active && !has(m.id)).length;
  return (
    <section className="genie-card">
      <h3 className="genie-card-title">What goes into one battery</h3>
      <p className="text-sm text-genie-text-secondary">
        {models.length - missing} of {models.length} batteries have a recipe.
      </p>
      {data.materials.every((m) => !m.is_active) && <KindNotice title="There is no material yet." next="Add your materials under Material list first." />}
      <Field label="Battery" className="md:max-w-md">
        <select className={field} value={modelId} onChange={(e) => setModelId(e.target.value)}>
          <option value="">Choose…</option>
          {models.map((m) => (
            <option key={m.id} value={m.id}>
              {modelLabel(m)}
              {has(m.id) ? '' : ' · no recipe'}
            </option>
          ))}
        </select>
      </Field>
      {modelId && <RecipeForm key={modelId} api={api} data={data} modelId={modelId} busy={busy} act={act} />}
    </section>
  );
}

function RecipeForm({ api, data, modelId, busy, act }: { api: MaterialsApi; data: PlanningData; modelId: string; busy: boolean; act: Act }) {
  const linesOf = (id: string): RecipeInput[] => data.recipe.filter((r) => r.pack_model_id === id).map((r) => ({ material_id: r.material_id, quantity: String(r.quantity) }));
  const [lines, setLines] = useState<RecipeInput[]>(() => (linesOf(modelId).length ? linesOf(modelId) : [{ material_id: '', quantity: '' }]));
  const [tried, setTried] = useState(false);
  const model = data.models.find((m) => m.id === modelId)!;
  const others = data.models.filter((m) => m.id !== modelId && data.recipe.some((r) => r.pack_model_id === m.id));
  const choices = materialRows(data.materials.filter((m) => m.is_active), []).map((r) => r.material);
  const problem = recipeProblem(lines, data.materials);
  const setLine = (i: number, patch: Partial<RecipeInput>) => setLines(lines.map((l, j) => (j === i ? { ...l, ...patch } : l)));
  return (
    <div className="flex flex-col gap-3">
      {others.length > 0 && (
        <Field label="Copy from another battery (optional)" className="md:max-w-md">
          <select className={field} value="" onChange={(e) => e.target.value && setLines(linesOf(e.target.value))}>
            <option value="">Choose…</option>
            {others.map((m) => (
              <option key={m.id} value={m.id}>
                {modelLabel(m)}
              </option>
            ))}
          </select>
        </Field>
      )}
      {lines.map((l, i) => {
        const m = data.materials.find((x) => x.id === l.material_id);
        return (
          <div key={i} className="flex flex-wrap items-end gap-3">
            <Field label="Material" className="basis-64">
              <select className={field} value={l.material_id} onChange={(e) => setLine(i, { material_id: e.target.value })}>
                <option value="">Choose…</option>
                {choices.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label={m ? `For one battery (${m.unit})` : 'For one battery'} className="basis-40">
              <input className={field} inputMode="decimal" value={l.quantity} onChange={(e) => setLine(i, { quantity: e.target.value })} />
            </Field>
            <LinkButton danger onClick={() => setLines(lines.filter((_, j) => j !== i))}>
              Remove
            </LinkButton>
          </div>
        );
      })}
      <div>
        <LinkButton onClick={() => setLines([...lines, { material_id: '', quantity: '' }])}>Add another material</LinkButton>
      </div>
      <p className="text-xs text-genie-text-secondary">Work orders already released keep the recipe they started with.</p>
      {tried && problem && <KindNotice title="Not saved yet." next={problem} />}
      <button
        type="button"
        className="genie-btn-primary self-start"
        disabled={busy}
        onClick={async () => {
          setTried(true);
          if (problem) return;
          const recipe = lines.map((l) => ({ material_id: l.material_id, quantity: parseQuantity(l.quantity)! }));
          await act(() => api.saveRecipe(modelId, recipe), recipe.length ? `The recipe of ${modelLabel(model)} is saved.` : `${modelLabel(model)} has no recipe now.`);
        }}
      >
        Save recipe
      </button>
    </div>
  );
}
