// Supabase Edge Function: admin-manage-user (KAN-256)
//
// Admin Studio → Users → Manage:
// - disable: sign-in blocked, roles removed at once (open sessions lose access; roles kept in app metadata),
//   history keeps the name. Anyone but yourself.
// - enable: sign-in allowed again and the kept roles given back.
// - delete: only an account that was never used (admin_user_usage finds no record); removed for good.
//   A used account cannot be deleted here: its records would block the delete or lose their history.
// The caller must be signed in AND have the 'admin' role. The service-role key never leaves the server.
//
// Deploy: npx supabase functions deploy admin-manage-user --remote=<project-ref> --use-api (JWT check on).
import { createClient } from 'jsr:@supabase/supabase-js@2';
import { BAN_FOREVER, checkRequest, usageText } from './check.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (status: number, body: Record<string, unknown>) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json(405, { error: 'Use POST.' });

  const url = Deno.env.get('SUPABASE_URL')!;
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!;
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

  const authHeader = req.headers.get('Authorization') ?? '';
  if (!authHeader.startsWith('Bearer ')) return json(401, { error: 'Sign in first.' });
  const asCaller = createClient(url, anonKey, { global: { headers: { Authorization: authHeader } } });
  const { data: callerData, error: callerError } = await asCaller.auth.getUser();
  if (callerError || !callerData.user) return json(401, { error: 'Your session has expired. Sign in again.' });
  const callerId = callerData.user.id;

  const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: adminRow, error: roleError } = await admin.from('user_roles').select('role').eq('user_id', callerId).eq('role', 'admin').maybeSingle();
  if (roleError) return json(500, { error: `Could not check your role: ${roleError.message}` });
  if (!adminRow) return json(403, { error: 'Only administrators can disable or delete users.' });

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return json(400, { error: 'Invalid request body.' });
  }
  const checked = checkRequest(body, callerId);
  if (!checked.ok) return json(400, { error: checked.error });
  const { action, userId } = checked;

  const { data: target, error: targetError } = await admin.auth.admin.getUserById(userId);
  if (targetError || !target.user) return json(404, { error: 'This user no longer exists. Click Refresh.' });
  const meta = (target.user.app_metadata ?? {}) as Record<string, unknown>;
  const disabled = typeof meta.disabled_at === 'string';
  const log = (extra: Record<string, unknown>) =>
    console.log(JSON.stringify({ event: `admin_${action}_user`, by: callerId, user: userId, at: new Date().toISOString(), ...extra }));

  if (action === 'disable') {
    if (disabled) return json(400, { error: 'This user is already disabled.' });
    const { data: roleRows, error: rolesError } = await admin.from('user_roles').select('role').eq('user_id', userId);
    if (rolesError) return json(500, { error: `Could not read the roles: ${rolesError.message}` });
    const roles = (roleRows ?? []).map((r) => r.role as string);
    const { error: banError } = await admin.auth.admin.updateUserById(userId, {
      ban_duration: BAN_FOREVER,
      app_metadata: { disabled_at: new Date().toISOString(), disabled_by: callerId, disabled_roles: roles },
    });
    if (banError) return json(400, { error: `Could not disable the user: ${banError.message}` });
    const { error: removeError } = await admin.from('user_roles').delete().eq('user_id', userId);
    if (removeError) return json(500, { error: `Sign-in is blocked, but the roles could not be removed: ${removeError.message}` });
    log({ roles });
    return json(200, { id: userId, disabled: true, roles });
  }

  if (action === 'enable') {
    if (!disabled) return json(400, { error: 'This user is not disabled.' });
    const kept = Array.isArray(meta.disabled_roles) ? (meta.disabled_roles as unknown[]).map(String) : [];
    const { data: known } = kept.length ? await admin.from('role_catalog').select('role').in('role', kept) : { data: [] };
    const roles = kept.filter((r) => (known ?? []).some((k) => k.role === r));
    if (roles.length) {
      const { error: rolesError } = await admin
        .from('user_roles')
        .upsert(roles.map((role) => ({ user_id: userId, role, assigned_by: callerId })), { onConflict: 'user_id,role', ignoreDuplicates: true });
      if (rolesError) return json(500, { error: `Could not give the roles back: ${rolesError.message}` });
    }
    const { error: unbanError } = await admin.auth.admin.updateUserById(userId, {
      ban_duration: 'none',
      app_metadata: { disabled_at: null, disabled_by: null, disabled_roles: null },
    });
    if (unbanError) return json(400, { error: `Could not enable the user: ${unbanError.message}` });
    log({ roles });
    return json(200, { id: userId, disabled: false, roles, droppedRoles: kept.filter((r) => !roles.includes(r)) });
  }

  // delete: only when nothing points to the user
  const { data: usage, error: usageError } = await asCaller.rpc('admin_user_usage', { p_user: userId });
  if (usageError) return json(500, { error: `Could not check the user's records: ${usageError.message}` });
  if ((usage ?? []).length) {
    return json(409, { error: `This user has records (${usageText(usage)}), so the account cannot be deleted. Disable it instead.` });
  }
  const { error: deleteError } = await admin.auth.admin.deleteUser(userId);
  if (deleteError) return json(400, { error: `Could not delete the user: ${deleteError.message}` });
  log({});
  return json(200, { id: userId, deleted: true });
});
