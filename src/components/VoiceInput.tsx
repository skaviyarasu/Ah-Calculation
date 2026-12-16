import React, { useEffect, useRef, useState } from 'react';
import type { Recognition, SpeechLang } from '../lib/speech/index.ts';
import { appendSpoken, langLabel, loadLang, otherLang, readResults, recognitionCtor, saveLang, speechErrorText } from '../lib/speech/index.ts';

/**
 * A text field with voice typing (KAN-149). Tap the mic, speak, and the words are added
 * after the text already there. Uses the browser's own speech recognition; where the
 * browser has none, this is a plain text field.
 */

type InputProps = Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'type'>;

export interface VoiceInputProps extends InputProps {
  value: string;
  onValueChange: (value: string) => void;
  /** Spoken name of the field, for the mic button ("Speak: Outcome"). */
  voiceLabel?: string;
}

/** Only one field listens at a time across the app. */
let active: { stop: () => void } | null = null;

function MicIcon({ on }: { on: boolean }) {
  return on ? (
    <svg aria-hidden="true" viewBox="0 0 24 24" width="22" height="22" fill="currentColor">
      <rect x="6" y="6" width="12" height="12" rx="2" />
    </svg>
  ) : (
    <svg aria-hidden="true" viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <rect x="9" y="3" width="6" height="11" rx="3" />
      <path d="M5 11a7 7 0 0 0 14 0" />
      <path d="M12 18v3" />
    </svg>
  );
}

export default function VoiceInput({ value, onValueChange, voiceLabel, className = 'genie-field', maxLength, ...rest }: VoiceInputProps) {
  const [supported] = useState(() => recognitionCtor() != null);
  const [listening, setListening] = useState(false);
  const [lang, setLang] = useState<SpeechLang>(() => loadLang());
  const [heard, setHeard] = useState('');
  const [error, setError] = useState<string | null>(null);
  const rec = useRef<Recognition | null>(null);
  // The latest value, so words spoken after the user typed are added to the current text.
  const valueRef = useRef(value);
  valueRef.current = value;

  const stop = (abort = false) => {
    const r = rec.current;
    if (!r) return;
    try {
      if (abort) r.abort();
      else r.stop();
    } catch {
      /* already stopped */
    }
  };

  const start = (l: SpeechLang) => {
    const Ctor = recognitionCtor();
    if (!Ctor) return;
    active?.stop();
    const r = new Ctor();
    r.lang = l;
    r.continuous = false; // stops by itself after a pause
    r.interimResults = true;
    r.maxAlternatives = 1;
    r.onresult = (e) => {
      const { final, interim } = readResults(e);
      if (final) {
        onValueChange(appendSpoken(valueRef.current, final, maxLength));
        setHeard('');
      } else setHeard(interim);
    };
    r.onerror = (e) => setError(speechErrorText(e.error, l));
    r.onend = () => {
      if (rec.current === r) {
        rec.current = null;
        setListening(false);
        setHeard('');
      }
      if (active?.stop === handle.stop) active = null;
    };
    const handle = { stop: () => stop(true) };
    rec.current = r;
    active = handle;
    setError(null);
    setHeard('');
    try {
      r.start();
      setListening(true);
    } catch {
      rec.current = null;
      setListening(false);
      setError(speechErrorText('start', l));
    }
  };

  useEffect(() => () => stop(true), []);

  const toggle = () => (listening ? stop() : start(lang));

  const switchLang = () => {
    const next = otherLang(lang);
    setLang(next);
    saveLang(next);
    if (listening) {
      const r = rec.current;
      rec.current = null;
      try {
        r?.abort();
      } catch {
        /* already stopped */
      }
      start(next);
    }
  };

  if (!supported) return <input {...rest} type="text" className={className} maxLength={maxLength} value={value} onChange={(e) => onValueChange(e.target.value)} />;

  const name = voiceLabel ? `: ${voiceLabel}` : '';
  return (
    <span className="flex w-full min-w-0 flex-col gap-1">
      <span className="flex w-full min-w-0 items-center gap-2">
        <input {...rest} type="text" className={`${className} min-w-0 flex-1`} maxLength={maxLength} value={value} onChange={(e) => onValueChange(e.target.value)} />
        <button
          type="button"
          onClick={toggle}
          aria-pressed={listening}
          aria-label={listening ? `Stop voice typing${name}` : `Speak to type${name}`}
          title={listening ? 'Stop' : `Speak (${langLabel(lang)})`}
          className={`inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-genie-md border ${
            listening ? 'border-2 border-genie-danger-fg bg-[#fdecec] text-genie-danger-fg' : 'border-genie-border-strong bg-genie-surface text-genie-primary hover:bg-genie-muted'
          }`}
        >
          <MicIcon on={listening} />
        </button>
      </span>
      {listening && (
        <span role="status" className="flex flex-wrap items-center gap-2 text-sm text-genie-text">
          <span className="min-w-0 flex-1">
            Listening in {langLabel(lang)}…{heard && <em className="ml-1 text-genie-text-secondary">{heard}</em>}
          </span>
          <button type="button" onClick={switchLang} className="inline-flex h-12 items-center rounded-genie-md border border-genie-border-strong bg-genie-surface px-3 text-sm font-semibold text-genie-text hover:bg-genie-muted">
            Switch to {langLabel(otherLang(lang))}
          </button>
        </span>
      )}
      {error && (
        <span role="alert" className="text-sm text-genie-danger-fg">
          {error}
        </span>
      )}
    </span>
  );
}
