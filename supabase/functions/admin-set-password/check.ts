// KAN-254: checks for admin-set-password, kept free of Deno and Supabase so they can be tested (tests/admin).
export const MIN_PASSWORD = 8;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type SetPasswordRequest = { userId: string; password: string };

/** The request body -> what to change, or the message to show the administrator. */
export function checkRequest(body: unknown): { ok: true; value: SetPasswordRequest } | { ok: false; error: string } {
  const b = (body && typeof body === 'object' ? body : {}) as { userId?: unknown; password?: unknown };
  const userId = String(b.userId ?? '').trim();
  const password = String(b.password ?? '');
  if (!UUID_RE.test(userId)) return { ok: false, error: 'Choose the user whose password to reset.' };
  if (password.length < MIN_PASSWORD) return { ok: false, error: `The password must be at least ${MIN_PASSWORD} characters.` };
  if (password.trim() !== password) return { ok: false, error: 'The password cannot start or end with a space.' };
  if (password.length > 72) return { ok: false, error: 'The password can be at most 72 characters.' };
  return { ok: true, value: { userId, password } };
}
