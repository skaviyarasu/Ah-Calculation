import { describe, expect, it } from 'vitest';
import { BAN_FOREVER, checkRequest, usageText } from '../../supabase/functions/admin-manage-user/check.ts';

const me = '11111111-1111-4111-8111-111111111111';
const other = '3f2b8c1e-4a5d-4e6f-9a0b-1c2d3e4f5a6b';

describe('admin-manage-user checks (KAN-256)', () => {
  it('accepts disable, enable and delete for another user', () => {
    for (const action of ['disable', 'enable', 'delete'] as const) expect(checkRequest({ action, userId: other }, me)).toEqual({ ok: true, action, userId: other });
  });
  it('refuses unknown actions and missing users', () => {
    expect(checkRequest({ action: 'ban', userId: other }, me)).toEqual({ ok: false, error: 'Unknown action.' });
    expect(checkRequest({ action: 'delete' }, me)).toMatchObject({ ok: false });
  });
  it('you cannot disable or delete yourself', () => {
    expect(checkRequest({ action: 'disable', userId: me }, me)).toEqual({ ok: false, error: 'You cannot disable your own account.' });
    expect(checkRequest({ action: 'delete', userId: me }, me)).toEqual({ ok: false, error: 'You cannot delete your own account.' });
  });
  it('bans for about 100 years', () => {
    expect(BAN_FOREVER).toBe('876000h');
  });
  it('says what records a user has in plain words', () => {
    expect(
      usageText([
        { record: 'vs_job_cards.created_by', n: 3 },
        { record: 'vs_job_cards.delivered_by', n: 2 },
        { record: 'battery_optimization_jobs.user_id', n: 1 },
        { record: 'vs_andon_calls.raised_by', n: 4 },
      ]),
    ).toBe('5 job cards, 1 Job Optimizer jobs, 4 andon calls');
  });
});
