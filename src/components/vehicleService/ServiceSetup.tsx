import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { BranchSummary, ChecklistItem, ComponentSpare, DeviationReason, JobCardPhase, Login, PhaseLimit, ProblemType, ProblemTypeSpare, ServiceStage, ServiceType, ShopCalendar, ShopHours, NonProductiveReason, Technician, UnitKind, Vendor, VehicleModel, VehicleServiceApi, WaitingReason } from '../../lib/vehicleService/index.ts';
import { modelNameProblem, typedNotInList } from '../../lib/vehicleService/index.ts';
import type { AnswerChoice } from '../../lib/vehicleService/index.ts';
import { ANSWER_CHOICES, answerChoiceOf, answerFieldsOf, hasAction, isQuestion, DEFAULT_GST_PCT, PHASES, PHASE_LABEL, UNIT_KINDS, VISIT_KIND_SETS, visitKindSetKey, WEEKDAY_LABEL, componentLabel, fitsUnitKind, formatMinutes, rupees, shortTime, weeklyMinutes } from '../../lib/vehicleService/index.ts';
import { ConfirmButton, ErrorBox, Field, LinkButton, errorText, field } from './ui.tsx';

export interface ServiceSetupProps {
  api: VehicleServiceApi;
  /** Branch selected in the top bar; new technicians belong to it. */
  branchId: string | null;
  /** Open on this part and service type (default: the checklist of the first type). */
  initial?: { part: Part; typeId?: string };
}

type Part = 'checklist' | 'problems' | 'spares' | 'stages' | 'targets' | 'types' | 'technicians' | 'calendar' | 'vendors' | 'models' | 'reasons';

/** The parts of the set-up; perType = kept for each service type. */
const PARTS: Array<{ id: Part; label: string; perType: boolean }> = [
  { id: 'checklist', label: 'Checklist', perType: true },
  { id: 'problems', label: 'Problems', perType: true },
  { id: 'spares', label: 'Spares', perType: true },
  { id: 'stages', label: 'Stages', perType: true },
  { id: 'targets', label: 'Labour, time', perType: true },
  { id: 'technicians', label: 'Technicians', perType: false },
  { id: 'types', label: 'Service types', perType: false },
  { id: 'calendar', label: 'Calendar', perType: false },
  { id: 'vendors', label: 'Vendors', perType: false },
  { id: 'models', label: 'Models', perType: false },
  { id: 'reasons', label: 'Reasons', perType: false },
];
const PART_GRID = 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-6';

/** Equal-width choice tiles, as on New job card. */
function Tiles<T extends string>({ label, className, options, value, onChange }: { label: string; className: string; options: Array<{ id: T; label: string }>; value: T | null; onChange: (id: T) => void }) {
  return (
    <div className="flex flex-col gap-2">
      <span className="genie-label">{label}</span>
      <div className={`grid gap-2 ${className}`} role="radiogroup" aria-label={label}>
        {options.map((o) => {
          const on = o.id === value;
          return (
            <button key={o.id} type="button" role="radio" aria-checked={on} className={`${on ? 'genie-choice-selected' : 'genie-choice'} h-auto min-h-12 w-full min-w-0 px-2 py-2`} onClick={() => onChange(o.id)}>
              {on && <span aria-hidden="true">✓</span>}
              <span className="min-w-0 leading-[1.4]">{o.label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** One part of the set-up. A hidden part stays loaded, so typing that is not saved yet is not lost. */
const Panel = ({ on, children }: { on: boolean; children: React.ReactNode }) => <div className={on ? 'flex flex-col gap-6' : 'hidden'}>{children}</div>;

/**
 * Admin: service types (prefix, phases, what identifies the item), and per service type the stage list,
 * the problem catalog with checklists and the general checklist; technicians with the types they work on.
 * One part is shown at a time.
 */
export default function ServiceSetup({ api, branchId, initial }: ServiceSetupProps) {
  const [serviceTypes, setServiceTypes] = useState<ServiceType[]>([]);
  const [typeId, setTypeId] = useState<string | null>(initial?.typeId ?? null);
  const [part, setPart] = useState<Part>(initial?.part ?? 'checklist');
  const [newServiceType, setNewServiceType] = useState({ name: '', code: '' });
  const [allStages, setStages] = useState<ServiceStage[]>([]);
  const [technicians, setTechnicians] = useState<Technician[]>([]);
  const [allTypes, setTypes] = useState<ProblemType[]>([]);
  const [allItems, setItems] = useState<ChecklistItem[]>([]);
  const [allLimits, setLimits] = useState<PhaseLimit[]>([]);
  const [reasons, setReasons] = useState<DeviationReason[]>([]);
  const [calendars, setCalendars] = useState<ShopCalendar[]>([]);
  const [branches, setBranches] = useState<BranchSummary[]>([]);
  const [newReason, setNewReason] = useState('');
  const [openType, setOpenType] = useState<string | null>(null);
  const [openSpares, setOpenSpares] = useState<string | null>(null);
  const [allSpares, setSpares] = useState<ProblemTypeSpare[]>([]);
  const [priceList, setPriceList] = useState<ComponentSpare[]>([]);
  const [newType, setNewType] = useState({ name: '', hours: '', charge: '' });
  // KAN-122: which component's lists to show (service types with units: charger, controller, ...).
  const [component, setComponent] = useState<UnitKind | 'all'>('all');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [newStage, setNewStage] = useState('');
  const [newTech, setNewTech] = useState({ name: '', phone: '' });
  const [logins, setLogins] = useState<Login[]>([]);

  const load = useCallback(async () => {
    try {
      const [st, s, t, pt, ci, pl, dr, sc, br, ps, cs] = await Promise.all([
        api.listServiceTypes(true),
        api.listStages(true),
        api.listTechnicians(true),
        api.listProblemTypes(true),
        api.listChecklistItems(true),
        api.listPhaseLimits(),
        api.listDeviationReasons(true),
        api.listShopCalendars(),
        api.listBranches(),
        api.listProblemTypeSpares(),
        api.listComponentSpares(true),
      ]);
      setServiceTypes(st);
      setTypeId((cur) => (cur && st.some((x) => x.id === cur) ? cur : (st.find((x) => x.active) ?? st[0])?.id ?? null));
      setStages(s);
      setTechnicians(t);
      setTypes(pt);
      setItems(ci);
      setLimits(pl);
      setReasons(dr);
      setCalendars(sc);
      setBranches(br);
      setSpares(ps);
      setPriceList(cs);
    } catch (e) {
      setError(errorText(e));
    }
  }, [api]);

  useEffect(() => {
    load();
  }, [load]);

  // KAN-106: logins to link technicians to (admin directory; empty when not allowed).
  useEffect(() => {
    api
      .listLogins()
      .then(setLogins)
      .catch(() => setLogins([]));
  }, [api]);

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

  const serviceType = serviceTypes.find((t) => t.id === typeId) ?? null;
  const stages = allStages.filter((s) => s.service_type_id === typeId);
  const types = allTypes.filter((t) => t.service_type_id === typeId);
  const typeIds = new Set(types.map((t) => t.id));
  const limits = allLimits.filter((l) => l.service_type_id === typeId);
  const items = allItems.filter((i) => (i.problem_type_id === null ? i.service_type_id === typeId : typeIds.has(i.problem_type_id)));
  // KAN-122: service types with units keep problem types and general checks per component; new ones go to the chosen component.
  const byComponent = serviceType?.needs_serial ?? false;
  const shown = (x: { unit_kind: UnitKind | null }) => !byComponent || component === 'all' || fitsUnitKind(x, component);
  const newKind: UnitKind | null = byComponent && component !== 'all' ? component : null;

  // On a phone the chosen part starts below the tiles: bring it into view.
  const partTop = useRef<HTMLDivElement>(null);
  const choosePart = (id: Part) => {
    setPart(id);
    if (window.matchMedia('(max-width: 639px)').matches) requestAnimationFrame(() => partTop.current?.scrollIntoView({ block: 'start' }));
  };
  const parts = PARTS.filter((x) => x.id !== 'spares' || serviceType?.spares_at_repair);

  const saveType = (t: ServiceType, changes: Partial<ServiceType>) => run(() => api.saveServiceType({ id: t.id, name: t.name, ...changes }));
  const togglePhase = (t: ServiceType, phase: JobCardPhase) => {
    const phases = t.phases.includes(phase) ? t.phases.filter((p) => p !== phase) : [...t.phases, phase];
    if (phases.length === 0) return setError('A service type needs at least one phase.');
    saveType(t, { phases: PHASES.filter((p) => phases.includes(p)) });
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
      <section className="genie-card">
        <h3 className="genie-card-title">Service set-up{serviceType && PARTS.some((x) => x.id === part && x.perType) ? ` · ${serviceType.name}` : ''}</h3>
        {/* Same tiles as New job card: first the service type, then one part at a time (Figma Choice 331:68). */}
        <Tiles
          label="Service type"
          className="grid-cols-1 sm:grid-cols-2 lg:grid-cols-4"
          options={serviceTypes.map((t) => ({ id: t.id, label: t.active ? t.name : `${t.name} (not in use)` }))}
          value={typeId}
          onChange={(id) => {
            setTypeId(id);
            setOpenType(null);
            setOpenSpares(null);
            if (part === 'spares' && !serviceTypes.find((t) => t.id === id)?.spares_at_repair) setPart('checklist');
          }}
        />
        <Tiles label="Set up for this service type" className={PART_GRID} options={parts.filter((x) => x.perType)} value={part} onChange={choosePart} />
        <Tiles label="Set up for the whole workshop" className={PART_GRID} options={parts.filter((x) => !x.perType)} value={part} onChange={choosePart} />
      </section>
      <div ref={partTop} className="-mt-6 scroll-mt-20" />
      {/* Next to the part it belongs to: the chooser above can be off the screen. */}
      <ErrorBox message={error} />

      {byComponent && (part === 'checklist' || part === 'problems' || part === 'spares') && (
        <section className="genie-card">
          <h3 className="genie-card-title">Component · {serviceType?.name}</h3>
          <p className="text-xs text-genie-text-secondary">
            Job cards for {serviceType?.name.toLowerCase() ?? ''} offer only the problem types and general checks for their unit’s component, plus those for all components.
            Pick a component to see and add its lists; labour can be a fixed charge per problem type.
          </p>
          <div role="radiogroup" aria-label="Component" className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
            {(['all', ...UNIT_KINDS] as const).map((k) => {
              const selected = component === k;
              return (
                <button
                  key={k}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  className={selected ? 'genie-choice genie-choice-selected' : 'genie-choice'}
                  onClick={() => setComponent(k)}
                >
                  {selected && <span aria-hidden="true">✓ </span>}
                  {k === 'all' ? 'All' : componentLabel(k)}
                </button>
              );
            })}
          </div>
        </section>
      )}

      <Panel on={part === 'checklist'}>
      <section className="genie-card">
        <h3 className="genie-card-title">
          General checklist · {serviceType?.name}
          {byComponent && component !== 'all' && ` · ${componentLabel(component)}`}
        </h3>
        <p className="text-xs text-genie-text-secondary">
          Every new {serviceType?.name.toLowerCase() ?? ''} job card gets these checks, to find problems the customer did not mention
          {byComponent ? ' (only the checks for its unit’s component, and those for all components)' : ''}. Changes apply to job cards created afterwards.
          Write a check as a question by choosing Yes / No, and say which answer is a problem. With “Photo if problem” the technician must add a photo when the check fails.
          Give a check an action when the technician puts it right on the spot, at no charge (e.g. “Battery charge level” → “Charge the battery”).
          {serviceType?.uses_visit_kinds && ' Say which visits a check is for: problem attending only gets just the checks marked for it (a short safety list).'}
        </p>
        {typeId && (
          <ChecklistEditor
            items={items.filter((i) => i.problem_type_id === null && shown(i))}
            problemTypeId={null}
            serviceTypeId={typeId}
            byComponent={byComponent}
            newKind={newKind}
            byVisit={Boolean(serviceType?.uses_visit_kinds)}
            api={api}
            busy={busy}
            run={run}
          />
        )}
      </section>
      </Panel>

      <Panel on={part === 'problems'}>
      <section className="genie-card">
        <h3 className="genie-card-title">
          Problem types · {serviceType?.name}
          {byComponent && component !== 'all' && ` · ${componentLabel(component)}`}
        </h3>
        <p className="text-xs text-genie-text-secondary">
          The service advisor picks a type for each problem on a job card; the problem then gets the type’s checklist. Standard hours are the usual time to fix it,
          and the problem’s estimate starts from them. “Analysis” makes new problems of the type need an analysis (with a time budget) before they can be quoted.
          “Outsourced” makes new problems of the type go to a vendor by default (usual days away). “No spares” is for work that never needs parts
          (an adjustment, a software update): new problems of the type start as “Spares in hand / none needed” and do not wait for a spares check.
        </p>
        {types.filter(shown).length === 0 && <p className="text-sm text-genie-text-secondary">No problem types yet.</p>}
        {(() => {
          // KAN-241: hours are required to plan a problem; standard hours fill them in.
          const missing = types.filter(shown).filter((t) => t.active && t.standard_hours === null && !t.is_package).length;
          return missing > 0 ? (
            <p className="text-xs text-genie-warning-fg">
              {missing === 1 ? '1 problem type has' : `${missing} problem types have`} no standard hours: the advisor has to type the hours on every such problem before planning it.
            </p>
          ) : null;
        })()}
        <div className="flex flex-col gap-2">
          {types.filter(shown).map((t) => {
            const own = items.filter((i) => i.problem_type_id === t.id);
            return (
              <div key={t.id} className="rounded-genie-md border border-genie-border p-3">
                <div className="flex flex-wrap items-center gap-3 text-sm">
                  <span className={`font-medium ${t.active ? 'text-genie-text' : 'text-genie-text-secondary line-through'}`}>{t.name}</span>
                  <span className="text-genie-text-secondary">
                    {t.standard_hours === null ? <span className={t.active ? 'text-genie-warning-fg' : ''}>no standard hours</span> : `${t.standard_hours} h`} · {own.filter((i) => i.active).length} checks ·{' '}
                    {allSpares.filter((x) => x.problem_type_id === t.id).length} standard spares
                    {t.needs_analysis && ` · analysis first${t.analysis_hours ? ` (${t.analysis_hours} h)` : ''}`}
                    {t.is_outsourced && ` · outsourced${t.outsource_days ? ` (${t.outsource_days} days)` : ''}`}
                    {t.no_spares_needed && ' · no spares needed'}
                    {t.labour_charge !== null && ` · labour ${rupees(t.labour_charge)} fixed`}
                  </span>
                  {t.is_package && (
                    <span className={`genie-pill ${t.labour_charge === null ? 'border-genie-warning-border bg-genie-warning-bg text-genie-warning-fg' : 'border-genie-info-border bg-genie-info-bg text-genie-info-fg'}`}>
                      {t.labour_charge === null ? 'General service package · set its price with Labour charge' : `General service package · ${rupees(t.labour_charge)}`}
                    </span>
                  )}
                  {t.is_field_fee && (
                    // KAN-127: the travel fee added to every field service card.
                    <span className={`genie-pill ${t.labour_charge === null ? 'border-genie-warning-border bg-genie-warning-bg text-genie-warning-fg' : 'border-genie-info-border bg-genie-info-bg text-genie-info-fg'}`}>
                      {t.labour_charge === null ? 'Field visit charge · set the travel fee with Labour charge' : `Field visit charge · ${rupees(t.labour_charge)}`}
                    </span>
                  )}
                  {byComponent && (
                    <select
                      className="h-10 rounded-genie-md border border-genie-border-strong bg-genie-surface px-2 text-sm text-genie-text"
                      aria-label={`Component of ${t.name}`}
                      value={t.unit_kind ?? ''}
                      disabled={busy}
                      onChange={(e) => run(() => api.saveProblemType({ id: t.id, name: t.name, unit_kind: (e.target.value || null) as UnitKind | null }))}
                    >
                      <option value="">All components</option>
                      {UNIT_KINDS.map((k) => (
                        <option key={k} value={k}>
                          {componentLabel(k)}
                        </option>
                      ))}
                    </select>
                  )}
                  <span className="sm:ml-auto sm:whitespace-nowrap">
                    <LinkButton disabled={busy} onClick={() => setOpenSpares(openSpares === t.id ? null : t.id)}>
                      {openSpares === t.id ? 'Hide spares' : 'Spares'}
                    </LinkButton>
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
                    <LinkButton
                      disabled={busy}
                      onClick={() => {
                        const value = window.prompt('Fixed labour charge in ₹ before GST (empty = hours × the labour rate)', t.labour_charge === null ? '' : String(t.labour_charge));
                        if (value === null) return;
                        const charge = value.trim() === '' ? null : Number(value);
                        if (charge !== null && !(charge >= 0)) return setError('The labour charge must be an amount of 0 or more.');
                        run(() => api.saveProblemType({ id: t.id, name: t.name, labour_charge: charge }));
                      }}
                    >
                      Labour
                    </LinkButton>
                    <LinkButton
                      disabled={busy}
                      onClick={() => {
                        const value = window.prompt(
                          'Analysis before quoting: budget in hours (e.g. 1.5), or empty for no analysis by default',
                          t.needs_analysis ? String(t.analysis_hours ?? '') : '',
                        );
                        if (value === null) return;
                        if (value.trim() === '') return run(() => api.saveProblemType({ id: t.id, name: t.name, needs_analysis: false, analysis_hours: null }));
                        const hours = Number(value);
                        if (!(hours > 0)) return setError('The analysis budget must be more than 0 hours.');
                        run(() => api.saveProblemType({ id: t.id, name: t.name, needs_analysis: true, analysis_hours: hours }));
                      }}
                    >
                      Analysis
                    </LinkButton>
                    <LinkButton
                      disabled={busy}
                      onClick={() => {
                        const value = window.prompt(
                          'Outsourced to a vendor by default: usual days away (e.g. 3), or empty for done in the shop',
                          t.is_outsourced ? String(t.outsource_days ?? '') : '',
                        );
                        if (value === null) return;
                        if (value.trim() === '') return run(() => api.saveProblemType({ id: t.id, name: t.name, is_outsourced: false, outsource_days: null }));
                        const days = Number(value);
                        if (!(Number.isInteger(days) && days > 0)) return setError('Usual days away must be a whole number of days, more than 0.');
                        run(() => api.saveProblemType({ id: t.id, name: t.name, is_outsourced: true, outsource_days: days }));
                      }}
                    >
                      Outsourced
                    </LinkButton>
                    <LinkButton
                      disabled={busy}
                      onClick={() => run(() => api.saveProblemType({ id: t.id, name: t.name, no_spares_needed: !t.no_spares_needed }))}
                    >
                      {t.no_spares_needed ? 'Needs spares' : 'No spares'}
                    </LinkButton>
                    <LinkButton disabled={busy} danger={t.active} onClick={() => run(() => api.saveProblemType({ id: t.id, name: t.name, active: !t.active }))}>
                      {t.active ? 'Deactivate' : 'Activate'}
                    </LinkButton>
                  </span>
                </div>
                {openType === t.id && <ChecklistEditor items={own} problemTypeId={t.id} serviceTypeId={null} api={api} busy={busy} run={run} />}
                {openSpares === t.id && <StandardSparesEditor spares={allSpares.filter((x) => x.problem_type_id === t.id)} problemTypeId={t.id} api={api} busy={busy} run={run} onError={setError} />}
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
          <Field label="Labour charge ₹ (optional)" className="basis-44">
            <input className={field} type="number" min={0} step={1} value={newType.charge} onChange={(e) => setNewType({ ...newType, charge: e.target.value })} />
          </Field>
          <button
            type="button"
            className="genie-btn-secondary"
            disabled={busy || !newType.name.trim() || !typeId}
            onClick={async () => {
              const hours = newType.hours.trim() === '' ? null : Number(newType.hours);
              const charge = newType.charge.trim() === '' ? null : Number(newType.charge);
              if (charge !== null && !(charge >= 0)) return setError('The labour charge must be an amount of 0 or more.');
              if (
                typeId &&
                (await run(() => api.saveProblemType({ name: newType.name.trim(), standard_hours: hours, labour_charge: charge, unit_kind: newKind, service_type_id: typeId })))
              ) {
                setNewType({ name: '', hours: '', charge: '' });
              }
            }}
          >
            {newKind ? `Add ${componentLabel(newKind).toLowerCase()} problem type` : 'Add problem type'}
          </button>
        </div>
      </section>
      </Panel>

      <Panel on={part === 'spares'}>
      {serviceType?.spares_at_repair && typeId && (
        <PriceListSection
          serviceType={serviceType}
          items={priceList.filter((s) => s.service_type_id === typeId && shown(s))}
          byComponent={byComponent}
          newKind={newKind}
          component={byComponent && component !== 'all' ? component : null}
          api={api}
          busy={busy}
          run={run}
          onError={setError}
        />
      )}
      </Panel>

      <Panel on={part === 'stages'}>
      <section className="genie-card">
        <h3 className="genie-card-title">Service stages · {serviceType?.name}</h3>
        <p className="text-xs text-genie-text-secondary">
          The order here is the order offered on job cards. Deactivated stages stay on old job cards but are no longer offered. A stage that takes longer than its
          standard time (plus the tolerance under Labour, time) on a job card is recorded as a deviation. Technician stages (for example diagnosis, repair, testing) are the ones
          technicians start and finish on their phone (My work), in this order.
        </p>
        <div className="w-full overflow-x-auto">
          <table className="genie-rows w-full text-left text-sm">
            <tbody>
              {stages.map((s, i) => (
                <tr key={s.id} className="border-t border-genie-border">
                  <td className="w-10 py-2 pr-2 text-genie-text-secondary">{i + 1}.</td>
                  <td className={`py-2 pr-4 ${s.active ? 'text-genie-text' : 'text-genie-text-secondary line-through'}`}>{s.name}</td>
                  <td className="whitespace-nowrap py-2 pr-4 text-genie-text-secondary">
                    {s.standard_minutes === null ? 'no standard time' : `standard ${formatMinutes(Number(s.standard_minutes))}`}
                  </td>
                  <td className="whitespace-nowrap py-2 pr-4 text-genie-text-secondary">
                    {s.technician_stage ? 'technician stage' : 'advisor stage'}
                    {s.inspection_stage && ' · inspection'}
                  </td>
                  <td className="genie-row-actions min-w-[18rem] py-2 text-right text-sm">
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
                    <LinkButton
                      disabled={busy}
                      onClick={() => {
                        const value = window.prompt('Standard time in minutes, per job card and problem (empty = none)', s.standard_minutes === null ? '' : String(s.standard_minutes));
                        if (value === null) return;
                        const minutes = value.trim() === '' ? null : Number(value);
                        if (minutes !== null && !(minutes > 0)) return setError('Standard time must be more than 0 minutes.');
                        run(() => api.saveStage({ id: s.id, name: s.name, standard_minutes: minutes }));
                      }}
                    >
                      Time
                    </LinkButton>
                    <LinkButton disabled={busy} onClick={() => run(() => api.saveStage({ id: s.id, name: s.name, technician_stage: !s.technician_stage }))}>
                      {s.technician_stage ? 'Make advisor stage' : 'Make technician stage'}
                    </LinkButton>
                    {/* KAN-110: the stage that times the job card's inspection, one per service type. */}
                    <LinkButton
                      disabled={busy}
                      onClick={() =>
                        run(async () => {
                          if (!s.inspection_stage) {
                            const current = stages.find((x) => x.service_type_id === s.service_type_id && x.inspection_stage && x.id !== s.id);
                            if (current) await api.saveStage({ id: current.id, name: current.name, inspection_stage: false });
                          }
                          await api.saveStage({ id: s.id, name: s.name, inspection_stage: !s.inspection_stage });
                        })
                      }
                    >
                      {s.inspection_stage ? 'Not the inspection stage' : 'Make inspection stage'}
                    </LinkButton>
                    <LinkButton disabled={busy} danger={s.active} onClick={() => run(() => api.saveStage({ id: s.id, name: s.name, active: !s.active }))}>
                      {s.active ? 'Deactivate' : 'Activate'}
                    </LinkButton>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="flex flex-wrap items-end gap-4">
          <Field label="New stage" className="basis-72">
            <input className={field} value={newStage} onChange={(e) => setNewStage(e.target.value)} />
          </Field>
          <button
            type="button"
            className="genie-btn-secondary"
            disabled={busy || !newStage.trim() || !typeId}
            onClick={async () => {
              const sort = (stages.reduce((m, s) => Math.max(m, s.sort_order), 0) || 0) + 10;
              if (typeId && (await run(() => api.saveStage({ name: newStage.trim(), sort_order: sort, service_type_id: typeId })))) setNewStage('');
            }}
          >
            Add stage
          </button>
        </div>
      </section>
      </Panel>

      <Panel on={part === 'targets'}>
      {serviceType && (
        <TimelineTargets serviceType={serviceType} limits={limits} busy={busy} run={run} api={api} onError={setError} />
      )}

      {serviceType && <QuotationPricing serviceType={serviceType} busy={busy} run={run} api={api} onError={setError} />}
      </Panel>

      <Panel on={part === 'types'}>
      <section className="genie-card">
        <h3 className="genie-card-title">Service types</h3>
        <p className="text-xs text-genie-text-secondary">
          Each kind of job card has its own number series (prefix), phases, stages, problem types, general checklist and technicians. Taking a phase out
          moves open job cards in it to the next phase. The prefix cannot change once the type has job cards.
        </p>
        <div className="w-full overflow-x-auto">
          <table className="genie-rows w-full text-left text-sm">
            <thead>
              <tr className="text-genie-text-secondary">
                <th className="py-2 pr-4 font-medium">Service type</th>
                <th className="py-2 pr-4 font-medium">Prefix</th>
                <th className="py-2 pr-4 font-medium">Phases</th>
                <th className="py-2 pr-4 font-medium">Job card needs</th>
                <th className="py-2" />
              </tr>
            </thead>
            <tbody>
              {serviceTypes.map((t) => (
                <tr key={t.id} className="border-t border-genie-border align-top">
                  <td className={`py-2 pr-4 font-medium ${t.active ? 'text-genie-text' : 'text-genie-text-secondary line-through'}`}>{t.name}</td>
                  <td data-label="Prefix" className="py-2 pr-4 font-mono">{t.code}</td>
                  <td className="py-2 pr-4">
                    <div className="flex flex-wrap gap-x-3 gap-y-1">
                      {PHASES.map((ph) => (
                        <label key={ph} className="flex items-center gap-1 whitespace-nowrap">
                          <input type="checkbox" checked={t.phases.includes(ph)} disabled={busy} onChange={() => togglePhase(t, ph)} />
                          {PHASE_LABEL[ph]}
                        </label>
                      ))}
                    </div>
                  </td>
                  <td className="py-2 pr-4">
                    <div className="flex flex-col gap-1">
                      <label className="flex items-center gap-1 whitespace-nowrap">
                        <input type="checkbox" checked={t.needs_vehicle} disabled={busy} onChange={() => saveType(t, { needs_vehicle: !t.needs_vehicle })} />
                        Vehicle (reg. or chassis no.)
                      </label>
                      <label className="flex items-center gap-1 whitespace-nowrap">
                        <input type="checkbox" checked={t.needs_serial} disabled={busy} onChange={() => saveType(t, { needs_serial: !t.needs_serial })} />
                        Unit (sticker tag)
                      </label>
                      <label className="flex items-center gap-1 whitespace-nowrap">
                        <input type="checkbox" checked={t.spares_at_repair} disabled={busy} onChange={() => saveType(t, { spares_at_repair: !t.spares_at_repair })} />
                        Technician picks spares at repair
                      </label>
                    </div>
                  </td>
                  <td className="genie-row-actions whitespace-nowrap py-2 text-right">
                    <LinkButton
                      disabled={busy}
                      onClick={() => {
                        const name = rename(t, 'Service type name');
                        if (name) saveType(t, { name });
                      }}
                    >
                      Rename
                    </LinkButton>
                    <LinkButton
                      disabled={busy}
                      onClick={() => {
                        const code = window.prompt('Number prefix (1–5 capital letters)', t.code)?.trim().toUpperCase();
                        if (code && code !== t.code) saveType(t, { code });
                      }}
                    >
                      Prefix
                    </LinkButton>
                    <LinkButton disabled={busy} danger={t.active} onClick={() => saveType(t, { active: !t.active })}>
                      {t.active ? 'Deactivate' : 'Activate'}
                    </LinkButton>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="flex flex-wrap items-end gap-4">
          <Field label="New service type" className="basis-72">
            <input className={field} value={newServiceType.name} onChange={(e) => setNewServiceType({ ...newServiceType, name: e.target.value })} />
          </Field>
          <Field label="Prefix" className="basis-28">
            <input
              className={field}
              value={newServiceType.code}
              maxLength={5}
              onChange={(e) => setNewServiceType({ ...newServiceType, code: e.target.value.toUpperCase().replace(/[^A-Z]/g, '') })}
            />
          </Field>
          <button
            type="button"
            className="genie-btn-secondary"
            disabled={busy || !newServiceType.name.trim() || !newServiceType.code}
            onClick={async () => {
              const sort = serviceTypes.reduce((m, t) => Math.max(m, t.sort_order), 0) + 10;
              if (await run(() => api.saveServiceType({ name: newServiceType.name.trim(), code: newServiceType.code, sort_order: sort }))) {
                setNewServiceType({ name: '', code: '' });
              }
            }}
          >
            Add service type
          </button>
        </div>
      </section>
      </Panel>

      <Panel on={part === 'technicians'}>
      <section className="genie-card">
        <h3 className="genie-card-title">Technicians</h3>
        <p className="text-xs text-genie-text-secondary">
          The service advisor picks technicians on job cards of the service types ticked here. To let a technician use <strong>My work</strong> on their phone, link
          their login here and give that login the Service Technician role (Admin → users).
        </p>
        {technicians.length === 0 ? (
          <p className="text-sm text-genie-text-secondary">No technicians yet.</p>
        ) : (
          <div className="w-full overflow-x-auto">
            <table className="genie-rows w-full text-left text-sm">
              <tbody>
                {technicians.map((t) => (
                  <tr key={t.id} className="border-t border-genie-border">
                    <td className={`py-2 pr-4 ${t.active ? 'text-genie-text' : 'text-genie-text-secondary line-through'}`}>{t.name}</td>
                    <td className="py-2 pr-4 text-genie-text-secondary">{t.phone ?? '—'}</td>
                    <td className="py-2 pr-4">
                      <select
                        className="h-10 rounded-genie-md border border-genie-border-strong bg-genie-surface px-2 text-sm text-genie-text"
                        aria-label={`Login of ${t.name}`}
                        value={t.user_id ?? ''}
                        disabled={busy || (logins.length === 0 && !t.user_id)}
                        onChange={(e) => run(() => api.saveTechnician({ id: t.id, name: t.name, user_id: e.target.value || null }))}
                      >
                        <option value="">No login (no My work)</option>
                        {t.user_id && !logins.some((l) => l.id === t.user_id) && <option value={t.user_id}>Linked login</option>}
                        {logins.map((l) => (
                          <option key={l.id} value={l.id} disabled={technicians.some((o) => o.id !== t.id && o.user_id === l.id)}>
                            {l.full_name ? `${l.full_name} · ${l.email}` : l.email}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="py-2 pr-4">
                      <div className="flex flex-wrap gap-x-3 gap-y-1">
                        {serviceTypes.map((st) => (
                          <label key={st.id} className="flex items-center gap-1 whitespace-nowrap">
                            <input
                              type="checkbox"
                              checked={t.service_type_ids.includes(st.id)}
                              disabled={busy}
                              onChange={() =>
                                run(() =>
                                  api.saveTechnician({
                                    id: t.id,
                                    name: t.name,
                                    service_type_ids: t.service_type_ids.includes(st.id) ? t.service_type_ids.filter((x) => x !== st.id) : [...t.service_type_ids, st.id],
                                  }),
                                )
                              }
                            />
                            {st.name}
                          </label>
                        ))}
                      </div>
                    </td>
                    <td className="genie-row-actions whitespace-nowrap py-2 text-right">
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
          </div>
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
            className="genie-btn-secondary"
            disabled={busy || !newTech.name.trim()}
            onClick={async () => {
              const types = typeId ? [typeId] : [];
              if (await run(() => api.saveTechnician({ name: newTech.name.trim(), phone: newTech.phone.trim() || null, branch_id: branchId, service_type_ids: types }))) {
                setNewTech({ name: '', phone: '' });
              }
            }}
          >
            Add technician{serviceType ? ` (${serviceType.name})` : ''}
          </button>
        </div>
      </section>
      </Panel>

      <Panel on={part === 'calendar'}>
      <ShopCalendarSection calendars={calendars} branches={branches} busy={busy} run={run} api={api} onError={setError} />
      </Panel>

      <Panel on={part === 'vendors'}>
      <VendorsSection api={api} busy={busy} run={run} onError={setError} />
      </Panel>

      <Panel on={part === 'models'}>
      <VehicleModelsSection api={api} busy={busy} run={run} onError={setError} />
      </Panel>

      <Panel on={part === 'reasons'}>
      <WaitingReasonsSection api={api} busy={busy} run={run} />
      <NonProductiveReasonsSection api={api} busy={busy} run={run} />

      <section className="genie-card">
        <h3 className="genie-card-title">Deviation reasons</h3>
        <p className="text-xs text-genie-text-secondary">
          Offered when someone explains why a job card went past its planned time. Used for every service type. Deactivated reasons stay on old deviations.
        </p>
        <div className="w-full overflow-x-auto">
          <table className="genie-rows w-full text-left text-sm">
            <tbody>
              {reasons.map((r) => (
                <tr key={r.id} className="border-t border-genie-border">
                  <td className={`py-2 pr-4 ${r.active ? 'text-genie-text' : 'text-genie-text-secondary line-through'}`}>{r.name}</td>
                  <td className="genie-row-actions whitespace-nowrap py-2 text-right">
                    <LinkButton
                      disabled={busy}
                      onClick={() => {
                        const name = rename(r, 'Reason');
                        if (name) run(() => api.saveDeviationReason({ id: r.id, name }));
                      }}
                    >
                      Rename
                    </LinkButton>
                    <LinkButton disabled={busy} danger={r.active} onClick={() => run(() => api.saveDeviationReason({ id: r.id, name: r.name, active: !r.active }))}>
                      {r.active ? 'Deactivate' : 'Activate'}
                    </LinkButton>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="flex flex-wrap items-end gap-4">
          <Field label="New reason" className="basis-72">
            <input className={field} value={newReason} onChange={(e) => setNewReason(e.target.value)} />
          </Field>
          <button
            type="button"
            className="genie-btn-secondary"
            disabled={busy || !newReason.trim()}
            onClick={async () => {
              const sort = reasons.reduce((m, r) => Math.max(m, r.sort_order), 0) + 10;
              if (await run(() => api.saveDeviationReason({ name: newReason.trim(), sort_order: sort }))) setNewReason('');
            }}
          >
            Add reason
          </button>
        </div>
      </section>
      </Panel>
    </div>
  );
}

const TIME_ZONES = ['Asia/Kolkata', 'Asia/Dubai', 'Asia/Singapore', 'Asia/Colombo', 'Asia/Kathmandu', 'Europe/London', 'UTC'];

interface DayDraft {
  open: boolean;
  opens: string;
  closes: string;
  breakStart: string;
  breakEnd: string;
}

const draftOf = (calendar: ShopCalendar): Record<number, DayDraft> =>
  Object.fromEntries(
    [1, 2, 3, 4, 5, 6, 7].map((d) => {
      const h = calendar.hours.find((x) => x.weekday === d);
      return [d, h ? { open: true, opens: shortTime(h.opens), closes: shortTime(h.closes), breakStart: shortTime(h.break_start), breakEnd: shortTime(h.break_end) } : { open: false, opens: '09:00', closes: '18:00', breakStart: '', breakEnd: '' }];
    }),
  );

/** The hours to save, or a message saying what is wrong. Times 'HH:MM' compare as text. */
function hoursFromDraft(draft: Record<number, DayDraft>): ShopHours[] | string {
  const hours: ShopHours[] = [];
  for (const d of [1, 2, 3, 4, 5, 6, 7]) {
    const x = draft[d];
    if (!x.open) continue;
    const day = WEEKDAY_LABEL[d];
    if (!x.opens || !x.closes || x.closes <= x.opens) return `${day}: closing time must be after opening time.`;
    if (Boolean(x.breakStart) !== Boolean(x.breakEnd)) return `${day}: give both the start and the end of the break, or neither.`;
    if (x.breakStart && (x.breakStart < x.opens || x.breakEnd <= x.breakStart || x.breakEnd > x.closes)) return `${day}: the break must lie within the opening hours.`;
    hours.push({ weekday: d, opens: x.opens, closes: x.closes, break_start: x.breakStart || null, break_end: x.breakEnd || null });
  }
  return hours;
}

/** Shop calendar (KAN-100): opening hours, break and holidays; a default for all branches and optional branch calendars. */
function ShopCalendarSection({
  calendars,
  branches,
  busy,
  run,
  api,
  onError,
}: {
  calendars: ShopCalendar[];
  branches: BranchSummary[];
  busy: boolean;
  run: (action: () => Promise<unknown>) => Promise<boolean>;
  api: VehicleServiceApi;
  onError: (message: string) => void;
}) {
  const [chosen, setChosen] = useState<string | null>(null);
  const [newBranch, setNewBranch] = useState('');
  const fallback = calendars.find((c) => c.branch_id === null) ?? calendars[0] ?? null;
  const calendar = calendars.find((c) => c.id === chosen) ?? fallback;
  const branchName = (id: string | null) => (id === null ? 'Default (all branches)' : branches.find((b) => b.id === id)?.name ?? 'Branch');
  const withoutOwn = branches.filter((b) => !calendars.some((c) => c.branch_id === b.id));

  if (!calendar) {
    return (
      <section className="genie-card">
        <h3 className="genie-card-title">Shop calendar</h3>
        <p className="text-sm text-genie-text-secondary">No shop calendar found. Apply the shop calendar database update first.</p>
      </section>
    );
  }

  return (
    <section className="genie-card">
      <h3 className="genie-card-title">Shop calendar</h3>
      <p className="text-xs text-genie-text-secondary">
        Working hours used for phase limits, the &quot;due within 4 hours&quot; warnings and customer measures. Nights, closed days, holidays and the break do not count.
        Every branch uses the default unless it has its own calendar.
      </p>
      <div className="flex flex-wrap items-end gap-4">
        <Field label="Calendar" className="basis-64">
          <select className={field} value={calendar.id} onChange={(e) => setChosen(e.target.value)}>
            {[...calendars]
              .sort((a, b) => Number(a.branch_id !== null) - Number(b.branch_id !== null) || branchName(a.branch_id).localeCompare(branchName(b.branch_id)))
              .map((c) => (
                <option key={c.id} value={c.id}>
                  {branchName(c.branch_id)}
                </option>
              ))}
          </select>
        </Field>
        {calendar.branch_id !== null && (
          <ConfirmButton
            disabled={busy}
            question={`Delete the calendar of ${branchName(calendar.branch_id)}? The branch then uses the default.`}
            confirmLabel="Delete"
            onConfirm={() => run(() => api.deleteShopCalendar(calendar.id)).then((ok) => ok && setChosen(null))}
          >
            Delete this branch calendar
          </ConfirmButton>
        )}
        {withoutOwn.length > 0 && (
          <>
            <Field label="Give a branch its own calendar" className="basis-56">
              <select className={field} value={newBranch} onChange={(e) => setNewBranch(e.target.value)}>
                <option value="">Choose a branch…</option>
                {withoutOwn.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </Field>
            <button
              type="button"
              className="genie-btn-secondary"
              disabled={busy || !newBranch}
              onClick={async () => {
                if (await run(() => api.createBranchCalendar(newBranch))) setNewBranch('');
              }}
            >
              Create (copy of default)
            </button>
          </>
        )}
      </div>
      <CalendarEditor key={`${calendar.id}-${calendar.time_zone}-${JSON.stringify(calendar.hours)}`} calendar={calendar} busy={busy} run={run} api={api} onError={onError} />
      <HolidayEditor calendar={calendar} busy={busy} run={run} api={api} />
    </section>
  );
}

function CalendarEditor({
  calendar,
  busy,
  run,
  api,
  onError,
}: {
  calendar: ShopCalendar;
  busy: boolean;
  run: (action: () => Promise<unknown>) => Promise<boolean>;
  api: VehicleServiceApi;
  onError: (message: string) => void;
}) {
  const [draft, setDraft] = useState(() => draftOf(calendar));
  const [timeZone, setTimeZone] = useState(calendar.time_zone);
  const set = (d: number, changes: Partial<DayDraft>) => setDraft((cur) => ({ ...cur, [d]: { ...cur[d], ...changes } }));
  const result = hoursFromDraft(draft);
  const timeInput = (d: number, key: keyof Omit<DayDraft, 'open'>, label: string) => (
    <input type="time" aria-label={`${WEEKDAY_LABEL[d]} ${label}`} className={`${field} w-full sm:w-36`} value={draft[d][key]} disabled={busy || !draft[d].open} onChange={(e) => set(d, { [key]: e.target.value })} />
  );

  return (
    <>
      <div className="w-full overflow-x-auto">
        <table className="genie-rows text-left text-sm">
          <thead>
            <tr className="text-genie-text-secondary">
              {['Day', 'Open', 'Opens', 'Closes', 'Break from', 'Break to'].map((h) => (
                <th key={h} className="py-1 pr-4 font-medium">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {[1, 2, 3, 4, 5, 6, 7].map((d) => (
              <tr key={d} className="border-t border-genie-border">
                <td className="genie-row-half py-1 pr-4 font-medium text-genie-text">{WEEKDAY_LABEL[d]}</td>
                <td data-label="Open" className="genie-row-half py-1 pr-4">
                  <label className="flex items-center">
                    <input type="checkbox" aria-label={`${WEEKDAY_LABEL[d]} open`} checked={draft[d].open} disabled={busy} onChange={(e) => set(d, { open: e.target.checked })} />
                  </label>
                </td>
                <td data-label="Opens" className="genie-row-half py-1 pr-4">{timeInput(d, 'opens', 'opens')}</td>
                <td data-label="Closes" className="genie-row-half py-1 pr-4">{timeInput(d, 'closes', 'closes')}</td>
                <td data-label="Break from" className="genie-row-half py-1 pr-4">{timeInput(d, 'breakStart', 'break from')}</td>
                <td data-label="Break to" className="genie-row-half py-1 pr-4">{timeInput(d, 'breakEnd', 'break to')}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap items-end gap-4">
        <Field label="Time zone" className="basis-56">
          <input className={field} list="shop-time-zones" value={timeZone} disabled={busy} onChange={(e) => setTimeZone(e.target.value)} />
          <datalist id="shop-time-zones">
            {TIME_ZONES.map((z) => (
              <option key={z} value={z} />
            ))}
          </datalist>
        </Field>
        <span className="text-sm text-genie-text-secondary">{typeof result === 'string' ? result : `${formatMinutes(weeklyMinutes(result))} working time a week`}</span>
        <button
          type="button"
          className="genie-btn-secondary"
          disabled={busy}
          onClick={() => {
            if (typeof result === 'string') return onError(result);
            if (!timeZone.trim()) return onError('Enter a time zone, e.g. Asia/Kolkata.');
            run(() => api.saveShopCalendar(calendar.id, timeZone.trim(), result));
          }}
        >
          Save hours
        </button>
      </div>
    </>
  );
}

function HolidayEditor({ calendar, busy, run, api }: { calendar: ShopCalendar; busy: boolean; run: (action: () => Promise<unknown>) => Promise<boolean>; api: VehicleServiceApi }) {
  const [date, setDate] = useState('');
  const [name, setName] = useState('');
  return (
    <>
      <h4 className="font-semibold text-genie-text">Holidays</h4>
      {calendar.holidays.length === 0 ? (
        <p className="text-sm text-genie-text-secondary">No holidays entered.</p>
      ) : (
        <div className="w-full overflow-x-auto">
          <table className="genie-rows text-left text-sm">
            <tbody>
              {calendar.holidays.map((h) => (
                <tr key={h.holiday} className="border-t border-genie-border">
                  <td className="whitespace-nowrap py-1 pr-4 tabular-nums">{h.holiday}</td>
                  <td className="py-1 pr-4 text-genie-text">{h.name}</td>
                  <td className="py-1 text-right">
                    <LinkButton danger disabled={busy} onClick={() => run(() => api.deleteShopHoliday(calendar.id, h.holiday))}>
                      Remove
                    </LinkButton>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className="flex flex-wrap items-end gap-4">
        <Field label="Date" className="basis-40">
          <input className={field} type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
        <Field label="Name" className="basis-64">
          <input className={field} value={name} placeholder="e.g. Pongal" onChange={(e) => setName(e.target.value)} />
        </Field>
        <button
          type="button"
          className="genie-btn-secondary"
          disabled={busy || !date || !name.trim()}
          onClick={async () => {
            if (await run(() => api.addShopHoliday(calendar.id, date, name))) {
              setDate('');
              setName('');
            }
          }}
        >
          Add holiday
        </button>
      </div>
    </>
  );
}

/** Tolerance and phase limits of one service type; each field saves when it loses focus. */
function TimelineTargets({
  serviceType,
  limits,
  busy,
  run,
  api,
  onError,
}: {
  serviceType: ServiceType;
  limits: PhaseLimit[];
  busy: boolean;
  run: (action: () => Promise<unknown>) => Promise<boolean>;
  api: VehicleServiceApi;
  onError: (message: string) => void;
}) {
  const saveTolerance = (value: string) => {
    const pct = Number(value);
    if (value.trim() === '' || !(pct >= 0 && pct <= 100)) return onError('Tolerance must be between 0 and 100 %.');
    if (pct !== Number(serviceType.deviation_tolerance_pct)) run(() => api.saveServiceType({ id: serviceType.id, name: serviceType.name, deviation_tolerance_pct: pct }));
  };
  const saveBuffer = (value: string) => {
    const hours = Number(value);
    if (value.trim() === '' || !(hours >= 0 && hours < 1000)) return onError('The at-risk buffer must be 0 or more working hours.');
    if (hours !== Number(serviceType.at_risk_buffer_hours)) run(() => api.saveServiceType({ id: serviceType.id, name: serviceType.name, at_risk_buffer_hours: hours }));
  };
  const saveDays = (key: 'comeback_days' | 'follow_up_days', value: string) => {
    const days = value.trim() === '' ? null : Number(value);
    if (key === 'comeback_days' && days === null) return onError('The comeback window needs a number of days.');
    if (days !== null && !(Number.isInteger(days) && days > 0)) return onError('Days must be a whole number, more than 0.');
    const current = serviceType[key] === null ? null : Number(serviceType[key]);
    if (days !== current) run(() => api.saveServiceType({ id: serviceType.id, name: serviceType.name, [key]: days }));
  };
  /** KAN-109: thresholds for the suggested skill level. */
  const saveSkill = (key: 'skill_min_jobs' | 'skill_period_days' | 'skill_on_standard_pct' | 'skill_first_time_pct', value: string) => {
    const n = Number(value);
    const isPct = key === 'skill_on_standard_pct' || key === 'skill_first_time_pct';
    if (value.trim() === '' || (isPct ? !(n >= 0 && n <= 100) : !(Number.isInteger(n) && n > 0)))
      return onError(isPct ? 'A skill threshold must be between 0 and 100 %.' : 'Jobs and days must be a whole number, more than 0.');
    if (n !== Number(serviceType[key])) run(() => api.saveServiceType({ id: serviceType.id, name: serviceType.name, [key]: n }));
  };
  const saveLimit = (phase: JobCardPhase, value: string) => {
    const hours = value.trim() === '' ? null : Number(value);
    if (hours !== null && !(hours > 0)) return onError('A phase limit must be more than 0 hours (empty = no limit).');
    const current = limits.find((l) => l.phase === phase)?.limit_hours ?? null;
    if (hours !== (current === null ? null : Number(current))) run(() => api.savePhaseLimit(serviceType.id, phase, hours));
  };

  return (
    <section className="genie-card">
      <h3 className="genie-card-title">Timeline targets · {serviceType.name}</h3>
      <p className="text-xs text-genie-text-secondary">
        A stage, problem or phase that runs over its target by more than the tolerance is recorded as a deviation, and needs a reason before the job card can be
        closed. The at-risk buffer warns on the Priority board when a job card's slack drops below it. A repeat problem type within the comeback window
        is flagged as a possible comeback; the follow-up puts the customer on the Follow-ups screen that many days after delivery. Phase limits are shop working hours (Shop calendar) from entering to leaving the phase; leave empty for no limit. A delivery after the promised time is always a deviation.
      </p>
      <div className="flex flex-wrap items-end gap-4">
        <Field label="Tolerance (%)" className="basis-32">
          <input
            key={`tol-${serviceType.id}-${serviceType.deviation_tolerance_pct}`}
            className={field}
            type="number"
            min={0}
            max={100}
            step={1}
            defaultValue={serviceType.deviation_tolerance_pct}
            disabled={busy}
            onBlur={(e) => saveTolerance(e.target.value)}
          />
        </Field>
        <Field label="At-risk buffer (h)" className="basis-36">
          <input
            key={`buf-${serviceType.id}-${serviceType.at_risk_buffer_hours}`}
            className={field}
            type="number"
            min={0}
            step={0.5}
            defaultValue={serviceType.at_risk_buffer_hours}
            disabled={busy}
            title="Priority board: At risk when the projected finish leaves less than this many shop working hours before the promise"
            onBlur={(e) => saveBuffer(e.target.value)}
          />
        </Field>
        <Field label="Comeback window (days)" className="basis-44">
          <input
            key={`cb-${serviceType.id}-${serviceType.comeback_days}`}
            className={field}
            type="number"
            min={1}
            step={1}
            defaultValue={serviceType.comeback_days}
            disabled={busy}
            title="A repeat problem type on the same vehicle or unit within this many days of delivery is flagged as a possible comeback"
            onBlur={(e) => saveDays('comeback_days', e.target.value)}
          />
        </Field>
        <Field label="Follow-up after (days)" className="basis-44">
          <input
            key={`fu-${serviceType.id}-${serviceType.follow_up_days}`}
            className={field}
            type="number"
            min={1}
            step={1}
            defaultValue={serviceType.follow_up_days ?? ''}
            placeholder="No follow-up"
            disabled={busy}
            title="Days after delivery to call the customer (Follow-ups screen); empty = no follow-up"
            onBlur={(e) => saveDays('follow_up_days', e.target.value)}
          />
        </Field>
        {(
          [
            ['skill_min_jobs', 'Skill: min jobs', 1, 'Jobs of a problem type in the period before level 3 can be suggested; fewer = level 1'],
            ['skill_period_days', 'Skill: period (days)', 1, 'Days of finished work looked at for the suggested skill level'],
            ['skill_on_standard_pct', 'Skill: within standard (%)', 1, 'Share of timed jobs within standard time plus tolerance for a suggested level 3'],
            ['skill_first_time_pct', 'Skill: first-time-right (%)', 1, 'Share of jobs passing the final quality check the first time for a suggested level 3'],
          ] as const
        ).map(([key, label, step, title]) => (
          <Field key={key} label={label} className="basis-48">
            <input
              key={`${key}-${serviceType.id}-${serviceType[key]}`}
              className={field}
              type="number"
              min={key.endsWith('_pct') ? 0 : 1}
              max={key.endsWith('_pct') ? 100 : undefined}
              step={step}
              defaultValue={serviceType[key]}
              disabled={busy}
              title={title}
              onBlur={(e) => saveSkill(key, e.target.value)}
            />
          </Field>
        ))}
        {serviceType.phases.map((phase) => {
          const current = limits.find((l) => l.phase === phase)?.limit_hours ?? null;
          return (
            <Field key={phase} label={`${PHASE_LABEL[phase]} limit (h)`} className="basis-40">
              <input
                key={`${serviceType.id}-${phase}-${current}`}
                className={field}
                type="number"
                min={0}
                step={0.5}
                defaultValue={current ?? ''}
                placeholder="No limit"
                disabled={busy}
                onBlur={(e) => saveLimit(phase, e.target.value)}
              />
            </Field>
          );
        })}
      </div>
    </section>
  );
}

/**
 * KAN-125: the action of a general check, saved when the field is left; empty = a plain check
 * (answered OK / Not OK / N/A). With an action it is answered OK / Action started / Action done / Couldn't do it / N/A.
 */
function ActionInput({ item, disabled, onSave }: { item: ChecklistItem; disabled: boolean; onSave: (value: string | null) => void }) {
  const [value, setValue] = useState(item.action_label ?? '');
  useEffect(() => setValue(item.action_label ?? ''), [item.action_label]);
  const save = () => {
    const next = value.trim() || null;
    if (next !== (item.action_label ?? null)) onSave(next);
  };
  return (
    <input
      className={`${field} w-full min-w-[180px]`}
      aria-label={`Action if not right: ${item.label}`}
      placeholder="No action (plain check)"
      value={value}
      disabled={disabled}
      onChange={(e) => setValue(e.target.value)}
      onBlur={save}
      onKeyDown={(e) => e.key === 'Enter' && save()}
    />
  );
}

/** Items of one checklist (a problem type's, or the general one): add, rename, reorder, deactivate. */
function ChecklistEditor({
  items,
  problemTypeId,
  serviceTypeId,
  byComponent = false,
  newKind = null,
  byVisit = false,
  api,
  busy,
  run,
}: {
  items: ChecklistItem[];
  problemTypeId: string | null;
  /** Set for the general checklist of a service type (problemTypeId null). */
  serviceTypeId: string | null;
  /** KAN-122: general checks per component (charger, controller, ...): show and change each check's component. */
  byComponent?: boolean;
  /** KAN-122: component of new general checks; null = all components. */
  newKind?: UnitKind | null;
  /** KAN-126: general checks per visit kind (vehicle service): show and change which visits each check is for. */
  byVisit?: boolean;
  api: VehicleServiceApi;
  busy: boolean;
  run: (action: () => Promise<unknown>) => Promise<boolean>;
}) {
  const [label, setLabel] = useState('');
  const [visitSet, setVisitSet] = useState('all');
  const visitsOf = (key: string) => VISIT_KIND_SETS.find((s) => s.key === key)?.value ?? null;
  // KAN-125: a general check can carry an action (e.g. Charge the battery).
  const [action, setAction] = useState('');
  const [answer, setAnswer] = useState<AnswerChoice>('ok');
  const [photo, setPhoto] = useState(false);
  const general = problemTypeId === null;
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
    const item = { label: label.trim(), problem_type_id: problemTypeId, service_type_id: serviceTypeId, unit_kind: problemTypeId ? null : newKind, sort_order: next };
    // An action has its own answers, so it goes with neither a question nor a photo.
    const plain = answer === 'ok' && !photo;
    const extra = general ? { action_label: (plain && action.trim()) || null, ...(byVisit ? { visit_kinds: visitsOf(visitSet) } : {}) } : {};
    if (await run(() => api.saveChecklistItem({ ...item, ...answerFieldsOf(answer), photo_when_not_ok: photo, ...extra }))) {
      setLabel('');
      setAction('');
      setPhoto(false);
    }
  };

  return (
    <div className="mt-2 flex flex-col gap-2">
      {ordered.length === 0 ? (
        <p className="text-sm text-genie-text-secondary">No checks yet.</p>
      ) : (
        <div className="w-full overflow-x-auto">
          <table className="genie-rows w-full text-left text-sm">
            <tbody>
              {ordered.map((it, i) => (
                <tr key={it.id} className="border-t border-genie-border">
                  <td className="w-10 py-1.5 pr-2 text-genie-text-secondary">{i + 1}.</td>
                  <td className={`py-1.5 pr-4 ${it.active ? 'text-genie-text' : 'text-genie-text-secondary line-through'}`}>{it.label}</td>
                  {general && byVisit && (
                    <td className="py-1.5 pr-4">
                      <select
                        className={`${field} min-w-[200px]`}
                        aria-label={`Visits of ${it.label}`}
                        value={visitKindSetKey(it.visit_kinds)}
                        disabled={busy}
                        onChange={(e) => run(() => api.saveChecklistItem({ id: it.id, label: it.label, visit_kinds: visitsOf(e.target.value) }))}
                      >
                        {VISIT_KIND_SETS.map((s) => (
                          <option key={s.key} value={s.key}>
                            {s.label}
                          </option>
                        ))}
                      </select>
                    </td>
                  )}
                  <td className="py-1.5 pr-4">
                    {hasAction(it) ? (
                      <span className="text-genie-text-secondary">OK / action</span>
                    ) : (
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                        <select
                          className={`${field} min-w-[230px]`}
                          aria-label={`Answer of ${it.label}`}
                          value={answerChoiceOf(it)}
                          disabled={busy}
                          onChange={(e) => run(() => api.saveChecklistItem({ id: it.id, label: it.label, ...answerFieldsOf(e.target.value as AnswerChoice) }))}
                        >
                          {ANSWER_CHOICES.map((c) => (
                            <option key={c.value} value={c.value}>
                              {c.label}
                            </option>
                          ))}
                        </select>
                        <label className="flex items-center gap-1 whitespace-nowrap">
                          <input
                            type="checkbox"
                            aria-label={`Photo when ${it.label} is a problem`}
                            checked={Boolean(it.photo_when_not_ok)}
                            disabled={busy}
                            onChange={() => run(() => api.saveChecklistItem({ id: it.id, label: it.label, photo_when_not_ok: !it.photo_when_not_ok }))}
                          />
                          Photo if problem
                        </label>
                      </div>
                    )}
                  </td>
                  {general && (isQuestion(it) || it.photo_when_not_ok) && <td />}
                  {general && !isQuestion(it) && !it.photo_when_not_ok && (
                    <td className="py-1.5 pr-4">
                      <ActionInput item={it} disabled={busy} onSave={(value) => run(() => api.saveChecklistItem({ id: it.id, label: it.label, action_label: value }))} />
                    </td>
                  )}
                  {byComponent && (
                    <td className="py-1.5 pr-4">
                      <select
                        className="h-10 rounded-genie-md border border-genie-border-strong bg-genie-surface px-2 text-sm text-genie-text"
                        aria-label={`Component of ${it.label}`}
                        value={it.unit_kind ?? ''}
                        disabled={busy}
                        onChange={(e) => run(() => api.saveChecklistItem({ id: it.id, label: it.label, unit_kind: (e.target.value || null) as UnitKind | null }))}
                      >
                        <option value="">All components</option>
                        {UNIT_KINDS.map((k) => (
                          <option key={k} value={k}>
                            {componentLabel(k)}
                          </option>
                        ))}
                      </select>
                    </td>
                  )}
                  <td className="genie-row-actions whitespace-nowrap py-1.5 text-right">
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
        </div>
      )}
      <div className="flex flex-wrap items-end gap-3">
        <Field label="New check" className="min-w-[260px] flex-1">
          <input className={field} value={label} placeholder={answer === 'ok' ? 'e.g. Outer case clean' : 'e.g. Is the outer case free of cracks?'} onChange={(e) => setLabel(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && label.trim() && add()} />
        </Field>
        <Field label="Answer" className="min-w-[230px]">
          <select className={field} value={answer} onChange={(e) => setAnswer(e.target.value as AnswerChoice)}>
            {ANSWER_CHOICES.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </select>
        </Field>
        <label className="flex min-h-12 items-center gap-2 text-sm">
          <input type="checkbox" checked={photo} onChange={(e) => setPhoto(e.target.checked)} />
          Photo if problem
        </label>
        {general && byVisit && (
          <Field label="For visits" className="min-w-[200px]">
            <select className={field} value={visitSet} onChange={(e) => setVisitSet(e.target.value)}>
              {VISIT_KIND_SETS.map((s) => (
                <option key={s.key} value={s.key}>
                  {s.label}
                </option>
              ))}
            </select>
          </Field>
        )}
        {general && answer === 'ok' && !photo && (
          <Field label="Action if not right (optional)" className="min-w-[220px] flex-1">
            <input className={field} value={action} placeholder="e.g. Charge the battery" onChange={(e) => setAction(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && label.trim() && add()} />
          </Field>
        )}
        <button type="button" className="genie-btn-secondary" disabled={busy || !label.trim()} onClick={add}>
          {newKind && !problemTypeId ? `Add ${componentLabel(newKind).toLowerCase()} check` : 'Add check'}
        </button>
      </div>
    </div>
  );
}

/** Labour rate and GST used to prefill quotation labour lines (KAN-91). */
function QuotationPricing({
  serviceType,
  busy,
  run,
  api,
  onError,
}: {
  serviceType: ServiceType;
  busy: boolean;
  run: (action: () => Promise<unknown>) => Promise<boolean>;
  api: VehicleServiceApi;
  onError: (message: string) => void;
}) {
  const saveRate = (value: string) => {
    const rate = value.trim() === '' ? null : Number(value);
    if (rate !== null && !(rate >= 0)) return onError('The labour rate must be 0 or more (empty = not set).');
    const current = serviceType.labour_rate === null ? null : Number(serviceType.labour_rate);
    if (rate !== current) run(() => api.saveServiceType({ id: serviceType.id, name: serviceType.name, labour_rate: rate }));
  };
  const saveGst = (value: string) => {
    const pct = Number(value);
    if (value.trim() === '' || !(pct >= 0 && pct <= 100)) return onError('GST must be between 0 and 100 %.');
    if (pct !== Number(serviceType.labour_gst_pct)) run(() => api.saveServiceType({ id: serviceType.id, name: serviceType.name, labour_gst_pct: pct }));
  };
  return (
    <section className="genie-card">
      <h3 className="genie-card-title">Quotation pricing · {serviceType.name}</h3>
      <p className="text-xs text-genie-text-secondary">
        Quoted labour is hours × this rate (the advisor can change it on the quotation). Standard spares per problem type are set under Problems → Spares.
      </p>
      <div className="flex flex-wrap items-end gap-4">
        <Field label="Labour rate per hour (₹)" className="basis-48">
          <input
            key={`rate-${serviceType.id}-${serviceType.labour_rate}`}
            className={field}
            type="number"
            min={0}
            step={1}
            defaultValue={serviceType.labour_rate ?? ''}
            placeholder="Not set"
            disabled={busy}
            onBlur={(e) => saveRate(e.target.value)}
          />
        </Field>
        <Field label="GST on labour (%)" className="basis-36">
          <input
            key={`lgst-${serviceType.id}-${serviceType.labour_gst_pct}`}
            className={field}
            type="number"
            min={0}
            max={100}
            step={0.5}
            defaultValue={serviceType.labour_gst_pct}
            disabled={busy}
            onBlur={(e) => saveGst(e.target.value)}
          />
        </Field>
      </div>
    </section>
  );
}

/** Standard spares of a problem type, copied into a quotation with "Add standard lines" (KAN-91). */
function StandardSparesEditor({
  spares,
  problemTypeId,
  api,
  busy,
  run,
  onError,
}: {
  spares: ProblemTypeSpare[];
  problemTypeId: string;
  api: VehicleServiceApi;
  busy: boolean;
  run: (action: () => Promise<unknown>) => Promise<boolean>;
  onError: (message: string) => void;
}) {
  const empty = { description: '', part_no: '', quantity: '1', unit_price: '', gst_pct: String(DEFAULT_GST_PCT) };
  const [draft, setDraft] = useState(empty);
  const sorted = [...spares].sort((a, b) => a.sort_order - b.sort_order);
  const add = async () => {
    const quantity = Number(draft.quantity);
    const price = Number(draft.unit_price);
    const gst = Number(draft.gst_pct);
    if (!draft.description.trim()) return onError('Describe the spare.');
    if (!(quantity > 0)) return onError('Quantity must be more than 0.');
    if (draft.unit_price === '' || !(price >= 0)) return onError('Enter a unit price of 0 or more.');
    if (!(gst >= 0 && gst <= 100)) return onError('GST must be between 0 and 100 %.');
    const sort = sorted.reduce((m, x) => Math.max(m, x.sort_order), 0) + 10;
    const ok = await run(() =>
      api.saveProblemTypeSpare({ problem_type_id: problemTypeId, description: draft.description.trim(), part_no: draft.part_no.trim() || null, quantity, unit_price: price, gst_pct: gst, sort_order: sort }),
    );
    if (ok) setDraft(empty);
  };
  return (
    <div className="mt-3 flex flex-col gap-2 border-t border-genie-border pt-3">
      {sorted.length === 0 && <p className="text-sm text-genie-text-secondary">No standard spares yet.</p>}
      {sorted.length > 0 && (
        <div className="w-full overflow-x-auto">
          <table className="genie-rows w-full text-left text-sm">
            <thead>
              <tr className="text-genie-text-secondary">
                {['Spare', 'Part no', 'Qty', 'Unit price', 'GST', ''].map((h, i) => (
                  <th key={i} className={`py-1 pr-4 font-medium ${i >= 2 && i <= 4 ? 'text-right' : ''}`}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {sorted.map((x) => (
                <tr key={x.id} className="border-t border-genie-border">
                  <td className="py-1 pr-4">{x.description}</td>
                  <td data-label="Part no" className="py-1 pr-4">{x.part_no ?? '—'}</td>
                  <td data-label="Qty" className="py-1 pr-4 text-right tabular-nums">{Number(x.quantity)}</td>
                  <td data-label="Unit price" className="py-1 pr-4 text-right tabular-nums">{rupees(x.unit_price)}</td>
                  <td data-label="GST" className="py-1 pr-4 text-right tabular-nums">{Number(x.gst_pct)}%</td>
                  <td className="py-1 text-right">
                    <LinkButton
                      disabled={busy}
                      onClick={() => {
                        const value = window.prompt('Unit price (₹)', String(x.unit_price));
                        if (value === null) return;
                        const price = Number(value);
                        if (value.trim() === '' || !(price >= 0)) return onError('Enter a unit price of 0 or more.');
                        run(() => api.saveProblemTypeSpare({ id: x.id, problem_type_id: x.problem_type_id, description: x.description, unit_price: price }));
                      }}
                    >
                      Price
                    </LinkButton>
                    <ConfirmButton link danger disabled={busy} question={`Remove ${x.description}?`} confirmLabel="Remove" onConfirm={() => run(() => api.deleteProblemTypeSpare(x.id))}>
                      Remove
                    </ConfirmButton>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className="flex flex-wrap items-end gap-3">
        <Field label="Spare" className="min-w-[12rem] flex-1">
          <input className={field} value={draft.description} onChange={(e) => setDraft({ ...draft, description: e.target.value })} placeholder="e.g. Brake pads (front)" />
        </Field>
        <Field label="Part no" className="basis-28">
          <input className={field} value={draft.part_no} onChange={(e) => setDraft({ ...draft, part_no: e.target.value })} />
        </Field>
        <Field label="Qty" className="basis-20">
          <input className={field} type="number" min={0} step={1} value={draft.quantity} onChange={(e) => setDraft({ ...draft, quantity: e.target.value })} />
        </Field>
        <Field label="Unit price (₹)" className="basis-32">
          <input className={field} type="number" min={0} step={0.01} value={draft.unit_price} onChange={(e) => setDraft({ ...draft, unit_price: e.target.value })} />
        </Field>
        <Field label="GST %" className="basis-20">
          <input className={field} type="number" min={0} max={100} step={0.5} value={draft.gst_pct} onChange={(e) => setDraft({ ...draft, gst_pct: e.target.value })} />
        </Field>
        <button type="button" className="genie-btn-secondary" disabled={busy || !draft.description.trim()} onClick={add}>
          Add spare
        </button>
      </div>
    </div>
  );
}

type Run = (action: () => Promise<unknown>) => Promise<boolean>;

/** KAN-123: spares price list per component; technicians pick from it on My work during the repair. */
function PriceListSection({
  serviceType,
  items,
  byComponent,
  newKind,
  component,
  api,
  busy,
  run,
  onError,
}: {
  serviceType: ServiceType;
  items: ComponentSpare[];
  byComponent: boolean;
  newKind: UnitKind | null;
  component: UnitKind | null;
  api: VehicleServiceApi;
  busy: boolean;
  run: Run;
  onError: (message: string) => void;
}) {
  const empty = { description: '', part_no: '', unit_price: '', gst_pct: String(DEFAULT_GST_PCT) };
  const [draft, setDraft] = useState(empty);
  const sorted = [...items].sort((a, b) => Number(b.active) - Number(a.active) || a.description.localeCompare(b.description));
  const add = async () => {
    const price = Number(draft.unit_price);
    const gst = Number(draft.gst_pct);
    if (!draft.description.trim()) return onError('Describe the spare.');
    if (draft.unit_price === '' || !(price >= 0)) return onError('Enter a unit price of 0 or more.');
    if (!(gst >= 0 && gst <= 100)) return onError('GST must be between 0 and 100 %.');
    const ok = await run(() =>
      api.saveComponentSpare({ service_type_id: serviceType.id, unit_kind: newKind, description: draft.description.trim(), part_no: draft.part_no.trim() || null, unit_price: price, gst_pct: gst }),
    );
    if (ok) setDraft(empty);
  };
  const save = (x: ComponentSpare, changes: Partial<ComponentSpare>) => run(() => api.saveComponentSpare({ id: x.id, description: x.description, ...changes }));

  return (
    <section className="genie-card">
      <h3 className="genie-card-title">
        Spares price list · {serviceType.name}
        {component && ` · ${componentLabel(component)}`}
      </h3>
      <p className="text-xs text-genie-text-secondary">
        Technicians pick spares from this list on My work as they fit them; the price and GST come from here and they cannot change them. The advisor or Accounts
        can still correct a line in Charges before billing. A price change applies to spares fitted afterwards.
      </p>
      {sorted.length === 0 ? (
        <p className="text-sm text-genie-text-secondary">No spares on the list yet.</p>
      ) : (
        <div className="w-full overflow-x-auto">
          <table className="genie-rows w-full text-left text-sm">
            <thead>
              <tr className="text-genie-text-secondary">
                {['Spare', 'Part no', ...(byComponent ? ['Component'] : []), 'Unit price', 'GST', ''].map((h, i) => (
                  <th key={i} className={`py-1 pr-4 font-medium ${h === 'Unit price' || h === 'GST' ? 'text-right' : ''}`}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {sorted.map((x) => (
                <tr key={x.id} className="border-t border-genie-border">
                  <td className={`py-1 pr-4 ${x.active ? 'text-genie-text' : 'text-genie-text-secondary line-through'}`}>{x.description}</td>
                  <td data-label="Part no" className="py-1 pr-4">{x.part_no ?? '—'}</td>
                  {byComponent && (
                    <td className="py-1 pr-4">
                      <select
                        className="h-10 rounded-genie-md border border-genie-border-strong bg-genie-surface px-2 text-sm text-genie-text"
                        aria-label={`Component of ${x.description}`}
                        value={x.unit_kind ?? ''}
                        disabled={busy}
                        onChange={(e) => save(x, { unit_kind: (e.target.value || null) as UnitKind | null })}
                      >
                        <option value="">All components</option>
                        {UNIT_KINDS.map((k) => (
                          <option key={k} value={k}>
                            {componentLabel(k)}
                          </option>
                        ))}
                      </select>
                    </td>
                  )}
                  <td data-label="Unit price" className="py-1 pr-4 text-right tabular-nums">{rupees(x.unit_price)}</td>
                  <td data-label="GST" className="py-1 pr-4 text-right tabular-nums">{Number(x.gst_pct)}%</td>
                  <td className="genie-row-actions whitespace-nowrap py-1 text-right">
                    <LinkButton
                      disabled={busy}
                      onClick={() => {
                        const value = window.prompt('Unit price (₹, before GST)', String(x.unit_price));
                        if (value === null) return;
                        const price = Number(value);
                        if (value.trim() === '' || !(price >= 0)) return onError('Enter a unit price of 0 or more.');
                        save(x, { unit_price: price });
                      }}
                    >
                      Price
                    </LinkButton>
                    <LinkButton disabled={busy} danger={x.active} onClick={() => save(x, { active: !x.active })}>
                      {x.active ? 'Deactivate' : 'Activate'}
                    </LinkButton>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className="flex flex-wrap items-end gap-3">
        <Field label="Spare" className="min-w-[12rem] flex-1">
          <input className={field} value={draft.description} onChange={(e) => setDraft({ ...draft, description: e.target.value })} placeholder="e.g. MOSFET IRF3205" />
        </Field>
        <Field label="Part no" className="basis-28">
          <input className={field} value={draft.part_no} onChange={(e) => setDraft({ ...draft, part_no: e.target.value })} />
        </Field>
        <Field label="Unit price (₹)" className="basis-32">
          <input className={field} type="number" min={0} step={0.01} value={draft.unit_price} onChange={(e) => setDraft({ ...draft, unit_price: e.target.value })} />
        </Field>
        <Field label="GST %" className="basis-20">
          <input className={field} type="number" min={0} max={100} step={0.5} value={draft.gst_pct} onChange={(e) => setDraft({ ...draft, gst_pct: e.target.value })} />
        </Field>
        <button type="button" className="genie-btn-secondary" disabled={busy || !draft.description.trim()} onClick={add}>
          {newKind ? `Add ${componentLabel(newKind).toLowerCase()} spare` : 'Add spare'}
        </button>
      </div>
    </section>
  );
}

/** Outside vendors for outsourced work (KAN-92). */
function VendorsSection({ api, busy, run, onError }: { api: VehicleServiceApi; busy: boolean; run: Run; onError: (message: string) => void }) {
  const [vendors, setVendors] = useState<Vendor[]>([]);
  const [draft, setDraft] = useState({ name: '', contact: '', phone: '', days: '' });
  const reload = useCallback(() => api.listVendors(true).then(setVendors).catch(() => setVendors([])), [api]);
  useEffect(() => {
    reload();
  }, [reload]);
  const save = async (vendor: Partial<Vendor> & { name: string }) => {
    const ok = await run(() => api.saveVendor(vendor));
    if (ok) await reload();
    return ok;
  };
  const add = async () => {
    const days = draft.days.trim() === '' ? null : Number(draft.days);
    if (days !== null && !(Number.isInteger(days) && days > 0)) return onError('Usual days must be a whole number, more than 0.');
    if (await save({ name: draft.name.trim(), contact_name: draft.contact.trim() || null, phone: draft.phone.trim() || null, usual_days: days })) setDraft({ name: '', contact: '', phone: '', days: '' });
  };
  return (
    <section className="genie-card">
      <h3 className="genie-card-title">Vendors</h3>
      <p className="text-xs text-genie-text-secondary">
        Outside vendors for outsourced work. Picked on a problem when the work is sent out; their usual days suggest the due-back date. Deactivated vendors stay on old job
        cards.
      </p>
      <div className="w-full overflow-x-auto">
        <table className="genie-rows w-full text-left text-sm">
          <tbody>
            {vendors.map((v) => (
              <tr key={v.id} className="border-t border-genie-border">
                <td className={`py-2 pr-4 ${v.active ? 'text-genie-text' : 'text-genie-text-secondary line-through'}`}>{v.name}</td>
                <td className="py-2 pr-4 text-genie-text-secondary">{[v.contact_name, v.phone].filter(Boolean).join(' · ') || '—'}</td>
                <td className="py-2 pr-4 text-genie-text-secondary">{v.usual_days ? `${v.usual_days} days usually` : ''}</td>
                <td className="genie-row-actions whitespace-nowrap py-2 text-right">
                  <LinkButton
                    disabled={busy}
                    onClick={() => {
                      const name = window.prompt('Vendor name', v.name)?.trim();
                      if (!name) return;
                      const phone = window.prompt('Phone (empty for none)', v.phone ?? '');
                      if (phone === null) return;
                      const days = window.prompt('Usual days away (empty for unknown)', v.usual_days ? String(v.usual_days) : '');
                      if (days === null) return;
                      const n = days.trim() === '' ? null : Number(days);
                      if (n !== null && !(Number.isInteger(n) && n > 0)) return onError('Usual days must be a whole number, more than 0.');
                      save({ id: v.id, name, phone: phone.trim() || null, usual_days: n });
                    }}
                  >
                    Edit
                  </LinkButton>
                  <LinkButton disabled={busy} danger={v.active} onClick={() => save({ id: v.id, name: v.name, active: !v.active })}>
                    {v.active ? 'Deactivate' : 'Activate'}
                  </LinkButton>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap items-end gap-4">
        <Field label="New vendor" className="basis-56">
          <input className={field} value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
        </Field>
        <Field label="Contact person" className="basis-48">
          <input className={field} value={draft.contact} onChange={(e) => setDraft({ ...draft, contact: e.target.value })} />
        </Field>
        <Field label="Phone" className="basis-40">
          <input className={field} value={draft.phone} onChange={(e) => setDraft({ ...draft, phone: e.target.value })} />
        </Field>
        <Field label="Usual days" className="basis-28">
          <input className={field} type="number" min={1} step={1} value={draft.days} onChange={(e) => setDraft({ ...draft, days: e.target.value })} />
        </Field>
        <button type="button" className="genie-btn-secondary" disabled={busy || !draft.name.trim()} onClick={add}>
          Add vendor
        </button>
      </div>
    </section>
  );
}

/**
 * KAN-239: the vehicle makes and models offered on the vehicle form. Retire instead of delete; vehicles keep the
 * text they were saved with. Makes typed under "Other" that the list lacks are offered to add.
 */
function VehicleModelsSection({ api, busy, run, onError }: { api: VehicleServiceApi; busy: boolean; run: Run; onError: (message: string) => void }) {
  const [models, setModels] = useState<VehicleModel[]>([]);
  const [typed, setTyped] = useState<(string | null)[]>([]);
  const [name, setName] = useState('');
  const [renaming, setRenaming] = useState<{ id: string; name: string } | null>(null);
  const reload = useCallback(async () => {
    setModels(await api.listVehicleModels(true).catch(() => []));
    setTyped(await api.listTypedMakeModels().catch(() => []));
  }, [api]);
  useEffect(() => {
    reload();
  }, [reload]);
  const save = async (model: Partial<VehicleModel> & { name: string }) => {
    const problem = modelNameProblem(model.name, models, model.id);
    if (problem) {
      onError(problem);
      return false;
    }
    const ok = await run(() => api.saveVehicleModel(model));
    if (ok) await reload();
    return ok;
  };
  const missing = typedNotInList(typed, models);
  return (
    <section className="genie-card">
      <h3 className="genie-card-title">Vehicle makes and models</h3>
      <p className="text-xs text-genie-text-secondary">
        Offered on the vehicle form, with Other to type one not in the list. Retire a model instead of deleting it; vehicles keep the text they were saved with.
      </p>
      {models.length > 0 && (
        <ul className="flex flex-col">
          {models.map((m) => (
            <li key={m.id} className="flex flex-wrap items-center gap-3 border-t border-genie-border py-2">
              {renaming?.id === m.id ? (
                <>
                  <input className={`${field} basis-56`} aria-label="New name" value={renaming.name} onChange={(e) => setRenaming({ id: m.id, name: e.target.value })} />
                  <button
                    type="button"
                    className="genie-btn-secondary"
                    disabled={busy || !renaming.name.trim()}
                    onClick={async () => {
                      if (await save({ id: m.id, name: renaming.name })) setRenaming(null);
                    }}
                  >
                    Save
                  </button>
                  <LinkButton onClick={() => setRenaming(null)}>Cancel</LinkButton>
                </>
              ) : (
                <>
                  <span className={`text-sm ${m.active ? 'text-genie-text' : 'text-genie-text-secondary line-through'}`}>{m.name}</span>
                  {!m.active && <span className="text-xs text-genie-text-secondary">retired</span>}
                  <span className="ml-auto flex gap-1">
                    <LinkButton disabled={busy} onClick={() => setRenaming({ id: m.id, name: m.name })}>
                      Rename
                    </LinkButton>
                    <LinkButton disabled={busy} danger={m.active} onClick={() => save({ id: m.id, name: m.name, active: !m.active })}>
                      {m.active ? 'Retire' : 'Activate'}
                    </LinkButton>
                  </span>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap items-end gap-4">
        <Field label="New make / model" className="basis-56">
          <input className={field} value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Ather 450X" />
        </Field>
        <button
          type="button"
          className="genie-btn-secondary"
          disabled={busy || !name.trim()}
          onClick={async () => {
            if (await save({ name })) setName('');
          }}
        >
          Add make / model
        </button>
      </div>
      {missing.length > 0 && (
        <div className="flex flex-col gap-2">
          <h4 className="text-sm font-medium text-genie-text">Typed on vehicles, not in the list</h4>
          <ul className="flex flex-col">
            {missing.map((t) => (
              <li key={t.name} className="flex flex-wrap items-center gap-3 border-t border-genie-border py-2">
                <span className="text-sm text-genie-text">{t.name}</span>
                <span className="text-xs text-genie-text-secondary">
                  {t.vehicles} vehicle{t.vehicles === 1 ? '' : 's'}
                </span>
                <span className="ml-auto">
                  <LinkButton disabled={busy} onClick={() => save({ name: t.name })}>
                    Add to list
                  </LinkButton>
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

/** Why an open job card is waiting, when it is not obvious (KAN-92). */
function WaitingReasonsSection({ api, busy, run }: { api: VehicleServiceApi; busy: boolean; run: Run }) {
  const [reasons, setReasons] = useState<WaitingReason[]>([]);
  const [name, setName] = useState('');
  const reload = useCallback(() => api.listWaitingReasons(true).then(setReasons).catch(() => setReasons([])), [api]);
  useEffect(() => {
    reload();
  }, [reload]);
  const save = async (reason: Partial<WaitingReason> & { name: string }) => {
    const ok = await run(() => api.saveWaitingReason(reason));
    if (ok) await reload();
    return ok;
  };
  return (
    <section className="genie-card">
      <h3 className="genie-card-title">Waiting reasons</h3>
      <p className="text-xs text-genie-text-secondary">
        Offered when an advisor records why a job card is waiting and the reason is not already clear from spares, the vendor or the customer&apos;s decision. Shown on
        the Priority board and counted in Customer measures.
      </p>
      <div className="w-full overflow-x-auto">
        <table className="genie-rows w-full text-left text-sm">
          <tbody>
            {reasons.map((r) => (
              <tr key={r.id} className="border-t border-genie-border">
                <td className={`py-2 pr-4 ${r.active ? 'text-genie-text' : 'text-genie-text-secondary line-through'}`}>{r.name}</td>
                <td className="genie-row-actions whitespace-nowrap py-2 text-right">
                  <LinkButton
                    disabled={busy}
                    onClick={() => {
                      const next = window.prompt('Waiting reason', r.name)?.trim();
                      if (next && next !== r.name) save({ id: r.id, name: next });
                    }}
                  >
                    Rename
                  </LinkButton>
                  <LinkButton disabled={busy} danger={r.active} onClick={() => save({ id: r.id, name: r.name, active: !r.active })}>
                    {r.active ? 'Deactivate' : 'Activate'}
                  </LinkButton>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap items-end gap-4">
        <Field label="New waiting reason" className="basis-72">
          <input className={field} value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <button
          type="button"
          className="genie-btn-secondary"
          disabled={busy || !name.trim()}
          onClick={async () => {
            const sort = reasons.reduce((m, r) => Math.max(m, r.sort_order), 0) + 10;
            if (await save({ name: name.trim(), sort_order: sort })) setName('');
          }}
        >
          Add reason
        </button>
      </div>
    </section>
  );
}

function NonProductiveReasonsSection({ api, busy, run }: { api: VehicleServiceApi; busy: boolean; run: Run }) {
  const [reasons, setReasons] = useState<NonProductiveReason[]>([]);
  const [name, setName] = useState('');
  const [editing, setEditing] = useState<{ id: string; name: string } | null>(null);
  const reload = useCallback(() => api.listNonProductiveReasons(true).then(setReasons).catch(() => setReasons([])), [api]);
  useEffect(() => {
    reload();
  }, [reload]);
  const save = async (reason: Partial<NonProductiveReason> & { name: string }) => {
    const ok = await run(() => api.saveNonProductiveReason(reason));
    if (ok) await reload();
    return ok;
  };
  return (
    <section className="genie-card">
      <h3 className="genie-card-title">Non-productive reasons</h3>
      <p className="text-xs text-genie-text-secondary">
        Offered on My work when a technician is not on a job, e.g. waiting for a job, training or cleaning. Counted as non-productive time on Technician time; the
        biggest reasons are the waste to remove first.
      </p>
      <div className="w-full overflow-x-auto">
        <table className="genie-rows w-full text-left text-sm">
          <tbody>
            {reasons.map((r) => (
              <tr key={r.id} className="border-t border-genie-border">
                <td className={`py-2 pr-4 ${r.active ? 'text-genie-text' : 'text-genie-text-secondary line-through'}`}>
                  {editing?.id === r.id ? (
                    <input className={field} aria-label="Reason name" value={editing.name} onChange={(e) => setEditing({ id: r.id, name: e.target.value })} />
                  ) : (
                    r.name
                  )}
                </td>
                <td className="genie-row-actions whitespace-nowrap py-2 text-right">
                  {editing?.id === r.id ? (
                    <>
                      <LinkButton
                        disabled={busy || !editing.name.trim()}
                        onClick={async () => {
                          if (editing.name.trim() === r.name || (await save({ id: r.id, name: editing.name.trim() }))) setEditing(null);
                        }}
                      >
                        Save
                      </LinkButton>
                      <LinkButton onClick={() => setEditing(null)}>Cancel</LinkButton>
                    </>
                  ) : (
                    <LinkButton disabled={busy} onClick={() => setEditing({ id: r.id, name: r.name })}>
                      Rename
                    </LinkButton>
                  )}
                  <LinkButton disabled={busy} danger={r.active} onClick={() => save({ id: r.id, name: r.name, active: !r.active })}>
                    {r.active ? 'Deactivate' : 'Activate'}
                  </LinkButton>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap items-end gap-4">
        <Field label="New non-productive reason" className="basis-72">
          <input className={field} value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <button
          type="button"
          className="genie-btn-secondary"
          disabled={busy || !name.trim()}
          onClick={async () => {
            const sort = reasons.reduce((m, r) => Math.max(m, r.sort_order), 0) + 10;
            if (await save({ name: name.trim(), sort_order: sort })) setName('');
          }}
        >
          Add reason
        </button>
      </div>
    </section>
  );
}
