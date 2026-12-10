import { describe, expect, it } from 'vitest';
import { attentionCount, countermeasureState, kaizenCloseBlocker, kaizenRef, kaizenStatus } from '../../src/lib/vehicleService/index.ts';
import type { Countermeasure } from '../../src/lib/vehicleService/index.ts';

const today = '2026-12-10';
const cm = (over: Partial<Countermeasure> = {}): Countermeasure => ({
  id: 'c',
  kaizen_id: 'k',
  action: 'Set reorder level',
  owner: 'Stores',
  due_date: '2026-12-15',
  done_at: null,
  done_note: null,
  check_on: null,
  checked_at: null,
  effective: null,
  check_note: null,
  ...over,
});
const done = { done_at: '2026-12-09T10:00:00Z' };
const effective = { ...done, checked_at: '2026-12-10T10:00:00Z', effective: true };
const failed = { ...done, checked_at: '2026-12-10T10:00:00Z', effective: false };

describe('countermeasure state', () => {
  it('is to do, then overdue after the due date', () => {
    expect(countermeasureState(cm(), today)).toBe('open');
    expect(countermeasureState(cm({ due_date: '2026-12-10' }), today)).toBe('open');
    expect(countermeasureState(cm({ due_date: '2026-12-09' }), today)).toBe('overdue');
  });
  it('waits for its check date once done, then the check is due', () => {
    expect(countermeasureState(cm({ ...done, check_on: '2026-12-20' }), today)).toBe('done');
    expect(countermeasureState(cm({ ...done, check_on: '2026-12-10' }), today)).toBe('check_due');
    expect(countermeasureState(cm(done), today)).toBe('check_due');
  });
  it('ends effective or not effective', () => {
    expect(countermeasureState(cm(effective), today)).toBe('effective');
    expect(countermeasureState(cm(failed), today)).toBe('not_effective');
  });
});

describe('record status and closing', () => {
  const k = (root_cause: string | null, countermeasures: Countermeasure[], closed_at: string | null = null) => ({ root_cause, countermeasures, closed_at });
  it('moves analysing → acting → checking → closed', () => {
    expect(kaizenStatus(k(null, [cm()]))).toBe('analysing');
    expect(kaizenStatus(k('No reorder level', []))).toBe('analysing');
    expect(kaizenStatus(k('No reorder level', [cm()]))).toBe('acting');
    expect(kaizenStatus(k('No reorder level', [cm(done)]))).toBe('checking');
    expect(kaizenStatus(k('No reorder level', [cm(failed)]))).toBe('acting');
    expect(kaizenStatus(k('No reorder level', [cm(failed), cm(effective)]))).toBe('checking');
    expect(kaizenStatus(k('x', [], '2026-12-10T00:00:00Z'))).toBe('closed');
  });
  it('gives the same reasons as the database for refusing to close', () => {
    expect(kaizenCloseBlocker(k('  ', [cm(effective)]))).toBe('Give the root cause');
    expect(kaizenCloseBlocker(k('r', []))).toBe('Add a countermeasure');
    expect(kaizenCloseBlocker(k('r', [cm(effective), cm(done), cm()]))).toBe('2 countermeasures are not done and checked');
    expect(kaizenCloseBlocker(k('r', [cm(failed)]))).toBe('No countermeasure was effective; add another');
    expect(kaizenCloseBlocker(k('r', [cm(failed), cm(effective)]))).toBeNull();
  });
  it('counts overdue countermeasures and due checks on open records only', () => {
    const list = [cm({ due_date: '2026-12-01' }), cm(done), cm(effective)];
    expect(attentionCount({ closed_at: null, countermeasures: list }, today)).toEqual({ overdue: 1, checkDue: 1 });
    expect(attentionCount({ closed_at: '2026-12-10T00:00:00Z', countermeasures: list }, today)).toEqual({ overdue: 0, checkDue: 0 });
  });
  it('labels records PS-n', () => {
    expect(kaizenRef({ kaizen_no: 7 })).toBe('PS-7');
  });
});
