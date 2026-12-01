import React, { useCallback, useEffect, useState } from 'react';
import type { JobCard, JobCardInput, JobCardStatus, VehicleServiceAccess, VehicleServiceApi } from '../../lib/vehicleService/index.ts';
import { DELIVERY_LABEL, deliveryInfo, formatMinutes } from '../../lib/vehicleService/index.ts';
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
  expected_delivery_at: null,
  notes: '',
});

/** Customer and vehicle fields, shared by "New job card" and the Details tab. */
export function JobCardForm({
  value,
  onChange,
  disabled,
  expectedLocked,
}: {
  value: JobCardInput;
  onChange: (v: JobCardInput) => void;
  disabled?: boolean;
  /** The expected delivery has been revised: change it with "Revise delivery date" instead. */
  expectedLocked?: boolean;
}) {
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
      <Field label="Expected delivery *">
        <input
          className={field}
          type="datetime-local"
          value={toLocalInput(value.expected_delivery_at)}
          disabled={disabled || expectedLocked}
          title={expectedLocked ? 'Revised since; use "Revise delivery date"' : ''}
          onChange={(e) => set('expected_delivery_at', fromLocalInput(e.target.value))}
        />
      </Field>
      <Field label="Notes" className="basis-full">
        <textarea className={`${field} min-h-[64px]`} value={value.notes ?? ''} disabled={disabled} onChange={(e) => set('notes', e.target.value)} />
      </Field>
    </div>
  );
}

export function jobCardInputError(v: JobCardInput): string | null {
  if (!v.vehicle_reg_no.trim()) return 'Enter the vehicle registration number.';
  if (!v.customer_name.trim()) return 'Enter the customer name.';
  if (!v.expected_delivery_at) return 'Enter the expected delivery date.';
  if (Date.parse(v.expected_delivery_at) < Date.parse(v.received_at)) return 'The expected delivery is before the vehicle was received.';
  return null;
}

/** "Overdue 2 d 3 h" style badge for the list and the detail header. */
export function DeliveryBadge({ card, now }: { card: JobCard; now?: Date }) {
  const d = deliveryInfo(card, now);
  if (d.state === 'not_set') return null;
  const tone =
    d.state === 'overdue' || d.state === 'late'
      ? 'border-[rgba(211,47,47,0.4)] bg-[#fdecec] text-genie-danger-fg'
      : d.state === 'on_time'
        ? 'border-genie-success-border bg-genie-success-bg text-genie-success-fg'
        : 'border-genie-border bg-genie-muted text-genie-text-secondary';
  const by = (d.state === 'overdue' || d.state === 'late') && d.vsCurrent !== null ? ` ${formatMinutes(d.vsCurrent)}` : '';
  return <span className={`genie-pill ${tone}`}>{DELIVERY_LABEL[d.state]}{by}</span>;
}

export default function JobCards({ api, access, branchId }: JobCardsProps) {
  const [cards, setCards] = useState<JobCard[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<JobCardStatus | ''>('');
  const [search, setSearch] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [delivery, setDelivery] = useState<'' | 'pending' | 'overdue' | 'late'>('');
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

  const shown = delivery
    ? cards.filter((c) => {
        const state = deliveryInfo(c).state;
        return delivery === 'pending' ? !c.delivered_at : state === delivery;
      })
    : cards;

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
            <Field label="Delivery" className="basis-44">
              <select className={field} value={delivery} onChange={(e) => setDelivery(e.target.value as typeof delivery)}>
                <option value="">All</option>
                <option value="pending">Not delivered yet</option>
                <option value="overdue">Overdue (not delivered)</option>
                <option value="late">Delivered late</option>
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
        ) : shown.length === 0 ? (
          <p className="text-sm text-genie-text-secondary">No job cards for these filters.</p>
        ) : (
          <div className="w-full overflow-x-auto">
            <table className="w-full text-left text-sm leading-[1.4]">
              <thead>
                <tr className="text-genie-text-secondary">
                  {['Job card', 'Vehicle', 'Customer', 'Received', 'Expected delivery', 'Revised', 'Delivered', 'Status'].map((h) => (
                    <th key={h} className="whitespace-nowrap py-2 pr-4 font-medium">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {shown.map((c) => (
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
                    <td className="whitespace-nowrap py-2 pr-4">{formatDateTime(c.expected_delivery_at)}</td>
                    <td className="whitespace-nowrap py-2 pr-4">{formatDateTime(c.revised_delivery_at)}</td>
                    <td className="whitespace-nowrap py-2 pr-4">{formatDateTime(c.delivered_at)}</td>
                    <td className="py-2 pr-4">
                      <div className="flex flex-wrap gap-1">
                        <StatusPill status={c.status} />
                        <DeliveryBadge card={c} />
                      </div>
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
