/**
 * Voice typing through Sarvam speech to text (KAN-150). The phone records the audio, the
 * edge function supabase/functions/speech-to-text sends it to Sarvam (the key stays on the
 * server), and the text comes back. Pure helpers here; the field is src/components/VoiceInput.tsx.
 */
import type { SpeechLang } from './index.ts';

/** Sarvam's direct API takes up to 30 seconds of audio; a recording stops by itself then. */
export const MAX_SECONDS = 30;

/** Recordings smaller than this hold no speech worth sending (a tap on and off). */
export const MIN_BYTES = 1500;

/** Largest upload the edge function accepts (30 s of compressed audio is well under this). */
export const MAX_BYTES = 5 * 1024 * 1024;

export const SARVAM_MODEL = 'saaras:v4';

/**
 * KAN-151: recordings are sent with lang 'auto'. Sarvam picks Tamil or English by itself
 * (language_code 'unknown') and writes in codemix: Tamil words in Tamil script, English words
 * such as "call" or "packs" in English. No language switch is needed.
 */
export const CLOUD_LANG = 'auto';

/** KAN-153: English-only fields (names, company, location): any speech comes back in English letters. */
export const ENGLISH_LANG = 'auto-en';

export type CloudLang = typeof CLOUD_LANG | typeof ENGLISH_LANG | SpeechLang;

/** Sarvam settings for what the app sends; an explicit language still works. */
export function sarvamParams(lang: CloudLang): { language_code: 'unknown' | SpeechLang; mode: 'transcribe' | 'codemix' | 'translit' } {
  if (lang === ENGLISH_LANG) return { language_code: 'unknown', mode: 'translit' };
  if (lang === 'en-IN') return { language_code: 'en-IN', mode: 'transcribe' };
  if (lang === 'ta-IN') return { language_code: 'ta-IN', mode: 'codemix' };
  return { language_code: 'unknown', mode: 'codemix' };
}

/** Recording formats in order of preference: Chrome and Android record webm, iPhone records mp4. */
export const RECORD_TYPES = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus', 'audio/ogg'];

/** The first format this browser can record, or '' to let the browser choose. */
export function pickRecordType(isSupported: (t: string) => boolean): string {
  for (const t of RECORD_TYPES) {
    try {
      if (isSupported(t)) return t;
    } catch {
      /* some browsers throw for unknown types */
    }
  }
  return '';
}

/** The plain audio type without codec details ("audio/webm;codecs=opus" → "audio/webm"). */
export function baseType(type: string): string {
  const t = type.split(';')[0].trim().toLowerCase();
  return t.startsWith('audio/') ? t : 'audio/webm';
}

/** A file name with the right ending, so Sarvam can tell the format. */
export function fileNameFor(type: string): string {
  const t = baseType(type);
  if (t === 'audio/mp4' || t === 'audio/x-m4a' || t === 'audio/aac') return 'speech.m4a';
  if (t === 'audio/ogg') return 'speech.ogg';
  if (t === 'audio/wav' || t === 'audio/x-wav') return 'speech.wav';
  if (t === 'audio/mpeg') return 'speech.mp3';
  return 'speech.webm';
}

/** 0:07 style. */
export function formatSeconds(s: number): string {
  const n = Math.max(0, Math.floor(s));
  return `${Math.floor(n / 60)}:${String(n % 60).padStart(2, '0')}`;
}

/** True when this browser can record audio from the microphone. */
export function canRecord(w: unknown = typeof window === 'undefined' ? undefined : window): boolean {
  const g = w as { MediaRecorder?: unknown; navigator?: { mediaDevices?: { getUserMedia?: unknown } } } | undefined;
  return typeof g?.MediaRecorder === 'function' && typeof g?.navigator?.mediaDevices?.getUserMedia === 'function';
}

/** Error codes the edge function returns in { code }. */
export type CloudErrorCode = 'not_signed_in' | 'not_allowed' | 'not_set_up' | 'no_credits' | 'busy' | 'bad_audio' | 'too_long' | 'failed';

/** Codes after which the phone's own speech recognition is used instead, for the rest of the visit. */
export const FALLBACK_CODES: CloudErrorCode[] = ['not_set_up'];

/** What to tell the person when the recording could not be turned into text. */
export function cloudErrorText(code: string | null | undefined): string {
  switch (code) {
    case 'not_signed_in':
      return 'Your session has ended. Sign in again, then use the mic.';
    case 'not_allowed':
      return 'Voice typing is for the sales, service and marketing teams. Ask the administrator for access.';
    case 'not_set_up':
      return 'Voice typing is not set up on the server yet. Using the phone’s own voice typing for now.';
    case 'no_credits':
      return 'Voice typing has run out of credit. Tell the administrator to top up Sarvam, or type for now.';
    case 'busy':
      return 'Voice typing is busy. Wait a moment and try again.';
    case 'bad_audio':
      return 'The recording could not be read. Tap the mic and speak again.';
    case 'too_long':
      return `Keep each recording under ${MAX_SECONDS} seconds.`;
    case 'network':
      return 'Voice typing needs the internet. Check the connection and try again, or type instead.';
    case 'dropped':
      return 'The connection dropped. What was heard is in the field; tap the mic to go on.';
    case 'no_speech':
      return 'Nothing was heard. Tap the mic and speak again.';
    case 'mic_blocked':
      return 'The microphone is blocked. Allow the microphone for this site in the browser settings, then tap the mic again.';
    case 'no_mic':
      return 'No microphone was found on this device.';
    default:
      return 'Voice typing did not work. Tap the mic and try again, or type instead.';
  }
}

/** The code for a getUserMedia failure (DOMException name). */
export function micErrorCode(name: string | undefined): 'mic_blocked' | 'no_mic' | 'failed' {
  if (name === 'NotAllowedError' || name === 'SecurityError') return 'mic_blocked';
  if (name === 'NotFoundError' || name === 'OverconstrainedError' || name === 'NotReadableError') return 'no_mic';
  return 'failed';
}

/** Maps a Sarvam HTTP status (and error code) to the edge function's own code. */
export function sarvamErrorCode(status: number, code?: string | null): CloudErrorCode {
  if (status === 403 || status === 401) return 'not_set_up';
  if (status === 402 || code === 'insufficient_quota_error' || code === 'seat_budget_exhausted_error') return 'no_credits';
  if (status === 429 || status === 503) return 'busy';
  if (status === 400 || status === 422) return 'bad_audio';
  return 'failed';
}
