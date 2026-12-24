/**
 * Technician "My work" phone screen (KAN-106, TPS standard work): the technician's jobs for the
 * day in planned order, and the one next thing to do on each.
 */
import { calendarFor, zonedDate } from './calendar.ts';
import { READINESS_LABEL, problemReadiness } from './readiness.ts';
import type { BoardItem, JobCard, Problem, ServiceStage, ShopCalendar, StageLog } from './types.ts';

/** Phases in which technicians work on a job card. */
export const WORK_PHASES = ['planning', 'scheduled', 'in_service'];

export interface MyJob {
  card: JobCard;
  problem: Problem;
  /** Stage logs of this problem, oldest first. */
  logs: StageLog[];
  /** This technician's running stage on the problem, if any. */
  running: StageLog | null;
  /** Planned before today and still open. */
  carriedOver: boolean;
}

const localZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

/**
 * The technician's approved, open problems planned up to today (in the shop's time zone), plus any
 * they have running. Running first, then by planned start.
 */
export function myJobs(items: BoardItem[], technicianId: string, calendars: ShopCalendar[], now = Date.now()): MyJob[] {
  const jobs: MyJob[] = [];
  for (const item of items) {
    const { card } = item;
    if (card.status !== 'open' || !WORK_PHASES.includes(card.phase)) continue;
    const zone = calendarFor(calendars, card.branch_id)?.time_zone ?? localZone();
    const today = zonedDate(now, zone);
    for (const problem of item.problems) {
      if (problem.technician_id !== technicianId || problem.status !== 'open' || problem.approval !== 'approved') continue;
      const logs = item.stageLogs.filter((l) => l.problem_id === problem.id);
      const running = logs.find((l) => !l.ended_at && l.technician_id === technicianId) ?? null;
      const plannedDay = problem.planned_start_at ? zonedDate(Date.parse(problem.planned_start_at), zone) : null;
      if (!running && (plannedDay === null || plannedDay > today)) continue;
      jobs.push({ card, problem, logs, running, carriedOver: plannedDay !== null && plannedDay < today });
    }
  }
  const start = (j: MyJob) => (j.problem.planned_start_at ? Date.parse(j.problem.planned_start_at) : Number.POSITIVE_INFINITY);
  return jobs.sort((a, b) => Number(Boolean(b.running)) - Number(Boolean(a.running)) || start(a) - start(b));
}

/** The technician stages run on a problem, in order (the inspection stage is run once per job card, KAN-110). */
export const technicianStages = (stages: ServiceStage[], serviceTypeId: string): ServiceStage[] =>
  stages.filter((s) => s.active && s.technician_stage && !s.inspection_stage && s.service_type_id === serviceTypeId).sort((a, b) => a.sort_order - b.sort_order);

/** The stage that times the inspection of a service type (KAN-110), or null. */
export const inspectionStage = (stages: ServiceStage[], serviceTypeId: string): ServiceStage | null =>
  stages.find((s) => s.active && s.inspection_stage && s.service_type_id === serviceTypeId) ?? null;

export interface MyInspection {
  card: JobCard;
  /** This technician's running inspection log, if any. */
  running: StageLog | null;
  /** Planned before today and not finished. */
  carriedOver: boolean;
}

/**
 * Inspections assigned to the technician (KAN-110): job cards in Inspection, not finished, planned
 * up to today in the shop's time zone (or not planned), plus a running one.
 */
export function myInspections(items: BoardItem[], technicianId: string, calendars: ShopCalendar[], stages: ServiceStage[], now = Date.now()): MyInspection[] {
  const out: MyInspection[] = [];
  for (const { card, stageLogs } of items) {
    if (card.inspection_technician_id !== technicianId || card.inspection_done_at || card.status !== 'open' || card.phase !== 'inspection') continue;
    const stage = inspectionStage(stages, card.service_type_id);
    const running = stageLogs.find((l) => !l.ended_at && !l.problem_id && l.technician_id === technicianId && (!stage || l.stage_id === stage.id)) ?? null;
    const zone = calendarFor(calendars, card.branch_id)?.time_zone ?? localZone();
    const today = zonedDate(now, zone);
    const plannedDay = card.inspection_planned_start_at ? zonedDate(Date.parse(card.inspection_planned_start_at), zone) : null;
    if (!running && plannedDay !== null && plannedDay > today) continue;
    out.push({ card, running, carriedOver: plannedDay !== null && plannedDay < today });
  }
  return out;
}

/** Planned start of a job or an inspection, for one order on My work. */
export const plannedStartOf = (x: MyJob | MyInspection): number => {
  const iso = 'problem' in x ? x.problem.planned_start_at : x.card.inspection_planned_start_at;
  return iso ? Date.parse(iso) : Number.POSITIVE_INFINITY;
};

export type NextAction =
  | { kind: 'finish'; stage: ServiceStage | null; log: StageLog }
  | { kind: 'start'; stage: ServiceStage }
  | { kind: 'fix' }
  | { kind: 'blocked'; reason: string }
  | { kind: 'no_stages' };

/**
 * One next action per job: finish the running stage; otherwise, if the problem is not ready
 * (spares, vendor, decision), what it waits for; otherwise start the next technician stage after
 * the last one finished; when all are done, mark the problem fixed.
 */
export function nextAction(job: MyJob, stages: ServiceStage[]): NextAction {
  const own = technicianStages(stages, job.card.service_type_id);
  if (job.running) return { kind: 'finish', stage: stages.find((s) => s.id === job.running?.stage_id) ?? null, log: job.running };
  const readiness = problemReadiness(job.problem);
  if (readiness !== null && readiness !== 'ready') return { kind: 'blocked', reason: READINESS_LABEL[readiness] };
  if (own.length === 0) return { kind: 'no_stages' };
  const finished = job.logs.filter((l) => l.ended_at);
  const last = finished.reduce<number>((max, l) => Math.max(max, own.findIndex((s) => s.id === l.stage_id)), -1);
  const next = own[last + 1];
  return next ? { kind: 'start', stage: next } : { kind: 'fix' };
}

/** KAN-230: a running stage of the technician that no job or inspection tile shows. */
export interface HiddenRunning {
  card: JobCard;
  log: StageLog;
  problem: Problem | null;
  /** Started on an earlier day in the shop's time zone: stopping now records all that time. */
  fromEarlierDay: boolean;
}

/**
 * KAN-230: every running stage of the technician that myJobs / myInspections do not show (problem not
 * assigned to them, not approved, no problem, card in another phase...). Each must still be stoppable on
 * My work, or the one-running-stage rule refuses every Start with no way out.
 */
export function myHiddenRunning(
  items: BoardItem[],
  technicianId: string,
  shownLogIds: ReadonlySet<string>,
  calendars: ShopCalendar[],
  now = Date.now(),
): HiddenRunning[] {
  const out: HiddenRunning[] = [];
  for (const item of items) {
    const zone = calendarFor(calendars, item.card.branch_id)?.time_zone ?? localZone();
    for (const log of item.stageLogs) {
      if (log.ended_at || log.technician_id !== technicianId || shownLogIds.has(log.id)) continue;
      out.push({
        card: item.card,
        log,
        problem: item.problems.find((p) => p.id === log.problem_id) ?? null,
        fromEarlierDay: zonedDate(Date.parse(log.started_at), zone) < zonedDate(now, zone),
      });
    }
  }
  return out.sort((a, b) => Date.parse(a.log.started_at) - Date.parse(b.log.started_at));
}
