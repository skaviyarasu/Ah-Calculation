import { describe, expect, it } from 'vitest';
import { checkRequest } from '../../supabase/functions/admin-set-password/check.ts';

const id = '3f2b8c1e-4a5d-4e6f-9a0b-1c2d3e4f5a6b';

describe('admin-set-password checks (KAN-254)', () => {
  it('accepts a user id and a password of 8+ characters', () => {
    expect(checkRequest({ userId: id, password: 'Genie2026' })).toEqual({ ok: true, value: { userId: id, password: 'Genie2026' } });
  });
  it('needs a user', () => {
    expect(checkRequest({ password: 'Genie2026' })).toMatchObject({ ok: false });
    expect(checkRequest({ userId: 'abc', password: 'Genie2026' })).toMatchObject({ ok: false });
    expect(checkRequest(null)).toMatchObject({ ok: false });
  });
  it('refuses short, padded or too long passwords', () => {
    expect(checkRequest({ userId: id, password: 'short1' })).toEqual({ ok: false, error: 'The password must be at least 8 characters.' });
    expect(checkRequest({ userId: id, password: ' Genie2026' })).toMatchObject({ ok: false });
    expect(checkRequest({ userId: id, password: 'x'.repeat(73) })).toMatchObject({ ok: false });
  });
});
