import { describe, expect, it } from 'vitest';
import {
  buildSkillJobs,
  currentLevels,
  measureSkills,
  monthlyTrend,
  planState,
  plansNeedingReview,
  skillKey,
  suggestLevel,
  technicianTotal,
  type SkillJob,
  type SkillLevelRecord,
  type SkillPlan,
  type SkillWorkData,
} from '../../src/lib/vehicleService/skills.ts';

const thresholds = { skill_min_jobs: 3, skill_on_standard_pct: 70, skill_first_time_pct: 90 };
const types = [{ id: 'vs', deviation_tolerance_pct: 10, skill_period_days: 90 }];
const NOW = new Date('2026-12-11T12:00:00Z');

const job = (over: Partial<SkillJob> = {}): SkillJob => ({
  problemId: Math.random().toString(36).slice(2),
  technicianId: 'ravi',
  problemTypeId: 'charger',
  serviceTypeId: 'vs',
  deliveredAt: '2026-12-01T10:00:00Z',
  actualMinutes: 100,
  standardMinutes: 120,
  firstCheckPassed: true,
  cameBack: false,
  ...over,
});

describe('buildSkillJobs', () => {
  const data: SkillWorkData = {
    cards: [{ id: 'c1', service_type_id: 'vs', delivered_at: '2026-12-01T10:00:00Z' }],
    problems: [
      { id: 'p1', job_card_id: 'c1', technician_id: 'ravi', problem_type_id: 'charger', estimated_hours: 2, approval: 'approved', status: 'fixed' },
      { id: 'p2', job_card_id: 'c1', technician_id: 'ravi', problem_type_id: 'brakes', estimated_hours: null, approval: 'approved', status: 'fixed' },
      { id: 'p3', job_card_id: 'c1', technician_id: 'ravi', problem_type_id: 'charger', estimated_hours: 1, approval: 'declined', status: 'open' },
      { id: 'p4', job_card_id: 'c1', technician_id: null, problem_type_id: 'charger', estimated_hours: 1, approval: 'approved', status: 'fixed' },
      { id: 'p5', job_card_id: 'c1', technician_id: 'ravi', problem_type_id: 'charger', estimated_hours: 1, approval: 'approved', status: 'not_fixed' },
    ],
    stageLogs: [
      // Ravi 90 min + 30 min unassigned on p1; Mani's 60 min is not Ravi's time; an open log is ignored.
      { problem_id: 'p1', technician_id: 'ravi', started_at: '2026-11-30T09:00:00Z', ended_at: '2026-11-30T10:30:00Z' },
      { problem_id: 'p1', technician_id: null, started_at: '2026-11-30T11:00:00Z', ended_at: '2026-11-30T11:30:00Z' },
      { problem_id: 'p1', technician_id: 'mani', started_at: '2026-11-30T12:00:00Z', ended_at: '2026-11-30T13:00:00Z' },
      { problem_id: 'p2', technician_id: 'ravi', started_at: '2026-11-30T14:00:00Z', ended_at: null },
    ],
    checkItems: [
      { problem_id: 'p1', passed: false, checked_at: '2026-11-30T15:00:00Z' },
      { problem_id: 'p1', passed: true, checked_at: '2026-11-30T17:00:00Z' },
      { problem_id: 'p2', passed: true, checked_at: '2026-11-30T15:00:00Z' },
    ],
    cameBack: ['p2'],
  };
  const jobs = buildSkillJobs(data, [{ id: 'brakes', standard_hours: 1.5 }, { id: 'charger', standard_hours: 3 }]);

  it('keeps approved, fixed problems with a technician and a type', () => {
    expect(jobs.map((j) => j.problemId)).toEqual(['p1', 'p2']);
  });
  it("counts the technician's own and unassigned closed logs", () => {
    expect(jobs[0].actualMinutes).toBe(120);
    expect(jobs[1].actualMinutes).toBe(0);
  });
  it("uses the problem's estimate, else the type's standard", () => {
    expect(jobs[0].standardMinutes).toBe(120);
    expect(jobs[1].standardMinutes).toBe(90);
  });
  it('first-time-right is the first check covering the problem', () => {
    expect(jobs[0].firstCheckPassed).toBe(false);
    expect(jobs[1].firstCheckPassed).toBe(true);
  });
  it('marks confirmed comebacks', () => {
    expect(jobs[1].cameBack).toBe(true);
    expect(jobs[0].cameBack).toBe(false);
  });
});

describe('measureSkills', () => {
  it('worked example: 4 jobs, 3 within standard + 10% tolerance, 1 untimed, 1 failed first check', () => {
    const m = measureSkills(
      [
        job({ actualMinutes: 100, standardMinutes: 120 }),
        job({ actualMinutes: 132, standardMinutes: 120 }), // exactly 120 × 1.10: within
        job({ actualMinutes: 150, standardMinutes: 120, firstCheckPassed: false }),
        job({ actualMinutes: 0, standardMinutes: 120, firstCheckPassed: null }),
      ],
      types,
      { now: NOW },
    ).get(skillKey('ravi', 'charger'))!;
    expect(m).toEqual({ jobs: 4, timed: 3, withinStandard: 2, actualMinutes: 382, standardMinutes: 360, checked: 3, right: 2, comebacks: 0 });
  });
  it("leaves out jobs older than the service type's period", () => {
    const m = measureSkills([job({ deliveredAt: '2026-08-01T00:00:00Z' }), job()], types, { now: NOW });
    expect(m.get(skillKey('ravi', 'charger'))!.jobs).toBe(1);
  });
});

describe('suggestLevel', () => {
  const measure = (over = {}) => ({ jobs: 5, timed: 5, withinStandard: 4, actualMinutes: 500, standardMinutes: 500, checked: 5, right: 5, comebacks: 0, ...over });
  it('no jobs: no suggestion', () => expect(suggestLevel(undefined, thresholds)).toBeNull());
  it('fewer than the minimum jobs: 1', () => expect(suggestLevel(measure({ jobs: 2 }), thresholds)).toBe(1));
  it('at standard on time and quality, no comebacks: 3', () => expect(suggestLevel(measure(), thresholds)).toBe(3));
  it('below the time threshold: 2', () => expect(suggestLevel(measure({ withinStandard: 3 }), thresholds)).toBe(2));
  it('below the first-time-right threshold: 2', () => expect(suggestLevel(measure({ right: 4 }), thresholds)).toBe(2));
  it('a comeback: 2', () => expect(suggestLevel(measure({ comebacks: 1 }), thresholds)).toBe(2));
  it('no timed or no checked jobs: not yet 3', () => {
    expect(suggestLevel(measure({ timed: 0, withinStandard: 0 }), thresholds)).toBe(2);
    expect(suggestLevel(measure({ checked: 0, right: 0 }), thresholds)).toBe(2);
  });
  it('never suggests 4', () => expect(suggestLevel(measure({ jobs: 100, timed: 100, withinStandard: 100, checked: 100, right: 100 }), thresholds)).toBe(3));
});

describe('levels and plans', () => {
  const rec = (level: 0 | 1 | 2 | 3 | 4, set_at: string): SkillLevelRecord => ({ id: set_at, technician_id: 'ravi', problem_type_id: 'charger', level, suggested_level: null, note: 'x', set_by: null, set_at });
  it('the latest record is the current level', () => {
    const levels = currentLevels([rec(1, '2026-10-01T00:00:00Z'), rec(3, '2026-12-01T00:00:00Z'), rec(2, '2026-11-01T00:00:00Z')]);
    expect(levels.get(skillKey('ravi', 'charger'))!.level).toBe(3);
  });
  const plan = (over: Partial<SkillPlan> = {}): SkillPlan => ({
    id: 'pl', technician_id: 'ravi', problem_type_id: 'charger', target_level: 3, action: 'Work with Mani', due_date: '2027-01-31', next_review_on: '2026-12-20',
    review_note: null, created_at: '2026-11-01T00:00:00Z', closed_at: null, close_note: null, ...over,
  });
  it('plan state', () => {
    expect(planState(plan(), 2, '2026-12-11')).toBe('on_track');
    expect(planState(plan(), 2, '2026-12-20')).toBe('review_due');
    expect(planState(plan(), 2, '2027-02-01')).toBe('overdue');
    expect(planState(plan(), 3, '2027-02-01')).toBe('reached');
  });
  it('lists open plans that need a supervisor', () => {
    const due = plansNeedingReview([plan(), plan({ id: 'b', next_review_on: '2026-12-01' }), plan({ id: 'c', next_review_on: '2026-12-01', closed_at: '2026-12-05T00:00:00Z' })], new Map(), '2026-12-11');
    expect(due.map((d) => d.plan.id)).toEqual(['b']);
  });
});

describe('a technician against themselves', () => {
  const jobs = [
    job({ deliveredAt: '2026-10-05T00:00:00Z', actualMinutes: 200 }),
    job({ deliveredAt: '2026-11-05T00:00:00Z' }),
    job({ deliveredAt: '2026-11-20T00:00:00Z' }),
    job({ technicianId: 'mani', deliveredAt: '2026-11-20T00:00:00Z' }),
  ];
  it('monthly trend, oldest first, own jobs only', () => {
    const t = monthlyTrend(jobs, 'ravi', types);
    expect(t.map((x) => [x.month, x.measure.jobs, x.measure.withinStandard])).toEqual([
      ['2026-10', 1, 0],
      ['2026-11', 2, 2],
    ]);
  });
  it('total since a date', () => expect(technicianTotal(jobs, 'ravi', types, '2026-11-01T00:00:00Z').jobs).toBe(2));
});
