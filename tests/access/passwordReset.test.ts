import { describe, expect, it } from 'vitest';
import { newPasswordProblem, readResetLink, saveProblem, sendProblem } from '../../src/lib/passwordReset.ts';
import { signInProblem } from '../../src/lib/signInProblem.ts';

describe('the link in the reset email', () => {
  it('reads our link, the standard Supabase link and an expired one', () => {
    const code = 'a1b2'.repeat(14);
    expect(readResetLink(`#reset=${code}`)).toEqual({ kind: 'code', code });
    expect(readResetLink(`#reset=pkce_${code}`)).toEqual({ kind: 'code', code: `pkce_${code}` });
    expect(readResetLink('#access_token=x&refresh_token=y&type=recovery')).toEqual({ kind: 'session' });
    expect(readResetLink('#error=access_denied&error_code=otp_expired&error_description=x')).toEqual({ kind: 'expired' });
    expect(readResetLink('#reset=')).toEqual({ kind: 'expired' });
  });
  it('leaves any other address alone', () => {
    for (const h of ['', '#', '#section', '#access_token=x&type=signup']) expect(readResetLink(h), h).toBeNull();
  });
});

describe('the new password', () => {
  it('follows the rules of the administrator reset', () => {
    expect(newPasswordProblem('', '')).toMatch(/at least 8/);
    expect(newPasswordProblem('short', 'short')).toMatch(/at least 8/);
    expect(newPasswordProblem('longenough ', 'longenough ')).toMatch(/space/);
    expect(newPasswordProblem('longenough', 'longenougH')).toMatch(/not the same/);
    expect(newPasswordProblem('longenough', 'longenough')).toBeNull();
  });
  it('tells a used link from other problems', () => {
    for (const m of ['Email link is invalid or has expired', 'Token has expired or is invalid', 'Auth session missing!']) expect(saveProblem(m).linkOver, m).toBe(true);
    for (const m of ['New password should be different from the old password.', 'Failed to fetch', 'User is banned']) expect(saveProblem(m).linkOver, m).toBeUndefined();
    expect(saveProblem('User is banned').why).toBe('User is banned');
  });
});

describe('asking for the email', () => {
  it('says why it was not sent', () => {
    expect(sendProblem('Load failed').title).toMatch(/No connection/);
    expect(sendProblem('For security purposes, you can only request this after 52 seconds.').title).toMatch(/wait/);
    expect(sendProblem('email rate limit exceeded').title).toMatch(/wait/);
    expect(sendProblem('Error sending recovery email').next).toMatch(/administrator/);
  });
  it('is offered on a wrong password only when it is switched on', () => {
    expect(signInProblem('Invalid login credentials').next).toMatch(/administrator/);
    expect(signInProblem('Invalid login credentials', true).next).toMatch(/Forgot password/);
  });
});
