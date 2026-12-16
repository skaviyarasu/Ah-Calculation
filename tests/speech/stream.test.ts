import { describe, expect, it } from 'vitest';
import { Chunker, LIVE_CHUNK_SAMPLES, canStream, liveUrl, parseLive, toPcm16 } from '../../src/lib/speech/stream.ts';

describe('liveUrl', () => {
  it('turns the project URL into the speech-stream WebSocket', () => {
    expect(liveUrl('https://abc.supabase.co')).toBe('wss://abc.supabase.co/functions/v1/speech-stream');
    expect(liveUrl('https://abc.supabase.co/')).toBe('wss://abc.supabase.co/functions/v1/speech-stream');
    expect(liveUrl('http://127.0.0.1:54321')).toBe('ws://127.0.0.1:54321/functions/v1/speech-stream');
  });
});

describe('toPcm16', () => {
  it('downsamples 48 kHz to 16 kHz (one sample in three)', () => {
    const input = new Float32Array(4800).fill(0.5);
    const out = toPcm16(input, 48000);
    expect(out.length).toBe(1600);
    expect(out[0]).toBe(Math.round(0.5 * 0x7fff));
  });
  it('handles 44.1 kHz and clips to the 16-bit range', () => {
    const out = toPcm16(new Float32Array(441).fill(2), 44100);
    expect(out.length).toBe(160);
    expect(out.every((v) => v === 0x7fff)).toBe(true);
    expect(toPcm16(new Float32Array(3).fill(-1), 48000)[0]).toBe(-0x8000);
  });
  it('keeps 16 kHz as it is, and gives nothing for no input', () => {
    expect(toPcm16(new Float32Array([0, 0.25, -0.25]), 16000).length).toBe(3);
    expect(toPcm16(new Float32Array(0), 48000).length).toBe(0);
  });
});

describe('Chunker', () => {
  it('cuts the sound into 100 ms pieces and keeps the rest', () => {
    const c = new Chunker();
    expect(c.push(new Int16Array(1000))).toHaveLength(0);
    const pieces = c.push(new Int16Array(2500).fill(7));
    expect(pieces).toHaveLength(2);
    expect(pieces.every((p) => p.length === LIVE_CHUNK_SAMPLES)).toBe(true);
    expect(pieces[1][0]).toBe(7);
    expect(c.flush()?.length).toBe(3500 - 2 * LIVE_CHUNK_SAMPLES);
    expect(c.flush()).toBeNull();
  });
  it('gives separate arrays for each piece', () => {
    const c = new Chunker(2);
    const [a, b] = c.push(new Int16Array([1, 2, 3, 4]));
    expect([...a, ...b]).toEqual([1, 2, 3, 4]);
    expect(a).not.toBe(b);
  });
});

describe('parseLive', () => {
  it('reads the server messages', () => {
    expect(parseLive('{"type":"ready"}')).toEqual({ type: 'ready' });
    expect(parseLive('{"type":"partial","text":"நாளை"}')).toEqual({ type: 'partial', text: 'நாளை' });
    expect(parseLive('{"type":"final","text":"நாளை call பண்ணுங்க"}')).toEqual({ type: 'final', text: 'நாளை call பண்ணுங்க' });
    expect(parseLive('{"type":"error","code":"no_credits"}')).toEqual({ type: 'error', code: 'no_credits', message: undefined });
    expect(parseLive('{"type":"done"}')).toEqual({ type: 'done' });
  });
  it('ignores anything else', () => {
    expect(parseLive('nope')).toBeNull();
    expect(parseLive('{"type":"partial"}')).toBeNull();
    expect(parseLive(new ArrayBuffer(2))).toBeNull();
  });
});

describe('canStream', () => {
  it('needs WebSocket, an audio context and the microphone', () => {
    const md = { mediaDevices: { getUserMedia: () => null } };
    expect(canStream({ WebSocket: function () {}, AudioContext: function () {}, navigator: md })).toBe(true);
    expect(canStream({ WebSocket: function () {}, webkitAudioContext: function () {}, navigator: md })).toBe(true);
    expect(canStream({ AudioContext: function () {}, navigator: md })).toBe(false);
    expect(canStream(undefined)).toBe(false);
  });
});
