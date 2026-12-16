import { describe, expect, it } from 'vitest';
import { appendSpoken, loadLang, parseLang, readResults, recognitionCtor, saveLang, speechErrorText, otherLang, LANG_KEY } from '../../src/lib/speech/index.ts';

describe('appendSpoken', () => {
  it('fills an empty field and capitalises the first word', () => {
    expect(appendSpoken('', '  dealer wants   twenty packs ')).toBe('Dealer wants twenty packs');
  });
  it('adds after existing text with one space, never replacing it', () => {
    expect(appendSpoken('Met the owner', 'he wants a demo')).toBe('Met the owner he wants a demo');
    expect(appendSpoken('Met the owner  ', 'he wants a demo')).toBe('Met the owner he wants a demo');
  });
  it('starts a new sentence with a capital after a full stop', () => {
    expect(appendSpoken('Met the owner.', 'call back friday')).toBe('Met the owner. Call back friday');
  });
  it('keeps the field maximum length', () => {
    expect(appendSpoken('abc', 'defgh ijk', 9)).toBe('abc defgh');
    expect(appendSpoken('', 'x'.repeat(20), 5)).toBe('Xxxxx');
  });
  it('ignores empty speech', () => {
    expect(appendSpoken('keep', '   ')).toBe('keep');
  });
  it('leaves Tamil script as spoken', () => {
    expect(appendSpoken('', 'நாளை அழைக்கவும்')).toBe('நாளை அழைக்கவும்');
  });
});

describe('language choice', () => {
  const mem = () => {
    const m = new Map<string, string>();
    return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), m };
  };
  it('defaults to Indian English and remembers the choice', () => {
    const s = mem();
    expect(loadLang(s)).toBe('en-IN');
    saveLang('ta-IN', s);
    expect(s.m.get(LANG_KEY)).toBe('ta-IN');
    expect(loadLang(s)).toBe('ta-IN');
  });
  it('treats unknown stored values as the default', () => {
    expect(parseLang('fr-FR')).toBe('en-IN');
    expect(parseLang(null)).toBe('en-IN');
    expect(otherLang('en-IN')).toBe('ta-IN');
    expect(otherLang('ta-IN')).toBe('en-IN');
  });
  it('survives storage that throws', () => {
    const bad = { getItem: () => { throw new Error('x'); }, setItem: () => { throw new Error('x'); } };
    expect(loadLang(bad)).toBe('en-IN');
    expect(() => saveLang('ta-IN', bad)).not.toThrow();
  });
});

describe('browser support and results', () => {
  it('finds the standard or webkit constructor, or none', () => {
    class A {}
    expect(recognitionCtor({ SpeechRecognition: A })).toBe(A);
    expect(recognitionCtor({ webkitSpeechRecognition: A })).toBe(A);
    expect(recognitionCtor({})).toBeNull();
    expect(recognitionCtor(undefined)).toBeNull();
  });
  it('splits final words from words still being heard', () => {
    const r = (t: string, isFinal: boolean) => Object.assign([{ transcript: t }], { isFinal });
    expect(readResults({ resultIndex: 1, results: [r('old', true), r('wants a ', true), r('demo', false)] })).toEqual({ final: 'wants a', interim: 'demo' });
  });
  it('explains errors in plain words, and says nothing when stopped on purpose', () => {
    expect(speechErrorText('aborted')).toBeNull();
    expect(speechErrorText('not-allowed')).toMatch(/microphone is blocked/);
    expect(speechErrorText('network')).toMatch(/internet/);
    expect(speechErrorText('language-not-supported', 'ta-IN')).toMatch(/தமிழ்/);
    expect(speechErrorText('weird')).toMatch(/try again/);
  });
});
