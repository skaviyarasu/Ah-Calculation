import { describe, expect, it } from 'vitest';
import {
  CLOUD_LANG,
  MAX_SECONDS,
  baseType,
  canRecord,
  cloudErrorText,
  fileNameFor,
  formatSeconds,
  micErrorCode,
  pickRecordType,
  sarvamErrorCode,
  sarvamParams,
} from '../../src/lib/speech/cloud.ts';

describe('sarvamParams', () => {
  it('lets Sarvam detect the language and write Tamil in Tamil script (KAN-151)', () => {
    expect(CLOUD_LANG).toBe('auto');
    expect(sarvamParams(CLOUD_LANG)).toEqual({ language_code: 'unknown', mode: 'codemix' });
  });
  it('sends English as en-IN transcribe', () => {
    expect(sarvamParams('en-IN')).toEqual({ language_code: 'en-IN', mode: 'transcribe' });
  });
  it('sends Tamil as ta-IN codemix so English words stay English', () => {
    expect(sarvamParams('ta-IN')).toEqual({ language_code: 'ta-IN', mode: 'codemix' });
  });
});

describe('recording format', () => {
  it('prefers webm opus, then mp4 for iPhone', () => {
    expect(pickRecordType(() => true)).toBe('audio/webm;codecs=opus');
    expect(pickRecordType((t) => t === 'audio/mp4')).toBe('audio/mp4');
  });
  it('lets the browser choose when nothing matches or the check throws', () => {
    expect(pickRecordType(() => false)).toBe('');
    expect(
      pickRecordType(() => {
        throw new Error('x');
      }),
    ).toBe('');
  });
  it('drops codec details and names the file to match', () => {
    expect(baseType('audio/webm;codecs=opus')).toBe('audio/webm');
    expect(baseType('')).toBe('audio/webm');
    expect(fileNameFor('audio/webm;codecs=opus')).toBe('speech.webm');
    expect(fileNameFor('audio/mp4')).toBe('speech.m4a');
    expect(fileNameFor('audio/ogg;codecs=opus')).toBe('speech.ogg');
  });
});

describe('formatSeconds', () => {
  it('shows m:ss', () => {
    expect(formatSeconds(0)).toBe('0:00');
    expect(formatSeconds(7.9)).toBe('0:07');
    expect(formatSeconds(MAX_SECONDS)).toBe('0:30');
    expect(formatSeconds(-3)).toBe('0:00');
  });
});

describe('canRecord', () => {
  it('needs MediaRecorder and getUserMedia', () => {
    expect(canRecord({ MediaRecorder: function () {}, navigator: { mediaDevices: { getUserMedia: () => null } } })).toBe(true);
    expect(canRecord({ navigator: { mediaDevices: { getUserMedia: () => null } } })).toBe(false);
    expect(canRecord({ MediaRecorder: function () {}, navigator: {} })).toBe(false);
    expect(canRecord(undefined)).toBe(false);
  });
});

describe('errors', () => {
  it('maps Sarvam statuses to our codes', () => {
    expect(sarvamErrorCode(403)).toBe('not_set_up');
    expect(sarvamErrorCode(402)).toBe('no_credits');
    expect(sarvamErrorCode(429, 'seat_budget_exhausted_error')).toBe('no_credits');
    expect(sarvamErrorCode(429, 'rate_limit_exceeded_error')).toBe('busy');
    expect(sarvamErrorCode(503)).toBe('busy');
    expect(sarvamErrorCode(400)).toBe('bad_audio');
    expect(sarvamErrorCode(500)).toBe('failed');
  });
  it('maps microphone failures', () => {
    expect(micErrorCode('NotAllowedError')).toBe('mic_blocked');
    expect(micErrorCode('NotFoundError')).toBe('no_mic');
    expect(micErrorCode(undefined)).toBe('failed');
  });
  it('has a plain message for every code', () => {
    for (const c of ['not_signed_in', 'not_allowed', 'not_set_up', 'no_credits', 'busy', 'bad_audio', 'too_long', 'network', 'no_speech', 'mic_blocked', 'no_mic', 'failed', undefined]) {
      expect(cloudErrorText(c).length).toBeGreaterThan(10);
    }
    expect(cloudErrorText('no_credits')).toMatch(/top up/);
  });
});
