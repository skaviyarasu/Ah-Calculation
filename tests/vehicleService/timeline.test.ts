import { describe, expect, it } from 'vitest';
import {
  countByReason,
  deviationSubject,
  phaseTimes,
  problemTimes,
  stageTimes,
  timeState,
  unexplainedCount,
} from '../../src/lib/vehicleService/index.ts';
import type { PhaseLogEntry, Problem, ServiceStage, StageLog } from '../../src/lib/vehicleService/index.ts';

const now = new Date('2026-12-10T12:00:00Z');
const at = (hhmm: string) => `2026-12-10T${hhmm}:00Z`;

const stage = (id: string, sort: number, standard: number | null): ServiceStage => ({
  id,
  service_type_id: 't',
  name: id,
  sort_order: sort,
  active: true,
  standard_minutes: standard,
  technician_stage: false,
});
const log = (stageId: string, problemId: string | null, start: string, end: string | null): StageLog =>
  ({ id: `${stageId}-${start}`, job_card_id: 'jc', stage_id: stageId, problem_id: problemId, technician_id: null, started_at: at(start), ended_at: end ? at(end) : null, notes: null }) as StageLog;
const problem = (id: string, hours: number | null): Problem => ({
  id,
  job_card_id: 'jc',
  description: id,
  diagnosis: null,
  technician_id: null,
  status: 'open',
  sort_order: 0,
  problem_type_id: null,
  source: 'customer',
  estimated_hours: hours,
  approval: 'approved',
  approval_via: null,
  approval_note: null,
  approval_at: null,
  approval_quotation_id: null,
  needs_analysis: false,
  analysis_hours: null,
  analysis_technician_id: null,
  analysis_started_at: null,
  analysis_done_at: null,
  findings: null,
  spares_state: 'in_hand',
  spares_eta: null,
  spares_note: null,
  outsourced: false,
  outsource_vendor_id: null,
  outsource_sent_at: null,
  outsource_due_at: null,
  outsource_returned_at: null,
});

describe('time state (same rule as the database)', () => {
  it('has no target without a plan', () => {
    expect(timeState(null, 50, 10)).toBe('no_target');
    expect(timeState(0, 50, 10)).toBe('no_target');
  });
  it('is on plan up to the plan, in tolerance up to plan + tolerance, then over', () => {
    expect(timeState(30, 30, 10)).toBe('on_plan');
    expect(timeState(30, 33, 10)).toBe('in_tolerance');
    expect(timeState(30, 33.1, 10)).toBe('over');
    expect(timeState(30, 31, 0)).toBe('over');
  });
});

describe('stage times', () => {
  const stages = [stage('wash', 10, 30), stage('repair', 20, null)];
  it('adds up logs per stage and problem, in stage order, with the standard time', () => {
    const rows = stageTimes([log('repair', 'p1', '08:00', '09:00'), log('wash', 'p1', '09:00', '09:20'), log('wash', 'p1', '10:00', '10:20'), log('wash', null, '10:30', '10:40')], stages, now);
    expect(rows.map((r) => [r.stageId, r.problemId, r.plannedMinutes, r.actualMinutes])).toEqual([
      ['wash', 'p1', 30, 40],
      ['wash', null, 30, 10],
      ['repair', 'p1', null, 60],
    ]);
  });
  it('counts a running log up to now', () => {
    const [row] = stageTimes([log('wash', null, '11:15', null)], stages, now);
    expect(row.actualMinutes).toBe(45);
    expect(row.running).toBe(true);
  });
});

describe('problem times', () => {
  it('gives every problem a row with its estimate in minutes', () => {
    const rows = problemTimes([log('wash', 'p1', '08:00', '09:30')], [problem('p1', 1), problem('p2', null)], now);
    expect(rows).toEqual([
      { problemId: 'p1', plannedMinutes: 60, actualMinutes: 90, running: false },
      { problemId: 'p2', plannedMinutes: null, actualMinutes: 0, running: false },
    ]);
  });
});

describe('phase times', () => {
  const visit = (phase: PhaseLogEntry['phase'], from: string, to: string | null): PhaseLogEntry => ({ id: phase + from, job_card_id: 'jc', phase, entered_at: at(from), left_at: to ? at(to) : null });
  it('adds up visits, counts the current phase to now, and keeps limited phases not reached yet', () => {
    const rows = phaseTimes(
      [visit('inspection', '08:00', '09:00'), visit('quotation', '09:00', '10:00'), visit('inspection', '10:00', '10:30'), visit('quotation', '10:30', null)],
      [{ service_type_id: 't', phase: 'inspection', limit_hours: 1 }, { service_type_id: 't', phase: 'planning', limit_hours: 2 }],
      ['inspection', 'quotation', 'planning', 'in_service'],
      now,
    );
    expect(rows.map((r) => [r.phase, r.visits, r.plannedMinutes, r.actualMinutes, r.running])).toEqual([
      ['inspection', 2, 60, 90, false],
      ['quotation', 2, null, 150, true],
      ['planning', 0, 120, 0, false],
    ]);
  });
});

describe('deviation helpers', () => {
  const names = { stage: (id: string) => `Stage ${id}`, problem: (id: string) => `Problem ${id}` };
  it('describes each kind', () => {
    expect(deviationSubject({ kind: 'stage', stage_id: 's', problem_id: 'p', phase: null }, names.stage, names.problem)).toBe('Stage s · Problem p');
    expect(deviationSubject({ kind: 'stage', stage_id: 's', problem_id: null, phase: null }, names.stage, names.problem)).toBe('Stage s');
    expect(deviationSubject({ kind: 'problem', stage_id: null, problem_id: 'p', phase: null }, names.stage, names.problem)).toBe('Problem p');
    expect(deviationSubject({ kind: 'phase', stage_id: null, problem_id: null, phase: 'in_service' }, names.stage, names.problem)).toBe('In service');
    expect(deviationSubject({ kind: 'delivery', stage_id: null, problem_id: null, phase: null }, names.stage, names.problem)).toBe('Delivery promise');
  });
  it('counts unexplained deviations and groups by reason, unexplained last', () => {
    const rows = [
      { reason_id: 'r1', over_minutes: 10 },
      { reason_id: null, over_minutes: 5 },
      { reason_id: 'r2', over_minutes: 20 },
      { reason_id: 'r2', over_minutes: 30 },
    ];
    expect(unexplainedCount(rows)).toBe(1);
    const reasons = [
      { id: 'r1', name: 'Rework', sort_order: 1, active: true },
      { id: 'r2', name: 'Vendor delay', sort_order: 2, active: true },
    ];
    expect(countByReason(rows, reasons)).toEqual([
      { reasonId: 'r2', name: 'Vendor delay', count: 2, overMinutes: 50 },
      { reasonId: 'r1', name: 'Rework', count: 1, overMinutes: 10 },
      { reasonId: null, name: 'No reason yet', count: 1, overMinutes: 5 },
    ]);
  });
});
