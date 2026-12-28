// Supabase Edge Function: admin-set-password (KAN-254)
//
// Admin Studio → Users → Manage → Reset password. The administrator sets a new password for a user and gives
// it to them in person (as with Register User / admin-create-user). The user signs in with it straight away.
//
// - The caller must be signed in AND have the 'admin' role (checked against user_roles).
// - The service-role key never leaves the server (Supabase gives it to every Edge Function).
// - The password is never logged; the log line records who reset whose password, and when.
//
// Deploy: npx supabase functions deploy admin-set-password --remote=<project-ref> --use-api (JWT check on).
import { createClient } from 'jsr:@supabase/supabase-js@2';
import { checkRequest } from './check.ts';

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

  // 1. Who is calling?
  const authHeader = req.headers.get('Authorization') ?? '';
  if (!authHeader.startsWith('Bearer ')) return json(401, { error: 'Sign in first.' });
  const asCaller = createClient(url, anonKey, { global: { headers: { Authorization: authHeader } } });
  const { data: callerData, error: callerError } = await asCaller.auth.getUser();
  if (callerError || !callerData.user) return json(401, { error: 'Your session has expired. Sign in again.' });
  const callerId = callerData.user.id;

  // 2. Administrators only.
  const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: adminRow, error: roleError } = await admin
    .from('user_roles')
    .select('role')
    .eq('user_id', callerId)
    .eq('role', 'admin')
    .maybeSingle();
  if (roleError) return json(500, { error: `Could not check your role: ${roleError.message}` });
  if (!adminRow) return json(403, { error: 'Only administrators can reset passwords.' });

  // 3. Check the request.
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return json(400, { error: 'Invalid request body.' });
  }
  const checked = checkRequest(body);
  if (!checked.ok) return json(400, { error: checked.error });
  const { userId, password } = checked.value;

  // 4. Set the password (the user's other sessions stay signed in until they expire).
  const { data: updated, error: updateError } = await admin.auth.admin.updateUserById(userId, { password });
  if (updateError || !updated.user) {
    const msg = updateError?.message ?? 'unknown error';
    return json(/not found|no user/i.test(msg) ? 404 : 400, { error: `Could not reset the password: ${msg}` });
  }

  console.log(JSON.stringify({ event: 'admin_set_password', by: callerId, user: userId, at: new Date().toISOString() }));
  return json(200, { id: userId, email: updated.user.email ?? null });
});
