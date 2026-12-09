import React, { useCallback, useEffect, useState } from 'react';
import type { ChecklistItem, ProblemType, ServiceStage, Technician, VehicleServiceApi } from '../../lib/vehicleService/index.ts';
import { ErrorBox, Field, LinkButton, errorText, field } from './ui.tsx';

export interface ServiceSetupProps {
  api: VehicleServiceApi;
  /** Branch selected in the top bar; new technicians belong to it. */
  branchId: string | null;
}

/** Admin: the stage list (order, names, active), the problem catalog with checklists, the general checklist and the technician list. */
export default function ServiceSetup({ api, branchId }: ServiceSetupProps) {
  const [stages, setStages] = useState<ServiceStage[]>([]);
  const [technicians, setTechnicians] = useState<Technician[]>([]);
  const [types, setTypes] = useState<ProblemType[]>([]);
  const [items, setItems] = useState<ChecklistItem[]>([]);
  const [openType, setOpenType] = useState<string | null>(null);
  const [newType, setNewType] = useState({ name: '', hours: '' });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [newStage, setNewStage] = useState('');
  const [newTech, setNewTech] = useState({ name: '', phone: '' });

  const load = useCallback(async () => {
    try {
      const [s, t, pt, ci] = await Promise.all([api.listStages(true), api.listTechnicians(true), api.listProblemTypes(true), api.listChecklistItems(true)]);
      setStages(s);
      setTechnicians(t);
      setTypes(pt);
      setItems(ci);
    } catch (e) {
      setError(errorText(e));
    }
  }, [api]);

  useEffect(() => {
    load();
  }, [load]);

  const run = async (action: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await action();
      await load();
      return true;
    } catch (e) {
      setError(errorText(e));
      return false;
    } finally {
      setBusy(false);
    }
  };

  /** Swap with the neighbour, then renumber 10, 20, 30… */
  const move = (index: number, delta: number) =>
    run(async () => {
      const order = [...stages];
      const j = index + delta;
      [order[index], order[j]] = [order[j], order[index]];
      await Promise.all(order.map((s, k) => (s.sort_order === (k + 1) * 10 ? null : api.saveStage({ id: s.id, name: s.name, sort_order: (k + 1) * 10 }))));
    });

  const rename = (s: { id: string; name: string }, label: string) => {
    const name = window.prompt(label, s.name)?.trim();
    return name && name !== s.name ? name : null;
  };

  return (
    <div className="flex flex-col gap-6">
      <ErrorBox message={error} />
      <section className="genie-card">
        <h3 className="genie-card-title">Service stages</h3>
        <p className="text-xs text-genie-text-secondary">The order here is the order offered on job cards. Deactivated stages stay on old job cards but are no longer offered.</p>
        <table className="w-full text-left text-sm">
          <tbody>
            {stages.map((s, i) => (
              <tr key={s.id} className="border-t border-genie-border">
                <td className="w-10 py-2 pr-2 text-genie-text-secondary">{i + 1}.</td>
                <td className={`py-2 pr-4 ${s.active ? 'text-genie-text' : 'text-genie-text-secondary line-through'}`}>{s.name}</td>
                <td className="whitespace-nowrap py-2 text-right text-sm">
                  <LinkButton disabled={busy || i === 0} onClick={() => move(i, -1)}>
                    ↑
                  </LinkButton>
                  <LinkButton disabled={busy || i === stages.length - 1} onClick={() => move(i, 1)}>
                    ↓
                  </LinkButton>
                  <LinkButton
                    disabled={busy}
                    onClick={() => {
                      const name = rename(s, 'Stage name');
                      if (name) run(() => api.saveStage({ id: s.id, name }));
                    }}
                  >
                    Rename
                  </LinkButton>
                  <LinkButton disabled={busy} danger={s.active} onClick={() => run(() => api.saveStage({ id: s.id, name: s.name, active: !s.active }))}>
                    {s.active ? 'Deactivate' : 'Activate'}
                  </LinkButton>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="flex flex-wrap items-end gap-4">
          <Field label="New stage" className="basis-72">
            <input className={field} value={newStage} onChange={(e) => setNewStage(e.target.value)} />
          </Field>
          <button
            type="button"
            className="genie-btn-primary"
            disabled={busy || !newStage.trim()}
            onClick={async () => {
              const sort = (stages.reduce((m, s) => Math.max(m, s.sort_order), 0) || 0) + 10;
              if (await run(() => api.saveStage({ name: newStage.trim(), sort_order: sort }))) setNewStage('');
            }}
          >
            Add stage
          </button>
        </div>
      </section>

      <section className="genie-card">
        <h3 className="genie-card-title">Problem types</h3>
        <p className="text-xs text-genie-text-secondary">
          The service advisor picks a type for each problem on a job card; the problem then gets the type’s checklist. Standard hours are the usual time to fix it.
        </p>
        {types.length === 0 && <p className="text-sm text-genie-text-secondary">No problem types yet.</p>}
        <div className="flex flex-col gap-2">
          {types.map((t) => {
            const own = items.filter((i) => i.problem_type_id === t.id);
            return (
              <div key={t.id} className="rounded-genie-md border border-genie-border p-3">
                <div className="flex flex-wrap items-center gap-3 text-sm">
                  <span className={`font-medium ${t.active ? 'text-genie-text' : 'text-genie-text-secondary line-through'}`}>{t.name}</span>
                  <span className="text-genie-text-secondary">
                    {t.standard_hours === null ? 'no standard hours' : `${t.standard_hours} h`} · {own.filter((i) => i.active).length} checks
                  </span>
                  <span className="ml-auto whitespace-nowrap">
                    <LinkButton disabled={busy} onClick={() => setOpenType(openType === t.id ? null : t.id)}>
                      {openType === t.id ? 'Hide checklist' : 'Checklist'}
                    </LinkButton>
                    <LinkButton
                      disabled={busy}
                      onClick={() => {
                        const name = rename(t, 'Problem type name');
                        if (name) run(() => api.saveProblemType({ id: t.id, name }));
                      }}
                    >
                      Rename
                    </LinkButton>
                    <LinkButton
                      disabled={busy}
                      onClick={() => {
                        const value = window.prompt('Standard hours (empty = none)', t.standard_hours === null ? '' : String(t.standard_hours));
                        if (value === null) return;
                        const hours = value.trim() === '' ? null : Number(value);
                        if (hours !== null && !(hours >= 0)) return setError('Standard hours must be a number of 0 or more.');
                        run(() => api.saveProblemType({ id: t.id, name: t.name, standard_hours: hours }));
                      }}
                    >
                      Hours
                    </LinkButton>
                    <LinkButton disabled={busy} danger={t.active} onClick={() => run(() => api.saveProblemType({ id: t.id, name: t.name, active: !t.active }))}>
                      {t.active ? 'Deactivate' : 'Activate'}
                    </LinkButton>
                  </span>
                </div>
                {openType === t.id && <ChecklistEditor items={own} problemTypeId={t.id} api={api} busy={busy} run={run} />}
              </div>
            );
          })}
        </div>
        <div className="flex flex-wrap items-end gap-4">
          <Field label="New problem type" className="basis-72">
            <input className={field} value={newType.name} onChange={(e) => setNewType({ ...newType, name: e.target.value })} placeholder="e.g. Battery not charging" />
          </Field>
          <Field label="Standard hours" className="basis-32">
            <input className={field} type="number" min={0} step={0.25} value={newType.hours} onChange={(e) => setNewType({ ...newType, hours: e.target.value })} />
          </Field>
          <button
            type="button"
            className="genie-btn-primary"
            disabled={busy || !newType.name.trim()}
            onClick={async () => {
              const hours = newType.hours.trim() === '' ? null : Number(newType.hours);
              if (await run(() => api.saveProblemType({ name: newType.name.trim(), standard_hours: hours }))) setNewType({ name: '', hours: '' });
            }}
          >
            Add problem type
          </button>
        </div>
      </section>

      <section className="genie-card">
        <h3 className="genie-card-title">General checklist</h3>
        <p className="text-xs text-genie-text-secondary">
          Every new job card gets these checks, to find problems the customer did not mention. Changes apply to job cards created afterwards.
        </p>
        <ChecklistEditor items={items.filter((i) => i.problem_type_id === null)} problemTypeId={null} api={api} busy={busy} run={run} />
      </section>

      <section className="genie-card">
        <h3 className="genie-card-title">Technicians</h3>
        <p className="text-xs text-genie-text-secondary">Technicians do not need a login; the service advisor picks them on job cards.</p>
        {technicians.length === 0 ? (
          <p className="text-sm text-genie-text-secondary">No technicians yet.</p>
        ) : (
          <table className="w-full text-left text-sm">
            <tbody>
              {technicians.map((t) => (
                <tr key={t.id} className="border-t border-genie-border">
                  <td className={`py-2 pr-4 ${t.active ? 'text-genie-text' : 'text-genie-text-secondary line-through'}`}>{t.name}</td>
                  <td className="py-2 pr-4 text-genie-text-secondary">{t.phone ?? '—'}</td>
                  <td className="whitespace-nowrap py-2 text-right">
                    <LinkButton
                      disabled={busy}
                      onClick={() => {
                        const name = rename(t, 'Technician name');
                        if (name) run(() => api.saveTechnician({ id: t.id, name }));
                      }}
                    >
                      Rename
                    </LinkButton>
                    <LinkButton disabled={busy} danger={t.active} onClick={() => run(() => api.saveTechnician({ id: t.id, name: t.name, active: !t.active }))}>
                      {t.active ? 'Deactivate' : 'Activate'}
                    </LinkButton>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <div className="flex flex-wrap items-end gap-4">
          <Field label="Name">
            <input className={field} value={newTech.name} onChange={(e) => setNewTech({ ...newTech, name: e.target.value })} />
          </Field>
          <Field label="Phone">
            <input className={field} value={newTech.phone} onChange={(e) => setNewTech({ ...newTech, phone: e.target.value })} />
          </Field>
          <button
            type="button"
            className="genie-btn-primary"
            disabled={busy || !newTech.name.trim()}
            onClick={async () => {
              if (await run(() => api.saveTechnician({ name: newTech.name.trim(), phone: newTech.phone.trim() || null, branch_id: branchId }))) setNewTech({ name: '', phone: '' });
            }}
          >
            Add technician
          </button>
        </div>
      </section>
    </div>
  );
}

/** Items of one checklist (a problem type's, or the general one): add, rename, reorder, deactivate. */
function ChecklistEditor({
  items,
  problemTypeId,
  api,
  busy,
  run,
}: {
  items: ChecklistItem[];
  problemTypeId: string | null;
  api: VehicleServiceApi;
  busy: boolean;
  run: (action: () => Promise<unknown>) => Promise<boolean>;
}) {
  const [label, setLabel] = useState('');
  const ordered = [...items].sort((a, b) => a.sort_order - b.sort_order || a.label.localeCompare(b.label));
  const move = (index: number, delta: number) =>
    run(async () => {
      const order = [...ordered];
      const j = index + delta;
      [order[index], order[j]] = [order[j], order[index]];
      await Promise.all(order.map((it, k) => (it.sort_order === (k + 1) * 10 ? null : api.saveChecklistItem({ id: it.id, label: it.label, sort_order: (k + 1) * 10 }))));
    });
  const add = async () => {
    const next = ordered.reduce((m, it) => Math.max(m, it.sort_order), 0) + 10;
    if (await run(() => api.saveChecklistItem({ label: label.trim(), problem_type_id: problemTypeId, sort_order: next }))) setLabel('');
  };

  return (
    <div className="mt-2 flex flex-col gap-2">
      {ordered.length === 0 ? (
        <p className="text-sm text-genie-text-secondary">No checks yet.</p>
      ) : (
        <table className="w-full text-left text-sm">
          <tbody>
            {ordered.map((it, i) => (
              <tr key={it.id} className="border-t border-genie-border">
                <td className="w-10 py-1.5 pr-2 text-genie-text-secondary">{i + 1}.</td>
                <td className={`py-1.5 pr-4 ${it.active ? 'text-genie-text' : 'text-genie-text-secondary line-through'}`}>{it.label}</td>
                <td className="whitespace-nowrap py-1.5 text-right">
                  <LinkButton disabled={busy || i === 0} onClick={() => move(i, -1)}>
                    ↑
                  </LinkButton>
                  <LinkButton disabled={busy || i === ordered.length - 1} onClick={() => move(i, 1)}>
                    ↓
                  </LinkButton>
                  <LinkButton
                    disabled={busy}
                    onClick={() => {
                      const value = window.prompt('Check', it.label)?.trim();
                      if (value && value !== it.label) run(() => api.saveChecklistItem({ id: it.id, label: value }));
                    }}
                  >
                    Rename
                  </LinkButton>
                  <LinkButton disabled={busy} danger={it.active} onClick={() => run(() => api.saveChecklistItem({ id: it.id, label: it.label, active: !it.active }))}>
                    {it.active ? 'Deactivate' : 'Activate'}
                  </LinkButton>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <div className="flex flex-wrap items-end gap-3">
        <Field label="New check" className="min-w-[260px] flex-1">
          <input className={field} value={label} onChange={(e) => setLabel(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && label.trim() && add()} />
        </Field>
        <button type="button" className="genie-btn-secondary" disabled={busy || !label.trim()} onClick={add}>
          Add check
        </button>
      </div>
    </div>
  );
}
