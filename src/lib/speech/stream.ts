/**
 * Live voice typing (KAN-152): the phone streams raw microphone sound to the edge function
 * supabase/functions/speech-stream, which relays it to Sarvam realtime speech to text and sends
 * the words back while the person speaks. Pure helpers here; microphone capture is mic.ts.
 */

export const LIVE_SAMPLE_RATE = 16000;
/** About 100 ms of sound per piece sent. */
export const LIVE_CHUNK_SAMPLES = 1600;
/** Longest live session (the server stops at the same point). */
export const LIVE_MAX_SECONDS = 60;
/** How long to wait for the server to say it is listening before using record-and-send. */
export const LIVE_READY_TIMEOUT_MS = 6000;
/** How long to wait for the last sentence after tapping stop. */
export const LIVE_FINISH_TIMEOUT_MS = 8000;

/** wss://<project>.supabase.co/functions/v1/speech-stream */
export function liveUrl(supabaseUrl: string): string {
  const u = new URL(supabaseUrl);
  u.protocol = u.protocol === 'http:' ? 'ws:' : 'wss:';
  u.pathname = `${u.pathname.replace(/\/$/, '')}/functions/v1/speech-stream`;
  u.search = '';
  return u.toString();
}

/**
 * Converts microphone samples (-1..1 at the device rate, often 44.1 or 48 kHz) to 16 kHz
 * 16-bit PCM. Averages the samples that fall into each output sample (simple low-pass).
 */
export function toPcm16(input: Float32Array, inRate: number, outRate = LIVE_SAMPLE_RATE): Int16Array {
  if (input.length === 0) return new Int16Array(0);
  const ratio = inRate / outRate;
  const outLength = Math.max(1, Math.floor(input.length / ratio));
  const out = new Int16Array(outLength);
  for (let i = 0; i < outLength; i++) {
    const start = Math.floor(i * ratio);
    const end = Math.min(input.length, Math.max(start + 1, Math.floor((i + 1) * ratio)));
    let sum = 0;
    for (let j = start; j < end; j++) sum += input[j];
    const v = Math.max(-1, Math.min(1, sum / (end - start)));
    out[i] = v < 0 ? Math.round(v * 0x8000) : Math.round(v * 0x7fff);
  }
  return out;
}

/** Collects PCM into fixed pieces of LIVE_CHUNK_SAMPLES. */
export class Chunker {
  private buf: Int16Array;
  private used = 0;
  constructor(private readonly size = LIVE_CHUNK_SAMPLES) {
    this.buf = new Int16Array(size);
  }
  /** Adds samples; returns the full pieces now ready (each a fresh array). */
  push(samples: Int16Array): Int16Array[] {
    const out: Int16Array[] = [];
    let i = 0;
    while (i < samples.length) {
      const n = Math.min(this.size - this.used, samples.length - i);
      this.buf.set(samples.subarray(i, i + n), this.used);
      this.used += n;
      i += n;
      if (this.used === this.size) {
        out.push(this.buf);
        this.buf = new Int16Array(this.size);
        this.used = 0;
      }
    }
    return out;
  }
  /** What is left (shorter than a piece), or null. */
  flush(): Int16Array | null {
    if (this.used === 0) return null;
    const rest = this.buf.slice(0, this.used);
    this.used = 0;
    return rest;
  }
}

export type LiveMessage =
  | { type: 'ready' }
  | { type: 'partial'; text: string }
  | { type: 'final'; text: string }
  | { type: 'error'; code: string; message?: string }
  | { type: 'done' };

/** Reads one message from the server; unknown messages give null. */
export function parseLive(data: unknown): LiveMessage | null {
  if (typeof data !== 'string') return null;
  let m: { type?: unknown; text?: unknown; code?: unknown; message?: unknown };
  try {
    m = JSON.parse(data);
  } catch {
    return null;
  }
  switch (m.type) {
    case 'ready':
    case 'done':
      return { type: m.type };
    case 'partial':
    case 'final':
      return typeof m.text === 'string' ? { type: m.type, text: m.text } : null;
    case 'error':
      return { type: 'error', code: typeof m.code === 'string' ? m.code : 'failed', message: typeof m.message === 'string' ? m.message : undefined };
    default:
      return null;
  }
}

/** True when this browser can capture raw microphone sound for live voice typing. */
export function canStream(w: unknown = typeof window === 'undefined' ? undefined : window): boolean {
  const g = w as { WebSocket?: unknown; AudioContext?: unknown; webkitAudioContext?: unknown; navigator?: { mediaDevices?: { getUserMedia?: unknown } } } | undefined;
  return (
    typeof g?.WebSocket === 'function' &&
    (typeof g?.AudioContext === 'function' || typeof g?.webkitAudioContext === 'function') &&
    typeof g?.navigator?.mediaDevices?.getUserMedia === 'function'
  );
}
