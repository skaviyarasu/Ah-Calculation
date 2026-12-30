import React, { useCallback, useEffect, useState } from 'react';
import type { JobCard, JobCardInput, JobCardStatus, ServiceType, Unit, VehicleServiceAccess, VehicleServiceApi } from '../../lib/vehicleService/index.ts';
import { DELIVERY_LABEL, UNIT_KIND_LABEL, betterServiceType, VISIT_KINDS, VISIT_KIND_HINT, VISIT_KIND_LABEL, defaultUnitKind, deliveryInfo, formatMinutes, siteAddressMissing, vehicleNumber, visitKindLabel, visitKindMissing } from '../../lib/vehicleService/index.ts';
import JobCardDetail from './JobCardDetail.tsx';
import type { UnitChoice, VehicleChoice } from './register.tsx';
import { ScanDialog, UnitPage, UnitPicker, VehiclePicker, registerChoiceProblem, saveRegisterChoices } from './register.tsx';
import { ErrorBox, Field, KindNotice, StatusPill, errorText, field, formatDateTime, fromLocalInput, toLocalInput } from './ui.tsx';
import VoiceInput from '../VoiceInput.tsx';
import { englishProblem } from '../../lib/speech/script.ts';
import { useDetailHistory } from '../../hooks/useDetailHistory.ts';

export interface JobCardsProps {
  api: VehicleServiceApi;
  access: VehicleServiceAccess;
  /** Branch selected in the top bar; new job cards belong to it. */
  branchId: string | null;
  /** Sticker tag from a scanned QR (?unit=TAG): open that unit first. */
  initialUnitTag?: string | null;
  /** KAN-258: from a sales lead asking for vehicle service: open "New job card" with the name and phone. */
  initialCustomer?: { name: string; phone: string } | null;
}

const emptyInput = (serviceTypeId: string): JobCardInput => ({
  service_type_id: serviceTypeId,
  customer_name: '',
  customer_phone: '',
  odometer_km: null,
  received_at: new Date().toISOString(),
  expected_delivery_at: null,
  notes: '',
});

/** Customer, odometer and dates, shared by "New job card" and the Details tab (vehicle and unit are separate). */
export function JobCardForm({
  value,
  onChange,
  serviceType,
  disabled,
  expectedLocked,
}: {
  value: JobCardInput;
  /** Odometer is asked only for types that work on a vehicle. */
  serviceType: ServiceType | null;
  onChange: (v: JobCardInput) => void;
  disabled?: boolean;
  /** The expected delivery has been revised: change it with "Revise delivery date" instead. */
  expectedLocked?: boolean;
}) {
  const set = <K extends keyof JobCardInput>(k: K, v: JobCardInput[K]) => onChange({ ...value, [k]: v });
  return (
    <div className="flex flex-wrap items-end gap-4">
      {(serviceType?.needs_vehicle || value.odometer_km != null) && (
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
      )}
      <Field label="Customer name *">
        <VoiceInput className={field} voiceLabel="Customer name" english maxLength={120} autoComplete="off" value={value.customer_name} disabled={disabled} onValueChange={(v) => set('customer_name', v)} />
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
        <VoiceInput className={`${field} h-auto min-h-[64px] py-2`} multiline voiceLabel="Notes" value={value.notes ?? ''} disabled={disabled} onValueChange={(v) => set('notes', v)} />
      </Field>
    </div>
  );
}

export function jobCardInputError(v: JobCardInput, serviceType: ServiceType | null): string | null {
  if (!serviceType) return 'Pick the service type.';
  if (!v.customer_name.trim()) return 'Enter the customer name.';
  // KAN-218: names in English letters (same rule as sales, KAN-153).
  const script = englishProblem(v.customer_name, 'the customer name');
  if (script) return script;
  if (!v.expected_delivery_at) return 'Enter the expected delivery date.';
  if (Date.parse(v.expected_delivery_at) < Date.parse(v.received_at)) return 'The expected delivery is before it was received.';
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

export default function JobCards({ api, access, branchId, initialUnitTag, initialCustomer }: JobCardsProps) {
  const [cards, setCards] = useState<JobCard[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [serviceTypes, setServiceTypes] = useState<ServiceType[]>([]);
  const [serviceTypeId, setServiceTypeId] = useState('');
  const [status, setStatus] = useState<JobCardStatus | ''>('');
  const [search, setSearch] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [delivery, setDelivery] = useState<'' | 'pending' | 'overdue' | 'late'>('');
  const [selected, setSelected] = useDetailHistory();
  const [draft, setDraft] = useState<JobCardInput | null>(() =>
    initialCustomer && access.canManageJobCards ? { ...emptyInput(''), customer_name: initialCustomer.name, customer_phone: initialCustomer.phone } : null,
  );
  const [vehicleChoice, setVehicleChoice] = useState<VehicleChoice | null>(null);
  const [unitChoice, setUnitChoice] = useState<UnitChoice | null>(null);
  const [unitTag, setUnitTag] = useState<string | null>(initialUnitTag ?? null);
  const [scanning, setScanning] = useState(false);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setCards(await api.listJobCards({ status, serviceTypeId, search, from, to }));
    } catch (e) {
      setError(errorText(e));
    } finally {
      setLoading(false);
    }
  }, [api, status, serviceTypeId, search, from, to]);

  useEffect(() => {
    api
      .listServiceTypes(true)
      .then(setServiceTypes)
      .catch((e) => setError(errorText(e)));
  }, [api]);

  const typeOf = (id: string | undefined) => serviceTypes.find((t) => t.id === id) ?? null;
  const draftType = typeOf(draft?.service_type_id);
  const unitKind = !draftType?.needs_serial || !unitChoice ? null : 'unit' in unitChoice ? unitChoice.unit.kind : unitChoice.draft.kind;
  const better = betterServiceType(draftType, unitKind, serviceTypes);
  const isField = Boolean(draftType?.uses_visit_kinds && draft?.visit_kind === 'field');

  useEffect(() => {
    const t = setTimeout(load, 250);
    return () => clearTimeout(t);
  }, [load]);

  const create = async () => {
    if (!draft) return;
    const problem = jobCardInputError(draft, draftType) ?? visitKindMissing(draftType, draft.visit_kind) ?? siteAddressMissing(draftType, draft.visit_kind, draft.site_address) ?? registerChoiceProblem(draftType, vehicleChoice, draftType?.needs_serial ? unitChoice : null);
    if (problem) return setError(problem);
    setSaving(true);
    setError(null);
    try {
      const saved = await saveRegisterChoices(api, vehicleChoice, draftType?.needs_serial ? unitChoice : null);
      if (saved.vehicle) setVehicleChoice({ vehicle: saved.vehicle });
      if (saved.unit) setUnitChoice({ unit: saved.unit });
      const card = await api.createJobCard({
        ...draft,
        visit_kind: draftType?.uses_visit_kinds ? (draft.visit_kind ?? null) : null,
        // KAN-127: the site only on a field service.
        site_address: isField ? draft.site_address?.trim() || null : null,
        site_contact: isField ? draft.site_contact?.trim() || null : null,
        vehicle_id: saved.vehicle?.id ?? null,
        unit_id: saved.unit?.id ?? null,
        branch_id: branchId,
      });
      closeDraft();
      setSelected(card.id);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setSaving(false);
    }
  };

  const closeDraft = () => {
    setDraft(null);
    setVehicleChoice(null);
    setUnitChoice(null);
  };
  const newCardFor = (unit: Unit | null) => {
    setError(null);
    setUnitTag(null);
    setVehicleChoice(null);
    setUnitChoice(unit ? { unit } : null);
    // A unit goes on a type that needs one; preselect it when there is only one such type.
    const unitTypes = serviceTypes.filter((t) => t.active && t.needs_serial);
    setDraft(emptyInput(unit ? (unitTypes.length === 1 ? unitTypes[0].id : '') : serviceTypeId));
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
        onOpenUnit={(tag) => {
          setSelected(null);
          setUnitTag(tag);
        }}
        onBack={() => {
          setSelected(null);
          load();
        }}
      />
    );
  }

  if (unitTag && !draft) {
    return (
      <UnitPage
        api={api}
        tag={unitTag}
        canEdit={access.canManageJobCards}
        onBack={() => {
          setUnitTag(null);
          load();
        }}
        onOpenCard={(id) => {
          setUnitTag(null);
          setSelected(id);
        }}
        onNewCard={(unit) => newCardFor(unit)}
      />
    );
  }

  return (
    <div className="flex flex-col gap-6">
      {draft ? (
        <section className="genie-card">
          <h3 className="genie-card-title">New job card{draftType ? ` · ${draftType.name}` : ''}</h3>
          <div className="flex flex-col gap-2">
            <span id="new-card-service-type" className="genie-label">Service type *</span>
            {/* Equal-width tiles: one per row on a phone, two on a tablet, four on a laptop (Figma Choice 331:68). */}
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4" role="radiogroup" aria-labelledby="new-card-service-type">
              {serviceTypes
                .filter((t) => t.active)
                .map((t) => {
                  const on = t.id === draft.service_type_id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      role="radio"
                      aria-checked={on}
                      className={`${on ? 'genie-choice-selected' : 'genie-choice'} w-full min-w-0`}
                      onClick={() => setDraft({ ...draft, service_type_id: t.id })}
                    >
                      {on && <span aria-hidden="true">✓</span>}
                      <span className="truncate">{t.name}</span>
                    </button>
                  );
                })}
            </div>
          </div>
          {draftType?.uses_visit_kinds && (
            // KAN-126: General service / Problem attending only / Field service (Figma Choice 331:68).
            <div className="flex flex-col gap-2">
              <span id="new-card-visit-kind" className="genie-label">Visit kind *</span>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3" role="radiogroup" aria-labelledby="new-card-visit-kind">
                {VISIT_KINDS.map((k) => {
                  const on = draft.visit_kind === k;
                  return (
                    <button
                      key={k}
                      type="button"
                      role="radio"
                      aria-checked={on}
                      className={`${on ? 'genie-choice-selected' : 'genie-choice'} w-full min-w-0`}
                      onClick={() => setDraft({ ...draft, visit_kind: k })}
                    >
                      {on && <span aria-hidden="true">✓</span>}
                      <span className="truncate">{VISIT_KIND_LABEL[k]}</span>
                    </button>
                  );
                })}
              </div>
              {draft.visit_kind && <p className="text-xs text-genie-text-secondary">{VISIT_KIND_HINT[draft.visit_kind]}</p>}
            </div>
          )}
          {isField && (
            // KAN-127: where the field technician goes, and who to call there.
            <div className="flex flex-wrap gap-3">
              <label className="flex min-w-0 flex-1 basis-72 flex-col gap-1">
                <span className="genie-label">Site address *</span>
                <textarea
                  className={`${field} h-auto min-h-12 py-2`}
                  rows={2}
                  maxLength={500}
                  value={draft.site_address ?? ''}
                  onChange={(e) => setDraft({ ...draft, site_address: e.target.value })}
                />
              </label>
              <label className="flex min-w-0 flex-1 basis-56 flex-col gap-1">
                <span className="genie-label">Site contact (name and phone)</span>
                <input className={field} maxLength={200} value={draft.site_contact ?? ''} onChange={(e) => setDraft({ ...draft, site_contact: e.target.value })} />
              </label>
            </div>
          )}
          {draftType && (
            <>
              {draftType.needs_serial && (
                <UnitPicker
                  api={api}
                  value={unitChoice}
                  onChange={setUnitChoice}
                  required
                  serviceType={draftType}
                  defaultKind={defaultUnitKind(draftType.code)}
                />
              )}
              {better && unitKind && (
                <div className="flex flex-col gap-2">
                  <KindNotice title={`A ${UNIT_KIND_LABEL[unitKind].toLowerCase()} normally goes to ${better.name}.`} next="Check this now: the service type cannot be changed later.">
                    Under {draftType.name} the job card may get no checklist, and then the technician cannot start the inspection.
                  </KindNotice>
                  <button type="button" className="genie-btn-secondary h-auto min-h-12 self-start py-2" onClick={() => setDraft({ ...draft, service_type_id: better.id })}>
                    Change to {better.name}
                  </button>
                </div>
              )}
              <VehiclePicker api={api} value={vehicleChoice} onChange={setVehicleChoice} required={draftType.needs_vehicle} />
              <JobCardForm value={draft} onChange={setDraft} serviceType={draftType} />
            </>
          )}
          <ErrorBox message={error} />
          <div className="flex gap-3">
            <button type="button" className="genie-btn-primary" onClick={create} disabled={saving || !draftType}>
              {saving ? 'Creating…' : 'Create job card'}
            </button>
            <button type="button" className="genie-btn-secondary" onClick={closeDraft} disabled={saving}>
              Cancel
            </button>
          </div>
        </section>
      ) : (
        <section className="genie-card">
          {/* Phone: title on its own row, then the two actions side by side at equal width; wider screens: one row, actions on the right. */}
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <h3 className="genie-card-title">Job cards</h3>
            <div className={`grid gap-3 sm:ml-auto sm:flex ${access.canManageJobCards ? 'grid-cols-2' : 'grid-cols-1'}`}>
              <button type="button" className="genie-btn-secondary w-full px-3 sm:w-auto sm:px-6" onClick={() => setScanning(true)}>
                Scan sticker
              </button>
              {access.canManageJobCards && (
                <button type="button" className="genie-btn-primary w-full px-3 sm:w-auto sm:px-6" onClick={() => newCardFor(null)}>
                  New job card
                </button>
              )}
            </div>
            {scanning && (
              <ScanDialog
                onTag={(tag) => {
                  setScanning(false);
                  setUnitTag(tag);
                }}
                onClose={() => setScanning(false)}
              />
            )}
          </div>
          <div className="flex flex-wrap items-end gap-4">
            <Field label="Search" className="basis-72">
              <input className={field} value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Job card no., reg. / chassis no., sticker tag, serial, customer" />
            </Field>
            <Field label="Service type" className="basis-44">
              <select className={field} value={serviceTypeId} onChange={(e) => setServiceTypeId(e.target.value)}>
                <option value="">All</option>
                {serviceTypes.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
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
                  {['Job card', 'Type', 'Vehicle / unit', 'Customer', 'Received', 'Provisional promise', 'Firm / revised', 'Delivered', 'Status'].map((h) => (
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
                    <td className="whitespace-nowrap py-2 pr-4">
                      {typeOf(c.service_type_id)?.name ?? '—'}
                      {visitKindLabel(c) && <span className="block text-xs text-genie-text-secondary">{visitKindLabel(c)}</span>}
                    </td>
                    <td className="py-2 pr-4">
                      {c.unit && (
                        <span className="block">
                          {c.unit.tag_no}
                          {c.unit.description && <span className="text-xs text-genie-text-secondary"> · {c.unit.description}</span>}
                        </span>
                      )}
                      {c.vehicle && <span className={c.unit ? 'block text-xs text-genie-text-secondary' : 'block'}>{vehicleNumber(c.vehicle)}</span>}
                      {c.vehicle?.make_model && <span className="block text-xs text-genie-text-secondary">{c.vehicle.make_model}</span>}
                    </td>
                    <td className="py-2 pr-4">
                      {c.customer_name}
                      {c.customer_phone && <span className="block text-xs text-genie-text-secondary">{c.customer_phone}</span>}
                    </td>
                    <td className="whitespace-nowrap py-2 pr-4">{formatDateTime(c.received_at)}</td>
                    <td className="whitespace-nowrap py-2 pr-4">{formatDateTime(c.expected_delivery_at)}</td>
                    <td className="whitespace-nowrap py-2 pr-4">
                      {formatDateTime(c.revised_delivery_at ?? c.firm_delivery_at ?? null)}
                      {(c.revised_delivery_at || c.firm_delivery_at) && <span className="block text-xs text-genie-text-secondary">{c.revised_delivery_at ? 'revised' : 'firm'}</span>}
                    </td>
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
