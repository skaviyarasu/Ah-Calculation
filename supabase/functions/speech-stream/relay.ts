// Relay between the phone and Sarvam realtime speech to text (KAN-152).
// No Deno or Supabase APIs here, so the logic is tested with vitest (tests/speech/relay.test.ts).
//
// Phone → function (text frames are JSON, audio frames are binary):
//   { type: 'start', token, english? }  first message: the Supabase session token; english: true
//                                  for English-only fields (KAN-153: mode translit)
//   <binary>                       16 kHz mono 16-bit PCM, about 100 ms per frame
//   { type: 'end' }                the person tapped stop
// Function → phone:
//   { type: 'ready' }              Sarvam is listening; start sending audio
//   { type: 'partial', text }      words heard so far in this sentence
//   { type: 'final', text }        a finished sentence (Tamil script / English, codemix)
//   { type: 'error', code, message }
//   { type: 'done' }               all finals sent; the socket closes

export const SARVAM_WS = 'wss://api.sarvam.ai/speech-to-text-realtime/ws';
export const SAMPLE_RATE = 16000;
/** Longest session, in seconds of audio (also enforced in the app). */
export const MAX_AUDIO_SECONDS = 60;
export const MAX_AUDIO_BYTES = MAX_AUDIO_SECONDS * SAMPLE_RATE * 2;
/** How long to wait for Sarvam's last sentence after the person taps stop. */
export const FINISH_TIMEOUT_MS = 6000;
/** How long the phone may take to send its token. */
export const START_TIMEOUT_MS = 10000;

export function sarvamUrl(english = false): string {
  const q = new URLSearchParams({
    model: 'saaras:v4',
    language_code: 'auto', // Tamil or English, detected by Sarvam
    // codemix: Tamil words in Tamil script, English words in English.
    // translit (English-only fields, KAN-153): everything in English letters.
    mode: english ? 'translit' : 'codemix',
    encoding: 'linear16',
    sample_rate: String(SAMPLE_RATE),
    stream_type: 'balanced',
  });
  return `${SARVAM_WS}?${q}`;
}

export function toBase64(bytes: Uint8Array): string {
  let s = '';
  const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) s += String.fromCharCode(...bytes.subarray(i, i + step));
  return btoa(s);
}

/** Minimal socket shape (browser/Deno WebSocket and test fakes). */
export interface Sock {
  send(data: string): void;
  close(code?: number, reason?: string): void;
  readonly readyState: number;
}

export type Auth = (token: string) => Promise<'ok' | 'not_signed_in' | 'not_allowed' | 'failed'>;
export type OpenSarvam = (
  handlers: {
  onOpen: () => void;
  onMessage: (data: string) => void;
  onClose: (code: number, reason: string) => void;
  },
  english: boolean,
) => Sock;

const OPEN = 1;

/** Maps a Sarvam error / close to the app's codes (same codes as src/lib/speech/cloud.ts). */
export function sarvamStreamCode(code?: string | null, closeCode?: number): string {
  if (code === 'invalid_subscription_key' || code === 'invalid_api_key_error') return 'not_set_up';
  if (code === 'insufficient_quota_error' || code === 'seat_budget_exhausted_error') return 'no_credits';
  if (code === 'rate_limit_exceeded_error' || code === 'model_rate_limit_exceeded_error') return 'busy';
  if (closeCode === 1003) return 'not_set_up';
  if (closeCode === 4000) return 'not_set_up';
  return 'failed';
}

/**
 * One phone connection. Call onClientText / onClientBinary / onClientClose from the phone
 * socket's events. Timers are injectable for tests.
 */
export function createRelay(opts: {
  client: Sock;
  auth: Auth;
  openSarvam: OpenSarvam;
  log?: (...a: unknown[]) => void;
  setTimer?: (fn: () => void, ms: number) => unknown;
  clearTimer?: (t: unknown) => void;
}) {
  const { client, auth, openSarvam } = opts;
  const log = opts.log ?? (() => {});
  const setTimer = opts.setTimer ?? ((fn, ms) => setTimeout(fn, ms));
  const clearTimer = opts.clearTimer ?? ((t) => clearTimeout(t as ReturnType<typeof setTimeout>));

  let state: 'waiting' | 'checking' | 'connecting' | 'streaming' | 'finishing' | 'closed' = 'waiting';
  let sarvam: Sock | null = null;
  let bytes = 0;
  let finishTimer: unknown = null;
  const startTimer = setTimer(() => fail('failed', 'No start message.'), START_TIMEOUT_MS);

  const toClient = (msg: Record<string, unknown>) => {
    if (client.readyState === OPEN) client.send(JSON.stringify(msg));
  };

  function close() {
    if (state === 'closed') return;
    state = 'closed';
    clearTimer(startTimer);
    if (finishTimer) clearTimer(finishTimer);
    try {
      if (sarvam && sarvam.readyState === OPEN) sarvam.close(1000, 'done');
    } catch {
      /* already closed */
    }
    try {
      if (client.readyState === OPEN) client.close(1000, 'done');
    } catch {
      /* already closed */
    }
  }

  function fail(code: string, message: string) {
    if (state === 'closed') return;
    toClient({ type: 'error', code, message });
    close();
  }

  function finish() {
    if (state === 'closed') return;
    toClient({ type: 'done' });
    close();
  }

  function endAudio() {
    if (state !== 'streaming') return;
    state = 'finishing';
    if (sarvam && sarvam.readyState === OPEN) sarvam.send(JSON.stringify({ event: 'end' }));
    finishTimer = setTimer(finish, FINISH_TIMEOUT_MS);
  }

  function onSarvamMessage(data: string) {
    let m: { event?: string; text?: string; code?: string; message?: string; is_fatal?: boolean };
    try {
      m = JSON.parse(data);
    } catch {
      return;
    }
    switch (m.event) {
      case 'session.begin':
        if (state === 'connecting') {
          state = 'streaming';
          toClient({ type: 'ready' });
        }
        break;
      case 'transcript.partial':
        if (m.text) toClient({ type: 'partial', text: m.text });
        break;
      case 'transcript.final':
        if (m.text && m.text.trim()) toClient({ type: 'final', text: m.text });
        break;
      case 'session.end':
        finish();
        break;
      case 'error':
        log('sarvam error', m.code, m.message);
        if (m.is_fatal !== false && m.code !== 'chunk_too_large') fail(sarvamStreamCode(m.code), m.message ?? 'Sarvam error.');
        break;
    }
  }

  async function start(token: string, english: boolean) {
    state = 'checking';
    clearTimer(startTimer);
    let who: Awaited<ReturnType<Auth>>;
    try {
      who = await auth(token);
    } catch {
      who = 'failed';
    }
    if (state !== 'checking') return;
    if (who !== 'ok') return fail(who, who === 'not_allowed' ? 'Voice typing is for the sales team.' : 'Sign in again.');
    state = 'connecting';
    try {
      sarvam = openSarvam({
        onOpen: () => log('sarvam open'),
        onMessage: onSarvamMessage,
        onClose: (code, reason) => {
          log('sarvam closed', code, reason);
          if (state === 'connecting') fail(sarvamStreamCode(null, code), reason || 'Sarvam closed the connection.');
          else if (state === 'streaming') fail(sarvamStreamCode(null, code), reason || 'Sarvam closed the connection.');
          else finish();
        },
      }, english);
    } catch (e) {
      fail('not_set_up', e instanceof Error ? e.message : 'Could not reach Sarvam.');
    }
  }

  return {
    onClientText(data: string) {
      let m: { type?: string; token?: unknown; english?: unknown };
      try {
        m = JSON.parse(data);
      } catch {
        return;
      }
      if (m.type === 'start' && state === 'waiting') void start(String(m.token ?? ''), m.english === true);
      else if (m.type === 'end') {
        if (state === 'streaming') endAudio();
        else if (state !== 'finishing') finish();
      }
    },
    onClientBinary(chunk: Uint8Array) {
      if (state !== 'streaming' || !sarvam || sarvam.readyState !== OPEN) return;
      bytes += chunk.byteLength;
      sarvam.send(JSON.stringify({ event: 'audio_input', audio: toBase64(chunk) }));
      if (bytes >= MAX_AUDIO_BYTES) endAudio();
    },
    onClientClose() {
      close();
    },
    get state() {
      return state;
    },
  };
}
