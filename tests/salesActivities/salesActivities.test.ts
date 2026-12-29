import { describe, expect, it } from 'vitest';
import type { Activity } from '../../src/lib/salesActivities/index.ts';
import { activityProblem, addDays, challengeProblem, goalsNeedingActivity, isOverdue, kindLabel, nextForGoal, proposeActivities, reasonProblem, todayBuckets } from '../../src/lib/salesActivities/index.ts';

const act = (a: Partial<Activity>): Activity => ({
  id: 'a', owner_id: 'anu', lead_id: 'l1', goal_id: null, kind: 'call', title: null, due_on: '2026-12-16', status: 'planned', outcome: null, closed_at: null, reschedules: 0, created_at: '', ...a,
});

describe('proposed activities', () => {
  it('works back from the close-by date for the stage', () => {
    expect(proposeActivities('negotiation', '2026-12-31', '2026-12-16', [])).toEqual([
      { kind: 'follow_up', due_on: '2026-12-26', take: true },
      { kind: 'negotiation', due_on: '2026-12-29', take: true },
      { kind: 'order', due_on: '2026-12-31', take: true },
    ]);
  });
  it('never before today; close-by in the past counts from today', () => {
    const p = proposeActivities('lead', '2026-12-20', '2026-12-16', []);
    expect(p[0]).toEqual({ kind: 'call', due_on: '2026-12-16', take: true });
    expect(p.every((x) => x.due_on >= '2026-12-16')).toBe(true);
    expect(proposeActivities('customer', '2026-12-01', '2026-12-16', []).at(-1)).toEqual({ kind: 'order', due_on: '2026-12-16', take: true });
  });
  it('a kind already planned is left unticked; a lost lead gets none', () => {
    expect(proposeActivities('customer', '2026-12-31', '2026-12-16', [{ kind: 'call', status: 'planned' }, { kind: 'order', status: 'done' }]).map((x) => x.take)).toEqual([false, true, true]);
    expect(proposeActivities('lost', '2026-12-31', '2026-12-16', [])).toEqual([]);
  });
  it('adds days across months', () => {
    expect(addDays('2026-12-30', 3)).toBe('2027-01-02');
    expect(addDays('2027-03-01', -1)).toBe('2027-02-28');
  });
});

describe('today list and next activity', () => {
  const acts = [
    act({ id: 'o', due_on: '2026-12-10' }),
    act({ id: 't', due_on: '2026-12-16' }),
    act({ id: 'w', due_on: '2026-12-23', goal_id: 'g1' }),
    act({ id: 'x', due_on: '2026-12-24' }),
    act({ id: 'd', due_on: '2026-12-01', status: 'done', outcome: 'ok', closed_at: 'x' }),
  ];
  it('buckets planned activities', () => {
    const b = todayBuckets(acts, '2026-12-16');
    expect([b.overdue, b.today, b.week, b.later].map((l) => l.map((a) => a.id))).toEqual([['o'], ['t'], ['w'], ['x']]);
    expect(isOverdue(acts[0], '2026-12-16')).toBe(true);
    expect(isOverdue(acts[4], '2026-12-16')).toBe(false);
  });
  it('next for a goal prefers its own activity, else the soonest on the lead', () => {
    expect(nextForGoal({ id: 'g1', lead_id: 'l1' }, acts, '2026-12-16')).toMatchObject({ state: 'ok', next: { id: 'w' } });
    expect(nextForGoal({ id: 'g2', lead_id: 'l1' }, acts, '2026-12-16')).toMatchObject({ state: 'overdue', next: { id: 'o' } });
    expect(nextForGoal({ id: 'g3', lead_id: 'l9' }, acts, '2026-12-16')).toEqual({ state: 'none' });
  });
  it("KAN-262: the admin's comment is not a goal's next step, but is due and can be overdue", () => {
    const c = act({ id: 'ac', lead_id: 'l7', kind: 'admin_comment', due_on: '2026-12-15', sent_by: 'u-admin', comment: 'Call him' });
    expect(nextForGoal({ id: 'g7', lead_id: 'l7' }, [c], '2026-12-16')).toEqual({ state: 'none' });
    expect(todayBuckets([c], '2026-12-16').overdue.map((a) => a.id)).toEqual(['ac']);
    expect(kindLabel('admin_comment')).toBe("Admin's comment");
  });
  it('goals needing a next activity leave out reached goals', () => {
    const goals = [{ id: 'g2', lead_id: 'l1' }, { id: 'g3', lead_id: 'l9' }, { id: 'g4', lead_id: 'l8' }];
    expect(goalsNeedingActivity(goals, acts, '2026-12-16', (g) => g.id === 'g4').map((x) => x.goal.id)).toEqual(['g2', 'g3']);
  });
});

describe('checks', () => {
  it('activity, reason and challenge', () => {
    expect(activityProblem({ kind: 'demo', due_on: '2026-12-20', title: '' })).toBeNull();
    expect(activityProblem({ kind: 'lunch', due_on: '2026-12-20', title: '' })).toMatch(/what to do/);
    expect(activityProblem({ kind: 'demo', due_on: '', title: '' })).toMatch(/date/);
    expect(reasonProblem(' ', 'the outcome')).toBe('Type the outcome.');
    expect(reasonProblem('x'.repeat(301), 'the outcome')).toMatch(/longer than 300/);
    expect(challengeProblem({ kind: 'price', detail: 'Too high' })).toBeNull();
    expect(challengeProblem({ kind: 'weather', detail: 'x' })).toMatch(/kind/);
  });
});
