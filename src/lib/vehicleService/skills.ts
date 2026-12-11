// Technician skill matrix and performance (KAN-109, TPS multi-skill chart).
// Skills are problem types. Measures come from finished work on delivered job cards; the suggested
// level follows thresholds kept on the service type. Nothing here ranks technicians: results are
// keyed by technician and problem type, and screens list technicians by name.
import type { ProblemType, ServiceStage, ServiceType } from './types.ts';

export type SkillLevel = 0 | 1 | 2 | 3 | 4;

export const SKILL_LEVELS: SkillLevel[] = [0, 1, 2, 3, 4];

export const SKILL_LEVEL_LABEL: Record<SkillLevel, string> = {
  0: 'Not trained',
  1: 'Learning',
  2: 'Does it with help',
  3: 'Does it alone at standard',
  4: 'Can teach',
};

/** A supervisor-confirmed level (vs_skill_levels). Rows are never changed; the latest one counts. */
export interface SkillLevelRecord {
  id: string;
  technician_id: string;
  problem_type_id: string;
  level: SkillLevel;
  /** What the app suggested when this was confirmed; never 4. */
  suggested_level: 1 | 2 | 3 | null;
  note: string;
  set_by: string | null;
  set_at: string;
}

/** An improvement plan (vs_skill_plans): one open plan per technician and problem type. */
export interface SkillPlan {
  id: string;
  technician_id: string;
  problem_type_id: string;
  target_level: 1 | 2 | 3 | 4;
  action: string;
  due_date: string;
  next_review_on: string;
  review_note: string | null;
  created_at: string;
  closed_at: string | null;
  close_note: string | null;
}

export type SkillPlanInput = Pick<SkillPlan, 'technician_id' | 'problem_type_id' | 'target_level' | 'action' | 'due_date' | 'next_review_on'> & { id?: string; review_note?: string | null };

/** Thresholds on the service type (reference data, NFR-APP-005). */
export type SkillThresholds = Pick<ServiceType, 'skill_min_jobs' | 'skill_on_standard_pct' | 'skill_first_time_pct' | 'skill_period_days' | 'deviation_tolerance_pct'>;

/** One problem a technician finished on a delivered job card. */
export interface SkillJob {
  problemId: string;
  technicianId: string;
  problemTypeId: string;
  serviceTypeId: string;
  deliveredAt: string;
  /** Minutes the technician logged on the problem; 0 when nothing was timed. */
  actualMinutes: number;
  /** The problem's estimate, else the type's standard; null when neither is set. */
  standardMinutes: number | null;
  /** The first final quality check that covered the problem passed it; null = never checked. */
  firstCheckPassed: boolean | null;
  /** A confirmed comeback points at this problem. */
  cameBack: boolean;
}

/** Raw rows as the API returns them, for {@link buildSkillJobs}. */
export interface SkillWorkData {
  cards: Array<{ id: string; service_type_id: string; delivered_at: string }>;
  problems: Array<{ id: string; job_card_id: string; technician_id: string | null; problem_type_id: string | null; estimated_hours: number | null; approval?: string | null; status?: string | null }>;
  stageLogs: Array<{ problem_id: string | null; technician_id: string | null; started_at: string; ended_at: string | null }>;
  /** Quality check items with the time of their check. */
  checkItems: Array<{ problem_id: string; passed: boolean; checked_at: string }>;
  /** Problem ids a confirmed comeback points at. */
  cameBack: string[];
  /** Stage logs without a problem (KAN-110: the inspection is one of them). */
  cardLogs?: Array<{ job_card_id: string; stage_id: string; technician_id: string | null; started_at: string; ended_at: string | null }>;
}

/** One inspection a technician did on a delivered job card (KAN-110). */
export interface InspectionJob {
  technicianId: string;
  serviceTypeId: string;
  deliveredAt: string;
  actualMinutes: number;
  /** The inspection stage's standard time; null when it has none. */
  standardMinutes: number | null;
}

/** Inspections from card-level logs on each service type's inspection stage, per technician and job card. */
export function buildInspectionJobs(data: SkillWorkData, stages: Pick<ServiceStage, 'id' | 'inspection_stage' | 'standard_minutes'>[]): InspectionJob[] {
  const inspection = new Map(stages.filter((s) => s.inspection_stage).map((s) => [s.id, s.standard_minutes]));
  const cards = new Map(data.cards.map((c) => [c.id, c]));
  const byKey = new Map<string, InspectionJob>();
  for (const l of data.cardLogs ?? []) {
    const card = cards.get(l.job_card_id);
    if (!card || !l.technician_id || !l.ended_at || !inspection.has(l.stage_id)) continue;
    const key = `${l.job_card_id}|${l.technician_id}`;
    const std = inspection.get(l.stage_id);
    const job = byKey.get(key) ?? {
      technicianId: l.technician_id,
      serviceTypeId: card.service_type_id,
      deliveredAt: card.delivered_at,
      actualMinutes: 0,
      standardMinutes: std === null || std === undefined || !(Number(std) > 0) ? null : Number(std),
    };
    job.actualMinutes += minutesBetween(l.started_at, l.ended_at);
    byKey.set(key, job);
  }
  return [...byKey.values()].map((j) => ({ ...j, actualMinutes: Math.round(j.actualMinutes) }));
}

/** A technician's inspections since a date: count, and how many were within standard plus tolerance. */
export function inspectionTotal(jobs: InspectionJob[], technicianId: string, serviceTypes: Pick<ServiceType, 'id' | 'deviation_tolerance_pct'>[], since: string) {
  const tol = new Map(serviceTypes.map((t) => [t.id, Number(t.deviation_tolerance_pct)]));
  const from = Date.parse(since);
  const out = { jobs: 0, timed: 0, withinStandard: 0, actualMinutes: 0, standardMinutes: 0 };
  for (const j of jobs) {
    if (j.technicianId !== technicianId || Date.parse(j.deliveredAt) < from) continue;
    out.jobs += 1;
    if (j.standardMinutes !== null && j.actualMinutes > 0) {
      out.timed += 1;
      out.actualMinutes += j.actualMinutes;
      out.standardMinutes += j.standardMinutes;
      if (j.actualMinutes <= j.standardMinutes * (1 + (tol.get(j.serviceTypeId) ?? 10) / 100)) out.withinStandard += 1;
    }
  }
  return out;
}

const minutesBetween = (from: string, to: string) => Math.max(0, (Date.parse(to) - Date.parse(from)) / 60000);

/**
 * Turns delivered job cards into skill jobs: approved problems with a technician and a problem type.
 * Time is what that technician logged on the problem (logs without a technician count for the
 * problem's technician); open logs are ignored.
 */
export function buildSkillJobs(data: SkillWorkData, problemTypes: Pick<ProblemType, 'id' | 'standard_hours'>[]): SkillJob[] {
  const cards = new Map(data.cards.map((c) => [c.id, c]));
  const standard = new Map(problemTypes.map((t) => [t.id, t.standard_hours]));
  const back = new Set(data.cameBack);
  const first = new Map<string, boolean>();
  for (const i of [...data.checkItems].sort((a, b) => a.checked_at.localeCompare(b.checked_at))) {
    if (!first.has(i.problem_id)) first.set(i.problem_id, i.passed);
  }
  const logged = new Map<string, number>();
  for (const l of data.stageLogs) {
    if (!l.problem_id || !l.ended_at) continue;
    const key = `${l.problem_id}|${l.technician_id ?? ''}`;
    logged.set(key, (logged.get(key) ?? 0) + minutesBetween(l.started_at, l.ended_at));
  }
  const jobs: SkillJob[] = [];
  for (const p of data.problems) {
    const card = cards.get(p.job_card_id);
    if (!card || !p.technician_id || !p.problem_type_id) continue;
    if ((p.approval ?? 'approved') !== 'approved') continue;
    if (p.status && p.status !== 'fixed') continue;
    const hours = p.estimated_hours ?? standard.get(p.problem_type_id) ?? null;
    jobs.push({
      problemId: p.id,
      technicianId: p.technician_id,
      problemTypeId: p.problem_type_id,
      serviceTypeId: card.service_type_id,
      deliveredAt: card.delivered_at,
      actualMinutes: Math.round((logged.get(`${p.id}|${p.technician_id}`) ?? 0) + (logged.get(`${p.id}|`) ?? 0)),
      standardMinutes: hours === null || hours === undefined || !(Number(hours) > 0) ? null : Number(hours) * 60,
      firstCheckPassed: first.has(p.id) ? (first.get(p.id) as boolean) : null,
      cameBack: back.has(p.id),
    });
  }
  return jobs;
}

export interface SkillMeasure {
  jobs: number;
  /** Jobs with logged time and a standard. */
  timed: number;
  /** Timed jobs within standard plus tolerance. */
  withinStandard: number;
  /** Totals over timed jobs, for "actual vs standard". */
  actualMinutes: number;
  standardMinutes: number;
  /** Jobs covered by a final quality check, and those passed the first time. */
  checked: number;
  right: number;
  comebacks: number;
}

export const emptyMeasure = (): SkillMeasure => ({ jobs: 0, timed: 0, withinStandard: 0, actualMinutes: 0, standardMinutes: 0, checked: 0, right: 0, comebacks: 0 });

/** Adds one job to a measure; tolerance is the service type's deviation tolerance (%). */
export function addJob(m: SkillMeasure, job: SkillJob, tolerancePct: number): SkillMeasure {
  m.jobs += 1;
  if (job.standardMinutes !== null && job.actualMinutes > 0) {
    m.timed += 1;
    m.actualMinutes += job.actualMinutes;
    m.standardMinutes += job.standardMinutes;
    if (job.actualMinutes <= job.standardMinutes * (1 + tolerancePct / 100)) m.withinStandard += 1;
  }
  if (job.firstCheckPassed !== null) {
    m.checked += 1;
    if (job.firstCheckPassed) m.right += 1;
  }
  if (job.cameBack) m.comebacks += 1;
  return m;
}

export const share = (part: number, whole: number): number | null => (whole > 0 ? part / whole : null);

export const skillKey = (technicianId: string, problemTypeId: string) => `${technicianId}|${problemTypeId}`;

/**
 * Measures per technician and problem type. Each job counts only inside its service type's
 * skill period (days back from `now`), unless `since` is given, which then applies to all.
 */
export function measureSkills(
  jobs: SkillJob[],
  serviceTypes: Pick<ServiceType, 'id' | 'deviation_tolerance_pct' | 'skill_period_days'>[],
  options: { now?: Date; since?: string } = {},
): Map<string, SkillMeasure> {
  const now = (options.now ?? new Date()).getTime();
  const types = new Map(serviceTypes.map((t) => [t.id, t]));
  const out = new Map<string, SkillMeasure>();
  for (const job of jobs) {
    const type = types.get(job.serviceTypeId);
    const from = options.since ? Date.parse(options.since) : now - Number(type?.skill_period_days ?? 90) * 86400000;
    if (Date.parse(job.deliveredAt) < from) continue;
    const key = skillKey(job.technicianId, job.problemTypeId);
    out.set(key, addJob(out.get(key) ?? emptyMeasure(), job, Number(type?.deviation_tolerance_pct ?? 10)));
  }
  return out;
}

/**
 * The level the data supports (never 4: only a supervisor says someone can teach).
 * - no finished jobs: no suggestion
 * - fewer than the minimum jobs: 1 (learning)
 * - enough jobs, within standard and first-time-right at or above the thresholds, no comebacks: 3
 * - otherwise: 2 (does it, not yet at standard)
 * Time and quality both need evidence: no timed jobs or no checked jobs means not yet 3.
 */
export function suggestLevel(m: SkillMeasure | undefined, t: Pick<SkillThresholds, 'skill_min_jobs' | 'skill_on_standard_pct' | 'skill_first_time_pct'>): 1 | 2 | 3 | null {
  if (!m || m.jobs === 0) return null;
  if (m.jobs < Number(t.skill_min_jobs)) return 1;
  const onStandard = share(m.withinStandard, m.timed);
  const ftr = share(m.right, m.checked);
  if (onStandard === null || ftr === null) return 2;
  const atStandard = onStandard * 100 >= Number(t.skill_on_standard_pct) && ftr * 100 >= Number(t.skill_first_time_pct) && m.comebacks === 0;
  return atStandard ? 3 : 2;
}

/** The latest confirmed level per technician and problem type. */
export function currentLevels(records: SkillLevelRecord[]): Map<string, SkillLevelRecord> {
  const out = new Map<string, SkillLevelRecord>();
  for (const r of records) {
    const key = skillKey(r.technician_id, r.problem_type_id);
    const seen = out.get(key);
    if (!seen || r.set_at > seen.set_at) out.set(key, r);
  }
  return out;
}

/** A level's history, newest first. */
export const levelHistory = (records: SkillLevelRecord[], technicianId: string, problemTypeId: string) =>
  records.filter((r) => r.technician_id === technicianId && r.problem_type_id === problemTypeId).sort((a, b) => b.set_at.localeCompare(a.set_at));

export type PlanState = 'reached' | 'overdue' | 'review_due' | 'on_track';

export const PLAN_STATE_LABEL: Record<PlanState, string> = {
  reached: 'Target reached',
  overdue: 'Past due date',
  review_due: 'Review due',
  on_track: 'On track',
};

/** State of an open plan on `today` (YYYY-MM-DD), given the current confirmed level. */
export function planState(plan: Pick<SkillPlan, 'target_level' | 'due_date' | 'next_review_on'>, level: number | null, today: string): PlanState {
  if (level !== null && level >= plan.target_level) return 'reached';
  if (plan.due_date < today) return 'overdue';
  if (plan.next_review_on <= today) return 'review_due';
  return 'on_track';
}

/** Open plans that need a supervisor now (reached, overdue or review due), by date. */
export function plansNeedingReview(plans: SkillPlan[], levels: Map<string, SkillLevelRecord>, today: string) {
  return plans
    .filter((p) => !p.closed_at)
    .map((p) => ({ plan: p, state: planState(p, levels.get(skillKey(p.technician_id, p.problem_type_id))?.level ?? null, today) }))
    .filter((x) => x.state !== 'on_track')
    .sort((a, b) => a.plan.next_review_on.localeCompare(b.plan.next_review_on));
}

/** A technician's own numbers month by month (YYYY-MM), oldest first; for their own trend, not a ranking. */
export function monthlyTrend(jobs: SkillJob[], technicianId: string, serviceTypes: Pick<ServiceType, 'id' | 'deviation_tolerance_pct'>[]) {
  const tol = new Map(serviceTypes.map((t) => [t.id, Number(t.deviation_tolerance_pct)]));
  const months = new Map<string, SkillMeasure>();
  for (const job of jobs) {
    if (job.technicianId !== technicianId) continue;
    const month = job.deliveredAt.slice(0, 7);
    months.set(month, addJob(months.get(month) ?? emptyMeasure(), job, tol.get(job.serviceTypeId) ?? 10));
  }
  return [...months.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([month, measure]) => ({ month, measure }));
}

/** All of a technician's jobs since a date, as one measure. */
export function technicianTotal(jobs: SkillJob[], technicianId: string, serviceTypes: Pick<ServiceType, 'id' | 'deviation_tolerance_pct'>[], since: string): SkillMeasure {
  const tol = new Map(serviceTypes.map((t) => [t.id, Number(t.deviation_tolerance_pct)]));
  const from = Date.parse(since);
  return jobs
    .filter((j) => j.technicianId === technicianId && Date.parse(j.deliveredAt) >= from)
    .reduce((m, j) => addJob(m, j, tol.get(j.serviceTypeId) ?? 10), emptyMeasure());
}
