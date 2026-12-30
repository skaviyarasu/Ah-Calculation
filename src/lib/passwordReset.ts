import { MIN_PASSWORD, checkRequest } from '../../supabase/functions/admin-set-password/check.ts';
import { isConnectionError } from './connection.ts';

/**
 * "Forgot password?": the person asks for an email, opens its link and chooses a new password.
 * The email template links to the app's own address with the one-time code, <site>/#reset=<code>, not to supabase.co,
 * which some mobile networks block. The code is used only when the new password is saved, so a mail scanner that opens
 * the link does not use it up. Supabase's standard link (it signs in and comes back with type=recovery) works too.
 */
export type ResetLink = { kind: 'code'; code: string } | { kind: 'session' } | { kind: 'expired' };
export interface ResetNotice {
  title: string;
  why?: string;
  next: string;
}

export function readResetLink(hash: string): ResetLink | null {
  const p = new URLSearchParams(hash.replace(/^#/, ''));
  const code = p.get('reset');
  if (code !== null) return /^[\w-]{20,200}$/.test(code) ? { kind: 'code', code } : { kind: 'expired' };
  if (p.get('type') === 'recovery' && p.get('access_token')) return { kind: 'session' };
  if (p.get('error_code') === 'otp_expired') return { kind: 'expired' };
  return null;
}

/** What is wrong with the new password, or null. The same rules as the administrator's reset. */
export function newPasswordProblem(password: string, again: string): string | null {
  const checked = checkRequest({ userId: '00000000-0000-0000-0000-000000000000', password });
  if (!password) return `Type a new password of at least ${MIN_PASSWORD} characters.`;
  if (!checked.ok) return checked.error;
  return password === again ? null : 'The two passwords are not the same. Type both again.';
}

const NO_CONNECTION = { title: 'No connection to the server', next: 'Next: check your internet connection, or try another network, then try again.' };
export const LINK_EXPIRED: ResetNotice = {
  title: 'This link no longer works',
  why: 'A link works once and only for a short time. A newer email also stops the older one.',
  next: 'Next: ask for a new email, then open the link in the newest one.',
};

/** Why the reset email was not sent. */
export function sendProblem(message: string): ResetNotice {
  if (isConnectionError(message)) return { ...NO_CONNECTION, why: 'No email was sent.' };
  if (/security purposes|rate limit|too many/i.test(message)) return { title: 'Please wait a little', why: 'An email was asked for a short time ago.', next: 'Next: look in your inbox and spam folder first. If nothing came, try again later.' };
  if (/validate email|invalid format|email address .* invalid/i.test(message)) return { title: 'This is not an email address', next: 'Next: check the email you typed and try again.' };
  return { title: 'The email could not be sent', why: message, next: 'Next: ask your administrator to reset your password.' };
}

/** Why the new password was not saved. linkOver: the link is used up, a new email is needed. */
export function saveProblem(message: string): ResetNotice & { linkOver?: boolean } {
  if (isConnectionError(message)) return { ...NO_CONNECTION, why: 'It is not known whether the new password was saved.' };
  if (/expired|token.*invalid|invalid.*token|session.*missing|otp/i.test(message)) return { ...LINK_EXPIRED, linkOver: true };
  if (/different from the old/i.test(message)) return { title: 'This is your old password', next: 'Next: choose a different one.' };
  return { title: 'The new password was not saved', why: message, next: 'Next: try again. If it still fails, ask your administrator to reset your password.' };
}
