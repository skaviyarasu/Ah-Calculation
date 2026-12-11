import React, { useCallback, useEffect, useMemo, useState } from 'react';
import type {
  ProblemType,
  ServiceType,
  InspectionJob,
  SkillJob,
  SkillLevel,
  SkillLevelRecord,
  SkillMeasure,
  SkillPlan,
  Technician,
  VehicleServiceAccess,
  VehicleServiceApi,
} from '../../lib/vehicleService/index.ts';
import {
  PLAN_STATE_LABEL,
  SKILL_LEVELS,
  SKILL_LEVEL_LABEL,
  buildInspectionJobs,
  buildSkillJobs,
  currentLevels,
  inspectionTotal,
  formatMinutes,
  levelHistory,
  measureSkills,
  monthlyTrend,
  planState,
  plansNeedingReview,
  share,
  skillKey,
  suggestLevel,
  technicianTotal,
} from '../../lib/vehicleService/index.ts';
import { ErrorBox, Field, KindNotice, errorText, field, formatDateTime } from './ui.tsx';

export interface TechnicianSkillsProps {
  api: VehicleServiceApi;
  access: VehicleServiceAccess;
  /** Open this technician and problem type on load (Plans to review links, UI audit). */
  initialSelection?: { technicianId: string; problemTypeId: string };
}

const DAY = 86400000;
const isoDate = (d: Date) => d.toISOString().slice(0, 10);
const pct = (part: number, whole: number) => {
  const s = share(part, whole);
  return s === null ? '—' : `${Math.round(s * 100)}%`;
};
/** "5 h 10 min of 4 h (129%)": logged time against standard on timed jobs. */
const timeVsStandard = (m: SkillMeasure) =>
  m.timed === 0 ? '—' : `${formatMinutes(m.actualMinutes)} of ${formatMinutes(m.standardMinutes)} (${Math.round((m.actualMinutes / m.standardMinutes) * 100)}%)`;
/** Trend months shown on the performance cards. */
const TREND_MONTHS = 6;
const PERIODS = [30, 90, 180] as const;
const GOOD_PILL = 'genie-pill border-genie-success-border bg-genie-success-bg text-genie-success-fg';
const WARN_PILL = 'genie-pill border-genie-warning-border bg-genie-warning-bg text-genie-warning-fg';

/**
 * Technician skills (KAN-109, TPS multi-skill chart): each technician's level per problem type,
 * the evidence from finished work, improvement plans, and each technician's numbers against the
 * standard and their own trend. Technicians are listed by name; nothing ranks them (NFR-APP-009 17f).
 */
export default function TechnicianSkills({ api, access, initialSelection }: TechnicianSkillsProps) {
  const canDecide = access.canManageJobCards || access.isAdmin;
  const [serviceTypes, setServiceTypes] = useState<ServiceType[]>([]);
  const [problemTypes, setProblemTypes] = useState<ProblemType[]>([]);
  const [technicians, setTechnicians] = useState<Technician[]>([]);
  const [records, setRecords] = useState<SkillLevelRecord[]>([]);
  const [plans, setPlans] = useState<SkillPlan[]>([]);
  const [jobs, setJobs] = useState<SkillJob[]>([]);
  const [inspections, setInspections] = useState<InspectionJob[]>([]);
  const [typeId, setTypeId] = useState('');
  const [selected, setSelected] = useState<{ technicianId: string; problemTypeId: string } | null>(initialSelection ?? null);
  const [initialTypeId] = useState(initialSelection?.problemTypeId);
  const [period, setPeriod] = useState<(typeof PERIODS)[number]>(90);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const [st, pt, techs, lv, pl, stg] = await Promise.all([
        api.listServiceTypes(false),
        api.listProblemTypes(false),
        api.listTechnicians(false),
        api.listSkillLevels(),
        api.listSkillPlans(),
        api.listStages(true),
      ]);
      const days = Math.max(TREND_MONTHS * 31, ...PERIODS, ...st.map((t) => Number(t.skill_period_days) || 0));
      const work = await api.listSkillWork(new Date(Date.now() - days * DAY).toISOString());
      setServiceTypes(st);
      setProblemTypes(pt);
      setTechnicians([...techs].sort((a, b) => a.name.localeCompare(b.name)));
      setRecords(lv);
      setPlans(pl);
      setJobs(buildSkillJobs(work, pt));
      setInspections(buildInspectionJobs(work, stg));
      setTypeId((id) => id || pt.find((p) => p.id === initialTypeId)?.service_type_id || st[0]?.id || '');
    } catch (e) {
      setError(errorText(e));
    } finally {
      setLoading(false);
    }
  }, [api, initialTypeId]);

  useEffect(() => {
    load();
  }, [load]);

  const run = async (action: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await action();
      const [lv, pl] = await Promise.all([api.listSkillLevels(), api.listSkillPlans()]);
      setRecords(lv);
      setPlans(pl);
      return true;
    } catch (e) {
      setError(errorText(e));
      return false;
    } finally {
      setBusy(false);
    }
  };

  const levels = useMemo(() => currentLevels(records), [records]);
  const measures = useMemo(() => measureSkills(jobs, serviceTypes), [jobs, serviceTypes]);
  const today = isoDate(new Date());
  const reviews = useMemo(() => plansNeedingReview(plans, levels, today), [plans, levels, today]);
  const serviceType = serviceTypes.find((t) => t.id === typeId) ?? null;
  const columns = problemTypes.filter((p) => p.service_type_id === typeId).sort((a, b) => a.name.localeCompare(b.name));
  const rows = technicians.filter((t) => t.service_type_ids.length === 0 || t.service_type_ids.includes(typeId));
  const techName = (id: string) => technicians.find((t) => t.id === id)?.name ?? '—';
  const typeName = (id: string) => problemTypes.find((p) => p.id === id)?.name ?? '—';

  const open = (technicianId: string, problemTypeId: string) => {
    const pt = problemTypes.find((p) => p.id === problemTypeId);
    if (pt) setTypeId(pt.service_type_id);
    setSelected({ technicianId, problemTypeId });
  };

  if (loading) return <p className="text-sm text-genie-text-secondary">Loading skills…</p>;

  return (
    <div className="flex flex-col gap-6">
      <section className="genie-card">
        <h3 className="genie-card-title">Technician skills</h3>
        <p className="text-sm leading-[1.4] text-genie-text-secondary">
          Each skill is a problem type. Levels: 0 not trained, 1 learning, 2 does it with help, 3 does it alone at standard time and quality, 4 can teach. The
          app suggests a level from finished work on delivered job cards; a supervisor confirms it. Technicians are listed by name and only compared with the
          standard and with themselves.
        </p>
        <ErrorBox message={error} />
      </section>

      {reviews.length > 0 && (
        <section className="genie-card" aria-label="Plans to review">
          <h3 className="genie-card-title">Plans to review ({reviews.length})</h3>
          <ul className="flex flex-col gap-2">
            {reviews.map(({ plan, state }) => (
              <li key={plan.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-genie-md border border-genie-border p-3 text-sm leading-[1.4]">
                <span className="font-semibold text-genie-text">
                  {techName(plan.technician_id)} · {typeName(plan.problem_type_id)}
                </span>
                <span className={state === 'reached' ? GOOD_PILL : WARN_PILL}>{PLAN_STATE_LABEL[state]}</span>
                <span className="text-genie-text-secondary">
                  Target {plan.target_level} · due {plan.due_date} · review {plan.next_review_on}
                </span>
                <button type="button" className="genie-btn-secondary ml-auto" onClick={() => open(plan.technician_id, plan.problem_type_id)}>
                  Open
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="genie-card" aria-label="Skill matrix">
        <h3 className="genie-card-title">Skill matrix</h3>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Choose a service type">
          {serviceTypes.map((t) => (
            <button
              key={t.id}
              type="button"
              aria-pressed={t.id === typeId}
              className={t.id === typeId ? 'genie-choice-selected' : 'genie-choice'}
              onClick={() => {
                setTypeId(t.id);
                setSelected(null);
              }}
            >
              {t.id === typeId && <span aria-hidden>✓</span>}
              {t.name}
            </button>
          ))}
        </div>
        {serviceType && (
          <p className="text-xs leading-[1.4] text-genie-text-secondary">
            Suggested level 3 needs {serviceType.skill_min_jobs} or more jobs in the last {serviceType.skill_period_days} days, {serviceType.skill_on_standard_pct}% within
            standard time (+{serviceType.deviation_tolerance_pct}% tolerance), {serviceType.skill_first_time_pct}% first-time-right and no comebacks. Change these in Service
            set-up.
          </p>
        )}
        {columns.length === 0 || rows.length === 0 ? (
          <p className="text-sm text-genie-text-secondary">{columns.length === 0 ? 'No problem types for this service type yet.' : 'No technicians work on this service type yet.'}</p>
        ) : (
          <div className="w-full overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="text-genie-text-secondary">
                  <th className="sticky left-0 bg-genie-surface py-2 pr-3 font-medium">Technician</th>
                  {columns.map((c) => (
                    <th key={c.id} className="min-w-[120px] px-2 py-2 font-medium">
                      {c.name}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((t) => (
                  <tr key={t.id} className="border-t border-genie-border">
                    <th scope="row" className="sticky left-0 bg-genie-surface py-2 pr-3 font-semibold text-genie-text">
                      {t.name}
                    </th>
                    {columns.map((c) => {
                      const key = skillKey(t.id, c.id);
                      const level = levels.get(key)?.level ?? null;
                      const suggested = serviceType ? suggestLevel(measures.get(key), serviceType) : null;
                      const isSelected = selected?.technicianId === t.id && selected.problemTypeId === c.id;
                      const hasPlan = plans.some((p) => !p.closed_at && p.technician_id === t.id && p.problem_type_id === c.id);
                      return (
                        <td key={c.id} className="px-2 py-2">
                          <button
                            type="button"
                            aria-pressed={isSelected}
                            aria-label={`${t.name}, ${c.name}: ${level === null ? 'no level yet' : `level ${level}`}${suggested !== null && suggested !== level ? `, suggested ${suggested}` : ''}`}
                            className={`${isSelected ? 'genie-choice-selected' : 'genie-choice'} w-full flex-col !items-start !gap-0 px-3 text-left`}
                            onClick={() => setSelected(isSelected ? null : { technicianId: t.id, problemTypeId: c.id })}
                          >
                            <span className="text-base font-semibold">{level === null ? '–' : level}</span>
                            <span className="text-xs leading-[1.2] text-genie-text-secondary">
                              {suggested !== null && suggested !== level ? `Suggested ${suggested}` : hasPlan ? 'In a plan' : ' '}
                            </span>
                          </button>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {selected && serviceType && (
        <SkillPanel
          key={skillKey(selected.technicianId, selected.problemTypeId)}
          technician={technicians.find((t) => t.id === selected.technicianId) ?? null}
          problemType={problemTypes.find((p) => p.id === selected.problemTypeId) ?? null}
          serviceType={serviceType}
          measure={measures.get(skillKey(selected.technicianId, selected.problemTypeId))}
          history={levelHistory(records, selected.technicianId, selected.problemTypeId)}
          plan={plans.find((p) => !p.closed_at && p.technician_id === selected.technicianId && p.problem_type_id === selected.problemTypeId) ?? null}
          pastPlans={plans.filter((p) => p.closed_at && p.technician_id === selected.technicianId && p.problem_type_id === selected.problemTypeId)}
          canDecide={canDecide}
          busy={busy}
          today={today}
          api={api}
          run={run}
          onClose={() => setSelected(null)}
        />
      )}

      <section className="genie-card" aria-label="Performance">
        <h3 className="genie-card-title">Performance</h3>
        <p className="text-sm leading-[1.4] text-genie-text-secondary">
          Each technician against the standard, and month by month against themselves. Time counts only jobs with a standard and logged time.
        </p>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Choose a period">
          {PERIODS.map((d) => (
            <button key={d} type="button" aria-pressed={d === period} className={d === period ? 'genie-choice-selected' : 'genie-choice'} onClick={() => setPeriod(d)}>
              {d === period && <span aria-hidden>✓</span>}
              Last {d} days
            </button>
          ))}
        </div>
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {technicians.map((t) => (
            <PerformanceCard key={t.id} technician={t} jobs={jobs} inspections={inspections} serviceTypes={serviceTypes} since={new Date(Date.now() - period * DAY).toISOString()} />
          ))}
        </div>
      </section>
    </div>
  );
}

function Evidence({ m }: { m: SkillMeasure | undefined }) {
  const x = m ?? { jobs: 0, timed: 0, withinStandard: 0, actualMinutes: 0, standardMinutes: 0, checked: 0, right: 0, comebacks: 0 };
  const rows: Array<[string, string]> = [
    ['Jobs done', String(x.jobs)],
    ['Within standard time', x.timed === 0 ? '—' : `${x.withinStandard} of ${x.timed} (${pct(x.withinStandard, x.timed)})`],
    ['Time vs standard', timeVsStandard(x)],
    ['First-time-right', x.checked === 0 ? '—' : `${x.right} of ${x.checked} (${pct(x.right, x.checked)})`],
    ['Comebacks', String(x.comebacks)],
  ];
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm leading-[1.4]">
      {rows.map(([k, v]) => (
        <React.Fragment key={k}>
          <dt className="text-genie-text-secondary">{k}</dt>
          <dd className="font-semibold text-genie-text">{v}</dd>
        </React.Fragment>
      ))}
    </dl>
  );
}

function SkillPanel({
  technician,
  problemType,
  serviceType,
  measure,
  history,
  plan,
  pastPlans,
  canDecide,
  busy,
  today,
  api,
  run,
  onClose,
}: {
  technician: Technician | null;
  problemType: ProblemType | null;
  serviceType: ServiceType;
  measure: SkillMeasure | undefined;
  history: SkillLevelRecord[];
  plan: SkillPlan | null;
  pastPlans: SkillPlan[];
  canDecide: boolean;
  busy: boolean;
  today: string;
  api: VehicleServiceApi;
  run: (action: () => Promise<unknown>) => Promise<boolean>;
  onClose: () => void;
}) {
  const current = history[0] ?? null;
  const suggested = suggestLevel(measure, serviceType);
  const [level, setLevel] = useState<SkillLevel | null>(current?.level ?? suggested ?? null);
  const [note, setNote] = useState('');
  const [problem, setProblem] = useState<string | null>(null);

  if (!technician || !problemType) return null;

  const confirm = async () => {
    if (level === null) return setProblem('Choose a level first.');
    if (!note.trim()) return setProblem('Type why, so the next review knows what was seen.');
    setProblem(null);
    const ok = await run(() => api.confirmSkillLevel({ technician_id: technician.id, problem_type_id: problemType.id, level, suggested_level: suggested, note: note.trim() }));
    if (ok) setNote('');
  };

  return (
    <section className="genie-card" aria-label={`${technician.name}, ${problemType.name}`}>
      <div className="flex flex-wrap items-start gap-2">
        <h3 className="genie-card-title min-w-0 flex-1">
          {technician.name} · {problemType.name}
        </h3>
        <button type="button" className="genie-btn-secondary" onClick={onClose}>
          Close
        </button>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="flex flex-col gap-3">
          <h4 className="text-base font-semibold text-genie-text">Evidence · last {serviceType.skill_period_days} days</h4>
          <Evidence m={measure} />
          <p className="text-sm leading-[1.4] text-genie-text-secondary">
            Now: <strong className="text-genie-text">{current ? `${current.level} · ${SKILL_LEVEL_LABEL[current.level]}` : 'no level yet'}</strong>
            {' · '}Suggested: <strong className="text-genie-text">{suggested === null ? 'no finished jobs yet' : `${suggested} · ${SKILL_LEVEL_LABEL[suggested]}`}</strong>
          </p>
        </div>

        {canDecide && (
          <div className="flex flex-col gap-3">
            <h4 className="text-base font-semibold text-genie-text">Confirm the level</h4>
            <div className="flex flex-wrap gap-2" role="group" aria-label="Choose a level">
              {SKILL_LEVELS.map((l) => (
                <button
                  key={l}
                  type="button"
                  aria-pressed={l === level}
                  title={SKILL_LEVEL_LABEL[l]}
                  className={l === level ? 'genie-choice-selected' : 'genie-choice'}
                  disabled={busy}
                  onClick={() => setLevel(l)}
                >
                  {l === level && <span aria-hidden>✓</span>}
                  {l}
                  {l === suggested && <span className="text-xs font-normal">suggested</span>}
                </button>
              ))}
            </div>
            {level !== null && <p className="text-sm text-genie-text-secondary">{SKILL_LEVEL_LABEL[level]}</p>}
            <Field label="Type why (what you saw)" className="w-full">
              <input className={field} value={note} maxLength={500} disabled={busy} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Did 4 charger ports alone, all passed QC" />
            </Field>
            {problem && <KindNotice title="Not confirmed yet">{problem}</KindNotice>}
            <div>
              <button type="button" className="genie-btn-primary" disabled={busy} onClick={confirm}>
                Confirm level
              </button>
            </div>
          </div>
        )}
      </div>

      <PlanEditor
        key={plan?.id ?? 'new'}
        technicianId={technician.id}
        problemTypeId={problemType.id}
        plan={plan}
        currentLevel={current?.level ?? null}
        canDecide={canDecide}
        busy={busy}
        today={today}
        api={api}
        run={run}
      />

      <div className="flex flex-col gap-2">
        <h4 className="text-base font-semibold text-genie-text">History</h4>
        {history.length === 0 && pastPlans.length === 0 ? (
          <p className="text-sm text-genie-text-secondary">No level confirmed yet.</p>
        ) : (
          <ul className="flex flex-col gap-2 text-sm leading-[1.4]">
            {history.map((h) => (
              <li key={h.id} className="rounded-genie-md border border-genie-border p-3">
                <span className="font-semibold text-genie-text">
                  Level {h.level} · {SKILL_LEVEL_LABEL[h.level]}
                </span>
                <span className="text-genie-text-secondary">
                  {' '}
                  · {formatDateTime(h.set_at)}
                  {h.suggested_level !== null && h.suggested_level !== h.level ? ` · app suggested ${h.suggested_level}` : ''}
                </span>
                <p className="text-genie-text">{h.note}</p>
              </li>
            ))}
            {pastPlans.map((p) => (
              <li key={p.id} className="rounded-genie-md border border-genie-border p-3">
                <span className="font-semibold text-genie-text">Plan to level {p.target_level} closed</span>
                <span className="text-genie-text-secondary"> · {formatDateTime(p.closed_at)}</span>
                <p className="text-genie-text">{p.action}</p>
                <p className="text-genie-text-secondary">{p.close_note}</p>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

const addDays = (iso: string, days: number) => isoDate(new Date(Date.parse(iso) + days * DAY));

function PlanEditor({
  technicianId,
  problemTypeId,
  plan,
  currentLevel,
  canDecide,
  busy,
  today,
  api,
  run,
}: {
  technicianId: string;
  problemTypeId: string;
  plan: SkillPlan | null;
  currentLevel: number | null;
  canDecide: boolean;
  busy: boolean;
  today: string;
  api: VehicleServiceApi;
  run: (action: () => Promise<unknown>) => Promise<boolean>;
}) {
  const [target, setTarget] = useState<1 | 2 | 3 | 4>(plan?.target_level ?? (Math.min(4, Math.max(1, (currentLevel ?? 0) + 1)) as 1 | 2 | 3 | 4));
  const [action, setAction] = useState(plan?.action ?? '');
  const [due, setDue] = useState(plan?.due_date ?? addDays(today, 60));
  const [review, setReview] = useState(plan?.next_review_on ?? addDays(today, 30));
  const [reviewNote, setReviewNote] = useState(plan?.review_note ?? '');
  const [closeNote, setCloseNote] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const state = plan ? planState(plan, currentLevel, today) : null;

  if (!canDecide)
    return plan ? (
      <div className="flex flex-col gap-1 text-sm leading-[1.4]">
        <h4 className="text-base font-semibold text-genie-text">Improvement plan</h4>
        <p>
          To level {plan.target_level} by {plan.due_date}: {plan.action}
        </p>
      </div>
    ) : null;

  const save = async () => {
    if (!action.trim()) return setProblem('Type the training action, e.g. "Work with Ravi on 3 charger ports".');
    if (!due || !review) return setProblem('Set a due date and the next review date.');
    if (review > due) return setProblem('The next review should be on or before the due date.');
    setProblem(null);
    await run(() =>
      api.saveSkillPlan({
        ...(plan ? { id: plan.id } : {}),
        technician_id: technicianId,
        problem_type_id: problemTypeId,
        target_level: target,
        action: action.trim(),
        due_date: due,
        next_review_on: review,
        review_note: reviewNote.trim() || null,
      }),
    );
  };
  const close = async () => {
    if (!plan) return;
    if (!closeNote.trim()) return setProblem('Type how the plan ended, e.g. "Level 3 reached" or "Moved to another skill".');
    setProblem(null);
    await run(() => api.closeSkillPlan(plan.id, closeNote.trim()));
  };

  return (
    <div className="flex flex-col gap-3 border-t border-genie-border pt-4">
      <div className="flex flex-wrap items-center gap-2">
        <h4 className="text-base font-semibold text-genie-text">{plan ? 'Improvement plan' : 'Start an improvement plan'}</h4>
        {state && <span className={state === 'on_track' || state === 'reached' ? GOOD_PILL : WARN_PILL}>{PLAN_STATE_LABEL[state]}</span>}
      </div>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Choose the target level">
        {([1, 2, 3, 4] as const).map((l) => (
          <button key={l} type="button" aria-pressed={l === target} className={l === target ? 'genie-choice-selected' : 'genie-choice'} disabled={busy} onClick={() => setTarget(l)}>
            {l === target && <span aria-hidden>✓</span>}
            Target {l}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-end gap-4">
        <Field label="Type the training action" className="min-w-[240px] flex-1">
          <input className={field} value={action} maxLength={300} disabled={busy} onChange={(e) => setAction(e.target.value)} placeholder="e.g. Work with Ravi on 3 charger ports" />
        </Field>
        <Field label="Set the due date" className="basis-44">
          <input className={field} type="date" value={due} disabled={busy} onChange={(e) => setDue(e.target.value)} />
        </Field>
        <Field label="Set the next review" className="basis-44">
          <input className={field} type="date" value={review} disabled={busy} onChange={(e) => setReview(e.target.value)} />
        </Field>
      </div>
      {plan && (
        <Field label="Type what the review found (if any)" className="w-full">
          <input className={field} value={reviewNote} maxLength={500} disabled={busy} onChange={(e) => setReviewNote(e.target.value)} />
        </Field>
      )}
      {problem && <KindNotice title="Not saved yet">{problem}</KindNotice>}
      <div className="flex flex-wrap items-end gap-3">
        <button type="button" className="genie-btn-secondary" disabled={busy} onClick={save}>
          {plan ? 'Save review' : 'Start plan'}
        </button>
        {plan && (
          <>
            <Field label="Type how it ended" className="min-w-[200px] flex-1">
              <input className={field} value={closeNote} maxLength={300} disabled={busy} onChange={(e) => setCloseNote(e.target.value)} placeholder="e.g. Level 3 reached" />
            </Field>
            <button type="button" className="genie-btn-secondary" disabled={busy} onClick={close}>
              Close plan
            </button>
          </>
        )}
      </div>
    </div>
  );
}

function PerformanceCard({
  technician,
  jobs,
  inspections,
  serviceTypes,
  since,
}: {
  technician: Technician;
  jobs: SkillJob[];
  inspections: InspectionJob[];
  serviceTypes: ServiceType[];
  since: string;
}) {
  const total = useMemo(() => technicianTotal(jobs, technician.id, serviceTypes, since), [jobs, technician.id, serviceTypes, since]);
  const insp = useMemo(() => inspectionTotal(inspections, technician.id, serviceTypes, since), [inspections, technician.id, serviceTypes, since]);
  const trend = useMemo(() => monthlyTrend(jobs, technician.id, serviceTypes).slice(-TREND_MONTHS), [jobs, technician.id, serviceTypes]);
  return (
    <article className="flex flex-col gap-3 rounded-genie-md border border-genie-border p-4">
      <h4 className="text-base font-semibold text-genie-text">{technician.name}</h4>
      {total.jobs === 0 ? <p className="text-sm text-genie-text-secondary">No finished jobs on delivered job cards in this period.</p> : <Evidence m={total} />}
      {insp.jobs > 0 && (
        // KAN-110: inspections on their own line, not mixed into the problem measures.
        <p className="text-sm leading-[1.4] text-genie-text-secondary">
          Inspections: <strong className="text-genie-text">{insp.jobs}</strong>
          {insp.timed > 0 && (
            <>
              {' · within standard '}
              <strong className="text-genie-text">
                {insp.withinStandard} of {insp.timed} ({pct(insp.withinStandard, insp.timed)})
              </strong>
              {` · ${formatMinutes(insp.actualMinutes)} of ${formatMinutes(insp.standardMinutes)}`}
            </>
          )}
        </p>
      )}
      {trend.length > 0 && (
        <div className="w-full overflow-x-auto">
          <table className="w-full text-left text-sm">
            <caption className="pb-1 text-left text-xs text-genie-text-secondary">Month by month</caption>
            <thead>
              <tr className="text-genie-text-secondary">
                <th className="py-1 pr-3 font-medium">Month</th>
                <th className="py-1 pr-3 text-right font-medium">Jobs</th>
                <th className="py-1 pr-3 text-right font-medium">Within standard</th>
                <th className="py-1 pr-3 text-right font-medium">First-time-right</th>
                <th className="py-1 text-right font-medium">Comebacks</th>
              </tr>
            </thead>
            <tbody>
              {trend.map(({ month, measure: m }) => (
                <tr key={month} className="border-t border-genie-border">
                  <td className="py-1 pr-3">{new Date(`${month}-01T00:00:00`).toLocaleDateString([], { month: 'short', year: 'numeric' })}</td>
                  <td className="py-1 pr-3 text-right">{m.jobs}</td>
                  <td className="py-1 pr-3 text-right">{pct(m.withinStandard, m.timed)}</td>
                  <td className="py-1 pr-3 text-right">{pct(m.right, m.checked)}</td>
                  <td className="py-1 text-right">{m.comebacks}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </article>
  );
}

/**
 * My skills (KAN-109) on My work: the technician's own confirmed levels and open plans only.
 * Below the jobs (NFR-APP-009 rule 17: recognition below the main action).
 */
export function MySkills({ api, technicianId }: { api: VehicleServiceApi; technicianId: string }) {
  const [records, setRecords] = useState<SkillLevelRecord[]>([]);
  const [plans, setPlans] = useState<SkillPlan[]>([]);
  const [types, setTypes] = useState<ProblemType[]>([]);
  useEffect(() => {
    Promise.all([api.listSkillLevels(technicianId), api.listSkillPlans(technicianId), api.listProblemTypes(true)])
      .then(([lv, pl, pt]) => {
        setRecords(lv);
        setPlans(pl.filter((p) => !p.closed_at));
        setTypes(pt);
      })
      .catch(() => undefined);
  }, [api, technicianId]);
  const levels = [...currentLevels(records).values()].filter((r) => r.level > 0);
  const name = (id: string) => types.find((t) => t.id === id)?.name ?? '—';
  if (levels.length === 0 && plans.length === 0) return null;
  return (
    <section aria-label="My skills" className="flex flex-col gap-2 rounded-[16px] border border-genie-border bg-genie-surface p-4">
      <h4 className="text-base font-semibold leading-[1.4] text-genie-text">My skills</h4>
      <ul className="flex flex-col gap-1 text-sm leading-[1.4]">
        {levels
          .sort((a, b) => name(a.problem_type_id).localeCompare(name(b.problem_type_id)))
          .map((r) => (
            <li key={r.id} className="flex flex-wrap justify-between gap-2">
              <span className="text-genie-text">{name(r.problem_type_id)}</span>
              <span className="text-genie-text-secondary">
                {r.level} · {SKILL_LEVEL_LABEL[r.level]}
              </span>
            </li>
          ))}
      </ul>
      {plans.map((p) => (
        <p key={p.id} className="rounded-genie-md bg-genie-selected px-3 py-2 text-sm leading-[1.4] text-genie-text">
          Learning {name(p.problem_type_id)} to level {p.target_level} by {p.due_date}: {p.action}
        </p>
      ))}
    </section>
  );
}
