// Supabase Edge Function: speech-to-text (KAN-150)
//
// Voice typing on the sales screens. The phone records a short piece of audio and posts it here
// (multipart form: file, lang). This function sends it to Sarvam AI speech to text and returns
// { text, language }.
//
// - The caller must be signed in AND have the sales permission (sp_can('use_price_calculator'),
//   which admins also pass).
// - The Sarvam key never leaves the server: set the secret SARVAM_API_KEY (see README.md).
// - Errors come back as { error, code }; the app shows a message per code (src/lib/speech/cloud.ts).
//   Keep the codes and limits here in step with that file.
import { createClient } from 'jsr:@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const json = (status: number, body: Record<string, unknown>) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });

const fail = (status: number, code: string, error: string) => json(status, { code, error });

const SARVAM_URL = 'https://api.sarvam.ai/speech-to-text';
const MODEL = 'saaras:v4';
const MAX_BYTES = 5 * 1024 * 1024;
const MIN_BYTES = 1500;
const LANGS: Record<string, { language_code: string; mode: string }> = {
  // KAN-151: the app sends 'auto'; Sarvam detects Tamil or English. Codemix writes Tamil words
  // in Tamil script and English words in English.
  auto: { language_code: 'unknown', mode: 'codemix' },
  // KAN-153: English-only fields (names, company, location): Tamil speech comes back in English letters.
  'auto-en': { language_code: 'unknown', mode: 'translit' },
  'en-IN': { language_code: 'en-IN', mode: 'transcribe' },
  'ta-IN': { language_code: 'ta-IN', mode: 'codemix' }, // English words stay in English
};
const EXT: Record<string, string> = {
  'audio/webm': 'webm',
  'audio/mp4': 'm4a',
  'audio/x-m4a': 'm4a',
  'audio/aac': 'aac',
  'audio/ogg': 'ogg',
  'audio/wav': 'wav',
  'audio/x-wav': 'wav',
  'audio/mpeg': 'mp3',
};

function sarvamCode(status: number, code?: string | null): string {
  if (status === 403 || status === 401) return 'not_set_up';
  if (status === 402 || code === 'insufficient_quota_error' || code === 'seat_budget_exhausted_error') return 'no_credits';
  if (status === 429 || status === 503) return 'busy';
  if (status === 400 || status === 422) return 'bad_audio';
  return 'failed';
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return fail(405, 'failed', 'Use POST.');

  const apiKey = Deno.env.get('SARVAM_API_KEY');
  if (!apiKey) return fail(503, 'not_set_up', 'SARVAM_API_KEY is not set for this function.');

  // 1. Who is calling? Signed in, with a sales or service permission.
  const authHeader = req.headers.get('Authorization') ?? '';
  if (!authHeader.startsWith('Bearer ')) return fail(401, 'not_signed_in', 'Sign in first.');
  const asCaller = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: userData, error: userError } = await asCaller.auth.getUser();
  if (userError || !userData.user) return fail(401, 'not_signed_in', 'Your session has expired. Sign in again.');
  // KAN-218: sales (use_price_calculator) or service (view_job_cards, or record_own_work for technicians).
  // KAN-226: marketing (record_expo_leads) for the expo lead form.
  const checks = await Promise.all([
    asCaller.rpc('sp_can', { p_permission: 'use_price_calculator' }),
    asCaller.rpc('vehicle_service_can', { p_permission: 'view_job_cards' }),
    asCaller.rpc('vehicle_service_can', { p_permission: 'record_own_work' }),
    asCaller.rpc('mk_can', { p_permission: 'record_expo_leads' }),
  ]);
  if (!checks.some((c) => c.data === true)) {
    const permError = checks.find((c) => c.error)?.error;
    if (permError) return fail(500, 'failed', `Could not check your permission: ${permError.message}`);
    return fail(403, 'not_allowed', 'Voice typing is for the sales, service and marketing teams.');
  }

  // 2. The recording.
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return fail(400, 'bad_audio', 'Send the recording as a form with file and lang.');
  }
  const file = form.get('file');
  const lang = LANGS[String(form.get('lang') ?? 'auto')];
  if (!lang) return fail(400, 'failed', 'Unknown language.');
  if (!(file instanceof File)) return fail(400, 'bad_audio', 'No recording was sent.');
  if (file.size < MIN_BYTES) return fail(400, 'bad_audio', 'The recording is empty.');
  if (file.size > MAX_BYTES) return fail(413, 'too_long', 'The recording is too long.');
  // Send the plain type ("audio/webm", not "audio/webm;codecs=opus") with a matching file name.
  const type = (file.type || 'audio/webm').split(';')[0].trim().toLowerCase();
  const ext = EXT[type] ?? 'webm';
  const audio = new File([await file.arrayBuffer()], `speech.${ext}`, { type: EXT[type] ? type : 'audio/webm' });

  // 3. Sarvam.
  const out = new FormData();
  out.append('file', audio);
  out.append('model', MODEL);
  out.append('language_code', lang.language_code);
  out.append('mode', lang.mode);
  let res: Response;
  try {
    res = await fetch(SARVAM_URL, { method: 'POST', headers: { 'api-subscription-key': apiKey }, body: out });
  } catch (e) {
    return fail(502, 'failed', `Could not reach Sarvam: ${e instanceof Error ? e.message : String(e)}`);
  }
  let body: { transcript?: unknown; language_code?: unknown; error?: { message?: string; code?: string } } = {};
  try {
    body = await res.json();
  } catch {
    /* not JSON */
  }
  if (!res.ok) {
    const code = sarvamCode(res.status, body.error?.code);
    console.error('sarvam', res.status, body.error?.code, body.error?.message);
    return fail(code === 'busy' ? 429 : code === 'no_credits' ? 402 : code === 'bad_audio' ? 400 : 502, code, body.error?.message ?? `Sarvam returned ${res.status}.`);
  }
  const text = typeof body.transcript === 'string' ? body.transcript.trim() : '';
  return json(200, { text, language: typeof body.language_code === 'string' ? body.language_code : lang.language_code });
});
