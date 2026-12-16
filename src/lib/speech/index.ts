/**
 * Voice typing (KAN-149): speech to text with the browser's own speech recognition
 * (Web Speech API). Pure helpers here; the React field is src/components/VoiceInput.tsx.
 */

export type SpeechLang = 'en-IN' | 'ta-IN';

export const SPEECH_LANGS: { id: SpeechLang; label: string; short: string }[] = [
  { id: 'en-IN', label: 'English', short: 'EN' },
  { id: 'ta-IN', label: 'தமிழ்', short: 'த' },
];

export const DEFAULT_LANG: SpeechLang = 'en-IN';
export const LANG_KEY = 'genie.speechLang';

export const langLabel = (l: SpeechLang): string => SPEECH_LANGS.find((x) => x.id === l)?.label ?? l;
export const otherLang = (l: SpeechLang): SpeechLang => (l === 'en-IN' ? 'ta-IN' : 'en-IN');

/** A stored value, or the default when missing or unknown. */
export const parseLang = (v: string | null | undefined): SpeechLang =>
  SPEECH_LANGS.some((x) => x.id === v) ? (v as SpeechLang) : DEFAULT_LANG;

type Store = Pick<Storage, 'getItem' | 'setItem'>;

const storage = (): Store | null => {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
};

/** The language this phone used last. */
export function loadLang(store: Store | null = storage()): SpeechLang {
  try {
    return parseLang(store?.getItem(LANG_KEY));
  } catch {
    return DEFAULT_LANG;
  }
}

export function saveLang(l: SpeechLang, store: Store | null = storage()): void {
  try {
    store?.setItem(LANG_KEY, l);
  } catch {
    /* private mode or full storage: the choice is simply not remembered */
  }
}

/**
 * Adds spoken words after the text already in the field, never replacing it.
 * Starts a sentence with a capital letter, keeps the field's maximum length.
 */
export function appendSpoken(current: string, spoken: string, maxLength?: number): string {
  let words = spoken.replace(/\s+/g, ' ').trim();
  if (!words) return current;
  const before = current.replace(/\s+$/, '');
  if (before === '' || /[.!?]$/.test(before)) words = words.charAt(0).toUpperCase() + words.slice(1);
  let next = before === '' ? words : `${before} ${words}`;
  if (maxLength != null && maxLength > 0 && next.length > maxLength) next = next.slice(0, maxLength).replace(/\s+$/, '');
  return next;
}

/** What to tell the person when recognition stops with an error (SpeechRecognitionErrorEvent.error). */
export function speechErrorText(code: string, lang: SpeechLang = DEFAULT_LANG): string | null {
  switch (code) {
    case 'aborted':
      return null;
    case 'not-allowed':
    case 'service-not-allowed':
      return 'The microphone is blocked. Allow the microphone for this site in the browser settings, then tap the mic again.';
    case 'network':
      return 'Voice typing needs the internet. Check the connection and try again, or type instead.';
    case 'no-speech':
      return 'Nothing was heard. Tap the mic and speak again.';
    case 'audio-capture':
      return 'No microphone was found on this device.';
    case 'language-not-supported':
      return `This phone cannot type ${langLabel(lang)} by voice. Switch the language and try again.`;
    default:
      return 'Voice typing stopped. Tap the mic and try again.';
  }
}

/** Minimal shape of the browser recognition object that the field uses. */
export interface Recognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  start(): void;
  stop(): void;
  abort(): void;
  onresult: ((e: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
}

export type RecognitionCtor = new () => Recognition;

/** The recognition constructor of this browser, or null when voice typing is not available. */
export function recognitionCtor(w: unknown = typeof window === 'undefined' ? undefined : window): RecognitionCtor | null {
  const g = w as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor } | undefined;
  return g?.SpeechRecognition ?? g?.webkitSpeechRecognition ?? null;
}

/** Splits one result event into the final words and the words still being heard. */
export function readResults(e: Parameters<NonNullable<Recognition['onresult']>>[0]): { final: string; interim: string } {
  let final = '';
  let interim = '';
  for (let i = e.resultIndex; i < e.results.length; i++) {
    const r = e.results[i];
    const t = r[0]?.transcript ?? '';
    if (r.isFinal) final += t;
    else interim += t;
  }
  return { final: final.trim(), interim: interim.trim() };
}
