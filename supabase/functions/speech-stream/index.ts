// Supabase Edge Function: speech-stream (KAN-152)
//
// Live voice typing: a WebSocket relay between the phone and Sarvam realtime speech to text, so
// the words show while the person is still speaking. Protocol and logic: relay.ts.
//
// - Deploy with Verify JWT OFF (--no-verify-jwt): a browser WebSocket cannot send the
//   Authorization header. The phone sends its session token as the first message instead, and
//   this function checks it (signed in + sales or service permission, KAN-218) before opening Sarvam.
// - The Sarvam key stays on the server: secret SARVAM_API_KEY (same as speech-to-text).
import { createClient } from 'jsr:@supabase/supabase-js@2';
import { createRelay, sarvamUrl, type Sock } from './relay.ts';

const url = Deno.env.get('SUPABASE_URL')!;
const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!;

async function auth(token: string) {
  if (!token) return 'not_signed_in' as const;
  const asCaller = createClient(url, anonKey, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await asCaller.auth.getUser(token);
  if (error || !data.user) return 'not_signed_in' as const;
  // KAN-218: sales (use_price_calculator) or service (view_job_cards, or record_own_work for technicians).
  // KAN-226: marketing (record_expo_leads) for the expo lead form.
  const checks = await Promise.all([
    asCaller.rpc('sp_can', { p_permission: 'use_price_calculator' }),
    asCaller.rpc('vehicle_service_can', { p_permission: 'view_job_cards' }),
    asCaller.rpc('vehicle_service_can', { p_permission: 'record_own_work' }),
    asCaller.rpc('mk_can', { p_permission: 'record_expo_leads' }),
  ]);
  if (checks.some((c) => c.data === true)) return 'ok' as const;
  return checks.some((c) => c.error) ? ('failed' as const) : ('not_allowed' as const);
}

Deno.serve((req) => {
  if ((req.headers.get('upgrade') ?? '').toLowerCase() !== 'websocket') {
    return new Response(JSON.stringify({ code: 'failed', error: 'Connect with a WebSocket.' }), {
      status: 426,
      headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' },
    });
  }
  const apiKey = Deno.env.get('SARVAM_API_KEY');
  const { socket, response } = Deno.upgradeWebSocket(req);
  socket.binaryType = 'arraybuffer';

  const relay = createRelay({
    client: socket as unknown as Sock,
    auth,
    log: (...a) => console.log('speech-stream', ...a),
    openSarvam: ({ onOpen, onMessage, onClose }, english) => {
      if (!apiKey) throw new Error('SARVAM_API_KEY is not set for this function.');
      // Deno lets a WebSocket client send headers (non-standard option).
      const ws = new WebSocket(sarvamUrl(english), { headers: { 'api-subscription-key': apiKey } } as unknown as string[]);
      ws.onopen = onOpen;
      ws.onmessage = (e) => onMessage(typeof e.data === 'string' ? e.data : new TextDecoder().decode(e.data as ArrayBuffer));
      ws.onclose = (e) => onClose(e.code, e.reason);
      ws.onerror = () => console.log('speech-stream', 'sarvam socket error');
      return ws as unknown as Sock;
    },
  });

  socket.onmessage = (e) => {
    if (typeof e.data === 'string') relay.onClientText(e.data);
    else if (e.data instanceof ArrayBuffer) relay.onClientBinary(new Uint8Array(e.data));
  };
  socket.onclose = () => relay.onClientClose();
  socket.onerror = () => relay.onClientClose();
  return response;
});
