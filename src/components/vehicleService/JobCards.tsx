import React, { useCallback, useEffect, useState } from 'react';
import type { JobCard, JobCardInput, JobCardStatus, VehicleServiceAccess, VehicleServiceApi } from '../../lib/vehicleService/index.ts';
import JobCardDetail from './JobCardDetail.tsx';
import { ErrorBox, Field, StatusPill, errorText, field, formatDateTime, fromLocalInput, toLocalInput } from './ui.tsx';

export interface JobCardsProps {
  api: VehicleServiceApi;
  access: VehicleServiceAccess;
  /** Branch selected in the top bar; new job cards belong to it. */
  branchId: string | null;
}

const emptyInput = (): JobCardInput => ({
  customer_name: '',
  customer_phone: '',
  vehicle_reg_no: '',
  vehicle_make_model: '',
  odometer_km: null,
  received_at: new Date().toISOString(),
  promised_at: null,
  notes: '',
});

/** Customer and vehicle fields, shared by "New job card" and the Details tab. */
export function JobCardForm({ value, onChange, disabled }: { value: JobCardInput; onChange: (v: JobCardInput) => void; disabled?: boolean }) {
  const set = <K extends keyof JobCardInput>(k: K, v: JobCardInput[K]) => onChange({ ...value, [k]: v });
  return (
    <div className="flex flex-wrap items-end gap-4">
      <Field label="Vehicle registration no. *">
        <input className={field} value={value.vehicle_reg_no} disabled={disabled} onChange={(e) => set('vehicle_reg_no', e.target.value.toUpperCase())} placeholder="TN 01 AB 1234" />
      </Field>
      <Field label="Make / model">
        <input className={field} value={value.vehicle_make_model ?? ''} disabled={disabled} onChange={(e) => set('vehicle_make_model', e.target.value)} />
      </Field>
      <Field label="Odometer (km)" className="basis-40">
        <input
          className={field}
          type="number"
          min={0}
          value={value.odometer_km ?? ''}
          disabled={disabled}
          onChange={(e) => set('odometer_km', e.target.value === '' ? null : Number(e.target.value))}
        />
      </Field>
      <Field label="Customer name *">
        <input className={field} value={value.customer_name} disabled={disabled} onChange={(e) => set('customer_name', e.target.value)} />
      </Field>
      <Field label="Customer phone">
        <input className={field} value={value.customer_phone ?? ''} disabled={disabled} onChange={(e) => set('customer_phone', e.target.value)} />
      </Field>
      <Field label="Received at *">
        <input className={field} type="datetime-local" value={toLocalInput(value.received_at)} disabled={disabled} onChange={(e) => set('received_at', fromLocalInput(e.target.value) ?? value.received_at)} />
      </Field>
      <Field label="Promised delivery">
        <input className={field} type="datetime-local" value={toLocalInput(value.promised_at)} disabled={disabled} onChange={(e) => set('promised_at', fromLocalInput(e.target.value))} />
      </Field>
      <Field label="Notes" className="basis-full">
        <textarea className={`${field} min-h-[64px]`} value={value.notes ?? ''} disabled={disabled} onChange={(e) => set('notes', e.target.value)} />
      </Field>
    </div>
  );
}

export const jobCardInputError = (v: JobCardInput): string | null =>
  !v.vehicle_reg_no.trim() ? 'Enter the vehicle registration number.' : !v.customer_name.trim() ? 'Enter the customer name.' : null;

export default function JobCards({ api, access, branchId }: JobCardsProps) {
  const [cards, setCards] = useState<JobCard[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<JobCardStatus | ''>('');
  const [search, setSearch] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [selected, setSelected] = useState<string | null>(null);
  const [draft, setDraft] = useState<JobCardInput | null>(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setCards(await api.listJobCards({ status, search, from, to }));
    } catch (e) {
      setError(errorText(e));
    } finally {
      setLoading(false);
    }
  }, [api, status, search, from, to]);

  useEffect(() => {
    const t = setTimeout(load, 250);
    return () => clearTimeout(t);
  }, [load]);

  const create = async () => {
    if (!draft) return;
    const problem = jobCardInputError(draft);
    if (problem) return setError(problem);
    setSaving(true);
    setError(null);
    try {
      const card = await api.createJobCard({ ...draft, branch_id: branchId });
      setDraft(null);
      setSelected(card.id);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setSaving(false);
    }
  };

  if (selected) {
    return (
      <JobCardDetail
        api={api}
        access={access}
        jobCardId={selected}
        onBack={() => {
          setSelected(null);
          load();
        }}
      />
    );
  }

  return (
    <div className="flex flex-col gap-6">
      {draft ? (
        <section className="genie-card">
          <h3 className="genie-card-title">New job card</h3>
          <JobCardForm value={draft} onChange={setDraft} />
          <ErrorBox message={error} />
          <div className="flex gap-3">
            <button type="button" className="genie-btn-primary" onClick={create} disabled={saving}>
              {saving ? 'Creating…' : 'Create job card'}
            </button>
            <button type="button" className="genie-btn-secondary" onClick={() => setDraft(null)} disabled={saving}>
              Cancel
            </button>
          </div>
        </section>
      ) : (
        <section className="genie-card">
          <div className="flex flex-wrap items-center gap-3">
            <h3 className="genie-card-title">Job cards</h3>
            {access.canManageJobCards && (
              <button type="button" className="genie-btn-primary ml-auto" onClick={() => setDraft(emptyInput())}>
                New job card
              </button>
            )}
          </div>
          <div className="flex flex-wrap items-end gap-4">
            <Field label="Search" className="basis-72">
              <input className={field} value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Job card no., registration, customer, phone" />
            </Field>
            <Field label="Status" className="basis-44">
              <select className={field} value={status} onChange={(e) => setStatus(e.target.value as JobCardStatus | '')}>
                <option value="">All</option>
                <option value="open">Open</option>
                <option value="completed">Completed (charges pending)</option>
                <option value="closed">Closed</option>
              </select>
            </Field>
            <Field label="Received from" className="basis-44">
              <input type="date" className={field} value={from} onChange={(e) => setFrom(e.target.value)} />
            </Field>
            <Field label="Received to" className="basis-44">
              <input type="date" className={field} value={to} onChange={(e) => setTo(e.target.value)} />
            </Field>
          </div>
          <ErrorBox message={error} />
        </section>
      )}

      <section className="genie-card">
        {loading ? (
          <p className="text-sm text-genie-text-secondary">Loading…</p>
        ) : cards.length === 0 ? (
          <p className="text-sm text-genie-text-secondary">No job cards for these filters.</p>
        ) : (
          <div className="w-full overflow-x-auto">
            <table className="w-full text-left text-sm leading-[1.4]">
              <thead>
                <tr className="text-genie-text-secondary">
                  {['Job card', 'Vehicle', 'Customer', 'Received', 'Promised', 'Status'].map((h) => (
                    <th key={h} className="whitespace-nowrap py-2 pr-4 font-medium">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {cards.map((c) => (
                  <tr key={c.id} onClick={() => setSelected(c.id)} className="cursor-pointer border-t border-genie-border text-genie-text hover:bg-genie-muted">
                    <td className="whitespace-nowrap py-2 pr-4 font-medium">{c.job_card_no}</td>
                    <td className="py-2 pr-4">
                      {c.vehicle_reg_no}
                      {c.vehicle_make_model && <span className="block text-xs text-genie-text-secondary">{c.vehicle_make_model}</span>}
                    </td>
                    <td className="py-2 pr-4">
                      {c.customer_name}
                      {c.customer_phone && <span className="block text-xs text-genie-text-secondary">{c.customer_phone}</span>}
                    </td>
                    <td className="whitespace-nowrap py-2 pr-4">{formatDateTime(c.received_at)}</td>
                    <td className="whitespace-nowrap py-2 pr-4">{formatDateTime(c.promised_at)}</td>
                    <td className="py-2 pr-4">
                      <StatusPill status={c.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
