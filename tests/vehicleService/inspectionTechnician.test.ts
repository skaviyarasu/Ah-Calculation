import { describe, expect, it } from 'vitest';
import {
  buildInspectionJobs,
  inspectionPlan,
  inspectionStage,
  inspectionToPlan,
  inspectionTotal,
  myInspections,
  plannedStartOf,
  planWarnings,
  technicianStages,
} from '../../src/lib/vehicleService/index.ts';
import type { BoardItem, JobCard, ServiceStage, ShopCalendar, StageLog } from '../../src/lib/vehicleService/index.ts';

// KAN-110: inspection assigned to a technician. India Standard Time is UTC+5:30.
const ist = (local: string) => new Date(`${local}+05:30`).toISOString();
const now = Date.parse(ist('2026-12-09T10:00:00'));
const cal: ShopCalendar = { id: 'default', branch_id: null, time_zone: 'Asia/Kolkata', hours: [], holidays: [] };

const stage = (id: string, sort: number, technician_stage: boolean, inspection_stage = false): ServiceStage => ({
  id, service_type_id: 'svc', name: id, sort_order: sort, active: true, standard_minutes: inspection_stage ? 30 : null, technician_stage, inspection_stage,
});
const stages = [stage('received', 10, false), stage('inspection', 15, true, true), stage('repair', 40, true)];

const card = (over: Partial<JobCard> = {}): JobCard =>
  ({
    id: 'jc', job_card_no: 'VS-1', customer_name: 'A', status: 'open', phase: 'inspection', branch_id: null, service_type_id: 'svc',
    expected_delivery_at: null, revised_delivery_at: null, delivered_at: null,
    inspection_technician_id: 'ravi', inspection_planned_start_at: ist('2026-12-09T09:00:00'), inspection_planned_end_at: ist('2026-12-09T09:30:00'), inspection_done_at: null,
    ...over,
  }) as JobCard;
const log = (over: Partial<StageLog> = {}): StageLog =>
  ({ id: 'l1', job_card_id: 'jc', stage_id: 'inspection', problem_id: null, technician_id: 'ravi', started_at: ist('2026-12-09T09:05:00'), ended_at: null, notes: null, ...over }) as StageLog;
const item = (c: JobCard, stageLogs: StageLog[] = []): BoardItem => ({ card: c, problems: [], stageLogs }) as unknown as BoardItem;

describe('stages', () => {
  it('the inspection stage is not a problem stage', () => {
    expect(technicianStages(stages, 'svc').map((s) => s.id)).toEqual(['repair']);
    expect(inspectionStage(stages, 'svc')?.id).toBe('inspection');
    expect(inspectionStage(stages, 'other')).toBeNull();
  });
});

describe('myInspections', () => {
  it("lists the technician's inspection planned today, with its running log", () => {
    const [x] = myInspections([item(card(), [log()])], 'ravi', [cal], stages, now);
    expect(x.card.id).toBe('jc');
    expect(x.running?.id).toBe('l1');
    expect(x.carriedOver).toBe(false);
  });
  it("leaves out other technicians', finished, moved-on and future inspections", () => {
    expect(myInspections([item(card({ inspection_technician_id: 'mani' }))], 'ravi', [cal], stages, now)).toEqual([]);
    expect(myInspections([item(card({ inspection_done_at: ist('2026-12-09T09:40:00') }))], 'ravi', [cal], stages, now)).toEqual([]);
    expect(myInspections([item(card({ phase: 'quotation' }))], 'ravi', [cal], stages, now)).toEqual([]);
    expect(myInspections([item(card({ inspection_planned_start_at: ist('2026-12-10T09:00:00'), inspection_planned_end_at: ist('2026-12-10T09:30:00') }))], 'ravi', [cal], stages, now)).toEqual([]);
  });
  it('an unplanned inspection shows today; an earlier one is carried over', () => {
    expect(myInspections([item(card({ inspection_planned_start_at: null, inspection_planned_end_at: null }))], 'ravi', [cal], stages, now)).toHaveLength(1);
    const [old] = myInspections([item(card({ inspection_planned_start_at: ist('2026-12-08T09:00:00'), inspection_planned_end_at: ist('2026-12-08T09:30:00') }))], 'ravi', [cal], stages, now);
    expect(old.carriedOver).toBe(true);
  });
  it('orders by planned start with problems', () => {
    const [x] = myInspections([item(card())], 'ravi', [cal], stages, now);
    expect(plannedStartOf(x)).toBe(Date.parse(ist('2026-12-09T09:00:00')));
  });
});

describe('day board', () => {
  it('a planned inspection books time and overlaps a problem in the same slot', () => {
    const insp = inspectionPlan(card());
    expect(insp.problem.id).toBe('jc');
    const other = inspectionPlan(card({ id: 'jc2', inspection_planned_start_at: ist('2026-12-09T09:15:00'), inspection_planned_end_at: ist('2026-12-09T09:45:00') }));
    expect(planWarnings(insp, [insp, other])).toEqual(['overlap']);
  });
  it('to plan: open, in Inspection, not finished, no planned start', () => {
    expect(inspectionToPlan(card({ inspection_planned_start_at: null }))).toBe(true);
    expect(inspectionToPlan(card())).toBe(false);
    expect(inspectionToPlan(card({ inspection_planned_start_at: null, phase: 'planning' }))).toBe(false);
  });
});

describe('inspections in the technician numbers', () => {
  const data = {
    cards: [
      { id: 'c1', service_type_id: 'svc', delivered_at: ist('2026-12-01T17:00:00') },
      { id: 'c2', service_type_id: 'svc', delivered_at: ist('2026-12-02T17:00:00') },
    ],
    problems: [],
    stageLogs: [],
    checkItems: [],
    cameBack: [],
    cardLogs: [
      // c1: 20 + 12 min in two runs; c2: 40 min (over 30 + 10%); a received-stage log and an open log don't count.
      { job_card_id: 'c1', stage_id: 'inspection', technician_id: 'ravi', started_at: ist('2026-11-30T09:00:00'), ended_at: ist('2026-11-30T09:20:00') },
      { job_card_id: 'c1', stage_id: 'inspection', technician_id: 'ravi', started_at: ist('2026-11-30T10:00:00'), ended_at: ist('2026-11-30T10:12:00') },
      { job_card_id: 'c2', stage_id: 'inspection', technician_id: 'ravi', started_at: ist('2026-12-01T09:00:00'), ended_at: ist('2026-12-01T09:40:00') },
      { job_card_id: 'c2', stage_id: 'received', technician_id: 'ravi', started_at: ist('2026-12-01T08:00:00'), ended_at: ist('2026-12-01T08:10:00') },
      { job_card_id: 'c2', stage_id: 'inspection', technician_id: 'mani', started_at: ist('2026-12-01T11:00:00'), ended_at: null },
    ],
  };
  it('one inspection per job card and technician, against the stage standard + tolerance', () => {
    const jobs = buildInspectionJobs(data, stages);
    expect(jobs.map((j) => [j.actualMinutes, j.standardMinutes])).toEqual([[32, 30], [40, 30]]);
    expect(inspectionTotal(jobs, 'ravi', [{ id: 'svc', deviation_tolerance_pct: 10 }], ist('2026-11-01T00:00:00'))).toEqual({ jobs: 2, timed: 2, withinStandard: 1, actualMinutes: 72, standardMinutes: 60 });
  });
});
