import React, { useCallback, useEffect, useState } from 'react';
import type { ServiceStage, Technician, VehicleServiceApi } from '../../lib/vehicleService/index.ts';
import { ErrorBox, Field, LinkButton, errorText, field } from './ui.tsx';

export interface ServiceSetupProps {
  api: VehicleServiceApi;
  /** Branch selected in the top bar; new technicians belong to it. */
  branchId: string | null;
}

/** Admin: the stage list (order, names, active) and the technician list. */
export default function ServiceSetup({ api, branchId }: ServiceSetupProps) {
  const [stages, setStages] = useState<ServiceStage[]>([]);
  const [technicians, setTechnicians] = useState<Technician[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [newStage, setNewStage] = useState('');
  const [newTech, setNewTech] = useState({ name: '', phone: '' });

  const load = useCallback(async () => {
    try {
      const [s, t] = await Promise.all([api.listStages(true), api.listTechnicians(true)]);
      setStages(s);
      setTechnicians(t);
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
