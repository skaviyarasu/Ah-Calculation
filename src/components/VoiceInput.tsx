import React, { useEffect, useRef, useState } from 'react';
import type { Recognition, SpeechLang } from '../lib/speech/index.ts';
import { appendSpoken, langLabel, loadLang, otherLang, readResults, recognitionCtor, saveLang, speechErrorText } from '../lib/speech/index.ts';
import { CLOUD_LANG, ENGLISH_LANG, FALLBACK_CODES, MAX_SECONDS, MIN_BYTES, canRecord, cloudErrorText, fileNameFor, formatSeconds, micErrorCode, pickRecordType } from '../lib/speech/cloud.ts';
import { LIVE_FINISH_TIMEOUT_MS, LIVE_MAX_SECONDS, LIVE_READY_TIMEOUT_MS, canStream, parseLive } from '../lib/speech/stream.ts';
import type { PcmCapture } from '../lib/speech/mic.ts';
import { newAudioContext, startPcm } from '../lib/speech/mic.ts';
import { englishProblem } from '../lib/speech/script.ts';
import { speech } from '../lib/supabase.js';

/**
 * A text field with voice typing. Tap the mic, speak, tap again: the words are added after
 * the text already there.
 * - KAN-150: the phone records the audio and Sarvam AI turns it into text (edge function
 *   speech-to-text). A recording stops by itself after 30 seconds.
 * - KAN-151: Sarvam picks Tamil or English by itself; Tamil comes back in Tamil script with
 *   English words kept in English. The language switch is only for the phone's own engine.
 * - KAN-152: live first: the words show while the person speaks (edge function speech-stream,
 *   Sarvam realtime). If live cannot start, record-and-send is used for the rest of the visit.
 * - KAN-149: where the phone cannot record, or the server is not set up, the browser's own
 *   speech recognition is used. Where neither exists, this is a plain text field.
 */

type InputProps = Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'type'>;

export interface VoiceInputProps extends InputProps {
  value: string;
  onValueChange: (value: string) => void;
  /** Spoken name of the field, for the mic button ("Speak: Outcome"). */
  voiceLabel?: string;
  /**
   * KAN-153: English letters only (names, company, location…). Speech in Tamil comes back in
   * English letters, and typed Tamil letters show a warning. Notes leave this off.
   */
  english?: boolean;
  /** KAN-218: a multi-line box (textarea) for longer notes, such as the job card notes. */
  multiline?: boolean;
  /** Lines shown when multiline (default 3). */
  rows?: number;
}

/** Only one field listens at a time across the app. */
let active: { stop: () => void } | null = null;

/** Set when the server voice typing is not set up: the rest of this visit uses the phone's own. */
let cloudOff = false;

/** Set when live voice typing could not start: the rest of this visit uses record-and-send. */
let liveOff = false;

type Phase = 'idle' | 'connecting' | 'live' | 'finishing' | 'recording' | 'sending' | 'listening';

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

export default function VoiceInput({ value, onValueChange, voiceLabel, english = false, multiline = false, rows = 3, className = 'genie-field', maxLength, ...rest }: VoiceInputProps) {
  const [supported] = useState(() => canRecord() || recognitionCtor() != null);
  const [phase, setPhase] = useState<Phase>('idle');
  const listening = phase === 'listening';
  const [storedLang, setLang] = useState<SpeechLang>(() => loadLang());
  // The phone's own engine types in the chosen language; English-only fields always use English.
  const lang: SpeechLang = english ? 'en-IN' : storedLang;
  const scriptWarning = english && englishProblem(value, 'this field') ? 'Use English letters here (A to Z).' : null;
  const [heard, setHeard] = useState('');
  const [seconds, setSeconds] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const rec = useRef<Recognition | null>(null);
  const recorder = useRef<{ stop: (cancel: boolean) => void } | null>(null);
  const liveSession = useRef<{ end: () => void; cancel: () => void } | null>(null);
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
        const { text } = await speech.transcribe(blob, english ? ENGLISH_LANG : CLOUD_LANG, fileNameFor(blob.type));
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


  /**
   * Live voice typing (KAN-152): streams the microphone to the server and shows the words as
   * they are heard. Falls back to record-and-send when live cannot start.
   */
  const goLive = async (audio: AudioContext) => {
    const closeAudio = () => void audio.close().catch(() => {});
    active?.stop();
    setError(null);
    setHeard('');
    setSeconds(0);
    // Show "Starting…" at once; a tap meanwhile cancels.
    let cancelledEarly = false;
    const early = { end: () => (cancelledEarly = true), cancel: () => (cancelledEarly = true) };
    liveSession.current = early;
    setPhase('connecting');
    const giveUp = () => {
      closeAudio();
      if (liveSession.current === early) liveSession.current = null;
      if (mounted.current) setPhase('idle');
    };
    const conn = await speech.liveConnection().catch(() => null);
    if (cancelledEarly || !mounted.current) return giveUp();
    if (!conn) {
      giveUp();
      liveOff = true;
      return void record();
    }
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true } });
    } catch (e) {
      giveUp();
      setError(cloudErrorText(micErrorCode((e as { name?: string })?.name)));
      return;
    }
    if (cancelledEarly || !mounted.current) {
      giveUp();
      return stream.getTracks().forEach((t) => t.stop());
    }

    let ws: WebSocket;
    try {
      ws = new WebSocket(conn.url);
    } catch {
      giveUp();
      stream.getTracks().forEach((t) => t.stop());
      liveOff = true;
      return void record();
    }
    ws.binaryType = 'arraybuffer';
    let ready = false;
    let ended = false;
    let over = false;
    let capture: PcmCapture | null = null;
    let tick: number | undefined;
    let finishTimer: number | undefined;
    const startedAt = { t: 0 };

    const cleanup = () => {
      if (tick) window.clearInterval(tick);
      if (finishTimer) window.clearTimeout(finishTimer);
      window.clearTimeout(readyTimer);
      capture?.stop();
      capture = null;
      closeAudio();
      stream.getTracks().forEach((t) => t.stop());
      if (liveSession.current === session) liveSession.current = null;
      if (active === activeHandle) active = null;
    };
    const finishUp = (errorCode?: string) => {
      if (over) return;
      over = true;
      cleanup();
      try {
        if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) ws.close(1000);
      } catch {
        /* already closed */
      }
      if (!mounted.current) return;
      setHeard('');
      setPhase('idle');
      if (errorCode) setError(cloudErrorText(errorCode));
    };
    /** Live did not start: switch to record-and-send for this visit and start it now. */
    const fallBack = (code?: string) => {
      if (over) return;
      over = true;
      cleanup();
      try {
        ws.close(1000);
      } catch {
        /* already closed */
      }
      liveOff = true;
      if (!mounted.current) return;
      setPhase('idle');
      if (code === 'not_signed_in' || code === 'not_allowed' || code === 'no_credits') return setError(cloudErrorText(code));
      void record();
    };
    const end = () => {
      if (over || ended) return;
      ended = true;
      capture?.stop();
      capture = null;
      if (tick) window.clearInterval(tick);
      if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ type: 'end' }));
      setPhase('finishing');
      finishTimer = window.setTimeout(() => finishUp(), LIVE_FINISH_TIMEOUT_MS);
    };
    const session = { end, cancel: () => finishUp() };
    const activeHandle = { stop: () => finishUp() };
    liveSession.current = session;
    active = activeHandle;
    setPhase('connecting');
    const readyTimer = window.setTimeout(() => {
      if (!ready) fallBack();
    }, LIVE_READY_TIMEOUT_MS);

    ws.onopen = () => ws.send(JSON.stringify({ type: 'start', token: conn.token, english }));
    ws.onmessage = async (e) => {
      const m = parseLive(e.data);
      if (!m || over) return;
      if (m.type === 'ready' && !ready) {
        ready = true;
        window.clearTimeout(readyTimer);
        try {
          capture = await startPcm(audio, stream, (pcm) => {
            if (ws.readyState === WebSocket.OPEN && !ended) ws.send(pcm.buffer.slice(pcm.byteOffset, pcm.byteOffset + pcm.byteLength));
          });
        } catch {
          return fallBack();
        }
        if (over) return capture.stop();
        startedAt.t = Date.now();
        tick = window.setInterval(() => {
          const s = (Date.now() - startedAt.t) / 1000;
          setSeconds(s);
          if (s >= LIVE_MAX_SECONDS) end();
        }, 250);
        setPhase('live');
      } else if (m.type === 'partial') {
        setHeard(m.text);
      } else if (m.type === 'final') {
        const next = appendSpoken(valueRef.current, m.text, maxLength);
        valueRef.current = next; // a second sentence before the next render goes after this one
        onValueChange(next);
        setHeard('');
      } else if (m.type === 'error') {
        if (!ready) fallBack(m.code);
        else finishUp(m.code);
      } else if (m.type === 'done') {
        finishUp();
      }
    };
    ws.onerror = () => {
      if (!ready) fallBack();
    };
    ws.onclose = () => {
      if (over) return;
      if (!ready) fallBack();
      else finishUp(ended ? undefined : navigator.onLine === false ? 'network' : 'dropped');
    };
  };

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      stop(true);
      recorder.current?.stop(true);
      liveSession.current?.cancel();
    };
  }, []);

  const toggle = () => {
    if (phase === 'sending' || phase === 'finishing') return;
    if (phase === 'connecting') return liveSession.current?.cancel();
    if (phase === 'live') return liveSession.current?.end();
    if (phase === 'recording') return recorder.current?.stop(false);
    if (phase === 'listening') return stop();
    const audio = canStream() && !liveOff && !cloudOff ? newAudioContext() : null; // made in the tap
    if (audio) void goLive(audio);
    else if (canRecord() && !cloudOff) void record();
    else start(lang);
  };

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

  const warning = scriptWarning && (
    <span role="alert" className="text-sm text-genie-danger-fg">
      {scriptWarning}
    </span>
  );
  // The text box itself: one line, or a textarea for longer notes (KAN-218).
  const box = (cls: string) =>
    multiline ? (
      <textarea
        {...(rest as unknown as React.TextareaHTMLAttributes<HTMLTextAreaElement>)}
        rows={rows}
        aria-invalid={scriptWarning ? true : undefined}
        className={cls}
        maxLength={maxLength}
        value={value}
        onChange={(e) => onValueChange(e.target.value)}
      />
    ) : (
      <input {...rest} type="text" aria-invalid={scriptWarning ? true : undefined} className={cls} maxLength={maxLength} value={value} onChange={(e) => onValueChange(e.target.value)} />
    );
  // No mic while the field is locked (a closed card, or no right to edit).
  if (!supported || rest.disabled)
    return english ? (
      <span className="flex w-full min-w-0 flex-col gap-1">
        {box(className)}
        {warning}
      </span>
    ) : (
      box(className)
    );
  const speakHint = english ? 'It is written in English letters. Tap ■ when you finish.' : 'Speak in Tamil or English, then tap ■.';

  const name = voiceLabel ? `: ${voiceLabel}` : '';
  const on = phase === 'listening' || phase === 'recording' || phase === 'live' || phase === 'connecting';
  const sending = phase === 'sending' || phase === 'finishing';
  return (
    <span className="flex w-full min-w-0 flex-col gap-1">
      <span className={`flex w-full min-w-0 gap-2 ${multiline ? 'items-start' : 'items-center'}`}>
        {box(`${className} min-w-0 flex-1`)}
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
        <span role="status" className="text-sm text-genie-text">
          Recording… {formatSeconds(seconds)} / {formatSeconds(MAX_SECONDS)}. {speakHint}
        </span>
      )}
      {phase === 'connecting' && (
        <span role="status" className="text-sm text-genie-text">
          Starting the microphone…
        </span>
      )}
      {phase === 'live' && (
        <span role="status" className="text-sm text-genie-text">
          Listening… {formatSeconds(seconds)} / {formatSeconds(LIVE_MAX_SECONDS)}. {speakHint}
          {heard && <em className="mt-1 block text-base not-italic text-genie-text-secondary">{heard}</em>}
        </span>
      )}
      {phase === 'finishing' && (
        <span role="status" className="text-sm text-genie-text">
          Finishing…{heard && <em className="ml-1 not-italic text-genie-text-secondary">{heard}</em>}
        </span>
      )}
      {phase === 'sending' && (
        <span role="status" className="text-sm text-genie-text">
          Typing what you said…
        </span>
      )}
      {listening && (
        <span role="status" className="flex flex-wrap items-center gap-2 text-sm text-genie-text">
          <span className="min-w-0 flex-1">
            Listening in {langLabel(lang)}…{heard && <em className="ml-1 text-genie-text-secondary">{heard}</em>}
          </span>
          {!english && (
            <button type="button" onClick={switchLang} className="inline-flex h-12 items-center rounded-genie-md border border-genie-border-strong bg-genie-surface px-3 text-sm font-semibold text-genie-text hover:bg-genie-muted">
              Switch to {langLabel(otherLang(lang))}
            </button>
          )}
        </span>
      )}
      {error && (
        <span role="alert" className="text-sm text-genie-danger-fg">
          {error}
        </span>
      )}
      {warning}
    </span>
  );
}
