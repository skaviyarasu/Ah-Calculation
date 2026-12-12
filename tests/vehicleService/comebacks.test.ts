import { describe, expect, it } from 'vitest';
import { canLinkRework, comebackRate, followUpStatus, reworkLinkError, sortFollowUps } from '../../src/lib/vehicleService/index.ts';
import type { CustomerContact, Problem } from '../../src/lib/vehicleService/index.ts';

const p = (id: string, technician: string | null, type: string | null, approval: Problem['approval'] = 'approved') =>
  ({ id, technician_id: technician, problem_type_id: type, approval }) as Pick<Problem, 'id' | 'approval' | 'technician_id' | 'problem_type_id'>;

describe('comeback rate', () => {
  const problems = [p('1', 'a', 'charger'), p('2', 'a', 'brakes'), p('3', 'b', 'charger'), p('4', 'b', 'charger'), p('5', 'b', 'horn', 'declined')];
  const back = new Set(['1', '3']);
  it('counts approved problems delivered and those that came back, worst first', () => {
    expect(comebackRate(problems, back, 'technician_id')).toEqual([
      { key: 'a', delivered: 2, comebacks: 1 },
      { key: 'b', delivered: 2, comebacks: 1 },
    ]);
    expect(comebackRate(problems, back, 'problem_type_id')).toEqual([
      { key: 'charger', delivered: 3, comebacks: 2 },
      { key: 'brakes', delivered: 1, comebacks: 0 },
    ]);
  });
});

describe('follow-ups', () => {
  const now = Date.parse('2026-12-11T06:00:00Z');
  const attempt = { id: 'c', job_card_id: 'jc', contacted_at: '2026-12-10T06:00:00Z', channel: 'phone', reached: false, note: 'No answer' } as CustomerContact;
  const due = { dueAt: '2026-12-09T06:00:00Z', attempts: [] };
  const retry = { dueAt: '2026-12-08T06:00:00Z', attempts: [attempt] };
  const upcoming = { dueAt: '2026-12-13T06:00:00Z', attempts: [] };
  it('is upcoming before the due date, due when untried, retry when not reached', () => {
    expect(followUpStatus(upcoming, now)).toBe('upcoming');
    expect(followUpStatus(due, now)).toBe('due');
    expect(followUpStatus(retry, now)).toBe('retry');
  });
  it('lists due first, then retries, then upcoming', () => {
    expect(sortFollowUps([upcoming, retry, due], now)).toEqual([due, retry, upcoming]);
  });
});

describe('link a rework by hand (KAN-115)', () => {
  it('is offered while editable for a problem with no comeback or a dismissed one', () => {
    expect(canLinkRework({ comeback_state: null }, true)).toBe(true);
    expect(canLinkRework({ comeback_state: 'dismissed' }, true)).toBe(true);
    expect(canLinkRework({ comeback_state: 'suggested' }, true)).toBe(false);
    expect(canLinkRework({ comeback_state: 'confirmed' }, true)).toBe(false);
    expect(canLinkRework({ comeback_state: null }, false)).toBe(false);
  });

  it('needs the earlier job and a reason', () => {
    expect(reworkLinkError('', 'x')).toMatch(/Pick the earlier/);
    expect(reworkLinkError('p1', '  ')).toMatch(/Say why/);
    expect(reworkLinkError('p1', 'Same fault')).toBeNull();
  });
});
