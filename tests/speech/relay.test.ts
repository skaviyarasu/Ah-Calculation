import { describe, expect, it } from 'vitest';
import { MAX_AUDIO_BYTES, createRelay, sarvamStreamCode, sarvamUrl, toBase64, type Sock } from '../../supabase/functions/speech-stream/relay.ts';

class FakeSock implements Sock {
  sent: string[] = [];
  closed = false;
  readyState = 1;
  send(d: string) {
    this.sent.push(d);
  }
  close() {
    this.closed = true;
    this.readyState = 3;
  }
  json() {
    return this.sent.map((s) => JSON.parse(s));
  }
}

function setup(authResult: 'ok' | 'not_signed_in' | 'not_allowed' = 'ok') {
  const client = new FakeSock();
  const sarvam = new FakeSock();
  let handlers!: Parameters<Parameters<typeof createRelay>[0]['openSarvam']>[0];
  const englishFlags: boolean[] = [];
  const timers: { fn: () => void; ms: number; cleared: boolean }[] = [];
  const tokens: string[] = [];
  const relay = createRelay({
    client,
    auth: async (t) => {
      tokens.push(t);
      return authResult;
    },
    openSarvam: (h, english) => {
      handlers = h;
      englishFlags.push(english);
      return sarvam;
    },
    setTimer: (fn, ms) => {
      const t = { fn, ms, cleared: false };
      timers.push(t);
      return t;
    },
    clearTimer: (t) => {
      (t as { cleared: boolean }).cleared = true;
    },
  });
  const sarvamSays = (m: object) => handlers.onMessage(JSON.stringify(m));
  return { client, sarvam, relay, timers, tokens, sarvamSays, englishFlags, handlers: () => handlers };
}
const tick = () => new Promise((r) => setTimeout(r, 0));

describe('sarvamUrl', () => {
  it('asks for auto language, codemix, 16 kHz PCM', () => {
    const u = new URL(sarvamUrl());
    expect(u.origin + u.pathname).toBe('wss://api.sarvam.ai/speech-to-text-realtime/ws');
    expect(Object.fromEntries(u.searchParams)).toMatchObject({ model: 'saaras:v4', language_code: 'auto', mode: 'codemix', encoding: 'linear16', sample_rate: '16000' });
    expect(u.searchParams.has('api-subscription-key')).toBe(false);
  });
});

describe('toBase64', () => {
  it('encodes bytes', () => {
    expect(toBase64(new Uint8Array([1, 2, 3]))).toBe('AQID');
    expect(toBase64(new Uint8Array(70000)).length).toBe(Math.ceil(70000 / 3) * 4);
  });
});

describe('relay', () => {
  it('checks the token, then relays audio and text both ways', async () => {
    const { client, sarvam, relay, tokens, sarvamSays } = setup();
    relay.onClientText(JSON.stringify({ type: 'start', token: 'jwt-1' }));
    await tick();
    expect(tokens).toEqual(['jwt-1']);
    relay.onClientBinary(new Uint8Array([1, 2]));
    expect(sarvam.sent).toHaveLength(0); // not before Sarvam is ready
    sarvamSays({ event: 'session.begin' });
    expect(client.json()).toEqual([{ type: 'ready' }]);
    relay.onClientBinary(new Uint8Array([1, 2, 3]));
    expect(sarvam.json()).toEqual([{ event: 'audio_input', audio: 'AQID' }]);
    sarvamSays({ event: 'transcript.partial', text: 'நாளை' });
    sarvamSays({ event: 'transcript.final', text: 'நாளை call பண்ணுங்க' });
    sarvamSays({ event: 'transcript.final', text: '  ' });
    expect(client.json().slice(1)).toEqual([
      { type: 'partial', text: 'நாளை' },
      { type: 'final', text: 'நாளை call பண்ணுங்க' },
    ]);
    relay.onClientText(JSON.stringify({ type: 'end' }));
    expect(sarvam.json().at(-1)).toEqual({ event: 'end' });
    sarvamSays({ event: 'transcript.final', text: 'last one' });
    sarvamSays({ event: 'session.end' });
    expect(client.json().slice(-2)).toEqual([{ type: 'final', text: 'last one' }, { type: 'done' }]);
    expect(client.closed && sarvam.closed).toBe(true);
  });

  it('refuses people without the sales permission and never opens Sarvam', async () => {
    const { client, relay, handlers } = setup('not_allowed');
    relay.onClientText(JSON.stringify({ type: 'start', token: 'x' }));
    await tick();
    expect(client.json()[0]).toMatchObject({ type: 'error', code: 'not_allowed' });
    expect(client.closed).toBe(true);
    expect(handlers()).toBeUndefined();
  });

  it('reports a bad key or no credit from Sarvam', async () => {
    const a = setup();
    a.relay.onClientText(JSON.stringify({ type: 'start', token: 't' }));
    await tick();
    a.handlers().onClose(1003, 'Invalid API key');
    expect(a.client.json()[0]).toMatchObject({ type: 'error', code: 'not_set_up' });

    const b = setup();
    b.relay.onClientText(JSON.stringify({ type: 'start', token: 't' }));
    await tick();
    b.sarvamSays({ event: 'session.begin' });
    b.sarvamSays({ event: 'error', code: 'insufficient_quota_error', is_fatal: true, message: 'No credits' });
    expect(b.client.json().at(-1)).toMatchObject({ type: 'error', code: 'no_credits' });
  });

  it('ignores a non-fatal chunk_too_large', async () => {
    const { client, relay, sarvamSays } = setup();
    relay.onClientText(JSON.stringify({ type: 'start', token: 't' }));
    await tick();
    sarvamSays({ event: 'session.begin' });
    sarvamSays({ event: 'error', code: 'chunk_too_large', is_fatal: false });
    expect(client.closed).toBe(false);
  });

  it('stops taking audio at the 60 second limit and finishes', async () => {
    const { sarvam, relay, sarvamSays } = setup();
    relay.onClientText(JSON.stringify({ type: 'start', token: 't' }));
    await tick();
    sarvamSays({ event: 'session.begin' });
    relay.onClientBinary(new Uint8Array(MAX_AUDIO_BYTES));
    expect(sarvam.json().at(-1)).toEqual({ event: 'end' });
    const before = sarvam.sent.length;
    relay.onClientBinary(new Uint8Array(10));
    expect(sarvam.sent.length).toBe(before);
    expect(relay.state).toBe('finishing');
  });

  it('gives up when the phone never sends its token, and finishes after the wait', async () => {
    const a = setup();
    a.timers[0].fn();
    expect(a.client.json()[0]).toMatchObject({ type: 'error' });

    const b = setup();
    b.relay.onClientText(JSON.stringify({ type: 'start', token: 't' }));
    await tick();
    b.sarvamSays({ event: 'session.begin' });
    b.relay.onClientText(JSON.stringify({ type: 'end' }));
    b.timers.at(-1)!.fn(); // Sarvam never sent session.end
    expect(b.client.json().at(-1)).toEqual({ type: 'done' });
  });

  it('closes Sarvam when the phone goes away', async () => {
    const { sarvam, relay, sarvamSays } = setup();
    relay.onClientText(JSON.stringify({ type: 'start', token: 't' }));
    await tick();
    sarvamSays({ event: 'session.begin' });
    relay.onClientClose();
    expect(sarvam.closed).toBe(true);
  });

  it('opens Sarvam in English letters for English-only fields (KAN-153)', async () => {
    const a = setup();
    a.relay.onClientText(JSON.stringify({ type: 'start', token: 't', english: true }));
    const b = setup();
    b.relay.onClientText(JSON.stringify({ type: 'start', token: 't' }));
    await tick();
    expect(a.englishFlags).toEqual([true]);
    expect(b.englishFlags).toEqual([false]);
  });

  it('maps codes', () => {
    expect(sarvamStreamCode('invalid_subscription_key')).toBe('not_set_up');
    expect(sarvamStreamCode('rate_limit_exceeded_error')).toBe('busy');
    expect(sarvamStreamCode(null, 1011)).toBe('failed');
  });
});
