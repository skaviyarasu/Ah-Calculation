import React, { useEffect, useRef, useState } from 'react';
import type { Recognition, SpeechLang } from '../lib/speech/index.ts';
import { appendSpoken, langLabel, loadLang, otherLang, readResults, recognitionCtor, saveLang, speechErrorText } from '../lib/speech/index.ts';
import { FALLBACK_CODES, MAX_SECONDS, MIN_BYTES, canRecord, cloudErrorText, fileNameFor, formatSeconds, micErrorCode, pickRecordType } from '../lib/speech/cloud.ts';
import { speech } from '../lib/supabase.js';

/**
 * A text field with voice typing. Tap the mic, speak, tap again: the words are added after
 * the text already there.
 * - KAN-150: the phone records the audio and Sarvam AI turns it into text (edge function
 *   speech-to-text). A recording stops by itself after 30 seconds.
 * - KAN-149: where the phone cannot record, or the server is not set up, the browser's own
 *   speech recognition is used. Where neither exists, this is a plain text field.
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

/** Set when the server voice typing is not set up: the rest of this visit uses the phone's own. */
let cloudOff = false;

type Phase = 'idle' | 'recording' | 'sending' | 'listening';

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
  const [supported] = useState(() => canRecord() || recognitionCtor() != null);
  const [phase, setPhase] = useState<Phase>('idle');
  const listening = phase === 'listening';
  const [lang, setLang] = useState<SpeechLang>(() => loadLang());
  const langRef = useRef(lang);
  langRef.current = lang;
  const [heard, setHeard] = useState('');
  const [seconds, setSeconds] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const rec = useRef<Recognition | null>(null);
  const recorder = useRef<{ stop: (cancel: boolean) => void } | null>(null);
  const mounted = useRef(true);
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
        setPhase('idle');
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
      setPhase('listening');
    } catch {
      rec.current = null;
      setPhase('idle');
      setError(speechErrorText('start', l));
    }
  };

  /** Records from the microphone; on stop, sends the audio to Sarvam and adds the text. */
  const record = async () => {
    active?.stop();
    setError(null);
    setHeard('');
    setSeconds(0);
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (e) {
      setError(cloudErrorText(micErrorCode((e as { name?: string })?.name)));
      return;
    }
    if (!mounted.current) {
      stream.getTracks().forEach((t) => t.stop());
      return;
    }
    const type = pickRecordType((t) => MediaRecorder.isTypeSupported(t));
    let mr: MediaRecorder;
    try {
      mr = type ? new MediaRecorder(stream, { mimeType: type }) : new MediaRecorder(stream);
    } catch {
      stream.getTracks().forEach((t) => t.stop());
      setError(cloudErrorText('failed'));
      return;
    }
    const chunks: Blob[] = [];
    let cancelled = false;
    const startedAt = Date.now();
    const timer = window.setInterval(() => {
      const s = (Date.now() - startedAt) / 1000;
      setSeconds(s);
      if (s >= MAX_SECONDS && mr.state === 'recording') mr.stop();
    }, 250);
    const handle = {
      stop: (cancel: boolean) => {
        cancelled = cancelled || cancel;
        if (mr.state !== 'inactive') mr.stop();
      },
    };
    const activeHandle = { stop: () => handle.stop(true) };
    mr.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) chunks.push(e.data);
    };
    mr.onstop = async () => {
      window.clearInterval(timer);
      stream.getTracks().forEach((t) => t.stop());
      if (recorder.current === handle) recorder.current = null;
      if (active === activeHandle) active = null;
      if (cancelled || !mounted.current) {
        if (mounted.current) setPhase('idle');
        return;
      }
      const blob = new Blob(chunks, { type: mr.mimeType || type || 'audio/webm' });
      if (blob.size < MIN_BYTES) {
        setPhase('idle');
        setError(cloudErrorText('no_speech'));
        return;
      }
      setPhase('sending');
      try {
        const { text } = await speech.transcribe(blob, langRef.current, fileNameFor(blob.type));
        if (!mounted.current) return;
        if (text.trim()) onValueChange(appendSpoken(valueRef.current, text, maxLength));
        else setError(cloudErrorText('no_speech'));
      } catch (e) {
        const code = (e as { code?: string })?.code ?? 'failed';
        if ((FALLBACK_CODES as string[]).includes(code) && recognitionCtor()) cloudOff = true;
        if (mounted.current) setError(cloudErrorText(code));
      } finally {
        if (mounted.current) setPhase('idle');
      }
    };
    recorder.current = handle;
    active = activeHandle;
    try {
      mr.start(1000);
      setPhase('recording');
    } catch {
      window.clearInterval(timer);
      stream.getTracks().forEach((t) => t.stop());
      recorder.current = null;
      active = null;
      setError(cloudErrorText('failed'));
    }
  };

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      stop(true);
      recorder.current?.stop(true);
    };
  }, []);

  const toggle = () => {
    if (phase === 'sending') return;
    if (phase === 'recording') return recorder.current?.stop(false);
    if (phase === 'listening') return stop();
    if (canRecord() && !cloudOff) void record();
    else start(lang);
  };

  const switchLang = () => {
    const next = otherLang(lang);
    setLang(next);
    langRef.current = next; // a recording in progress is sent in the new language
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
  const on = phase === 'listening' || phase === 'recording';
  const sending = phase === 'sending';
  return (
    <span className="flex w-full min-w-0 flex-col gap-1">
      <span className="flex w-full min-w-0 items-center gap-2">
        <input {...rest} type="text" className={`${className} min-w-0 flex-1`} maxLength={maxLength} value={value} onChange={(e) => onValueChange(e.target.value)} />
        <button
          type="button"
          onClick={toggle}
          disabled={sending}
          aria-busy={sending || undefined}
          aria-pressed={on}
          aria-label={on ? `Stop voice typing${name}` : sending ? `Typing what you said${name}` : `Speak to type${name}`}
          title={on ? 'Stop' : `Speak (${langLabel(lang)})`}
          className={`inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-genie-md border ${
            on
              ? 'border-2 border-genie-danger-fg bg-[#fdecec] text-genie-danger-fg'
              : sending
                ? 'cursor-wait border-genie-border-strong bg-genie-muted text-genie-text-secondary'
                : 'border-genie-border-strong bg-genie-surface text-genie-primary hover:bg-genie-muted'
          }`}
        >
          <MicIcon on={on} />
        </button>
      </span>
      {phase === 'recording' && (
        <span role="status" className="flex flex-wrap items-center gap-2 text-sm text-genie-text">
          <span className="min-w-0 flex-1">
            Recording in {langLabel(lang)}… {formatSeconds(seconds)} / {formatSeconds(MAX_SECONDS)}. Tap ■ when you finish.
          </span>
          <button type="button" onClick={switchLang} className="inline-flex h-12 items-center rounded-genie-md border border-genie-border-strong bg-genie-surface px-3 text-sm font-semibold text-genie-text hover:bg-genie-muted">
            Switch to {langLabel(otherLang(lang))}
          </button>
        </span>
      )}
      {sending && (
        <span role="status" className="text-sm text-genie-text">
          Typing what you said…
        </span>
      )}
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
