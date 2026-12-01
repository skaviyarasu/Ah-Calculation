import { afterEach, describe, expect, it } from 'vitest';
import { addBackHandler, handleBack } from '../../src/lib/backButton.ts';
import { isNativeApp, safeFileName } from '../../src/lib/saveFile.ts';

describe('back button', () => {
  const removers: Array<() => void> = [];
  afterEach(() => removers.splice(0).forEach((r) => r()));

  it('lets the newest handler take the back press', () => {
    const calls: string[] = [];
    removers.push(addBackHandler(() => (calls.push('view'), true)));
    removers.push(addBackHandler(() => (calls.push('drawer'), true)));
    expect(handleBack()).toBe(true);
    expect(calls).toEqual(['drawer']);
  });

  it('falls through handlers that decline, and reports when none handled it', () => {
    const calls: string[] = [];
    removers.push(addBackHandler(() => (calls.push('view'), true)));
    removers.push(addBackHandler(() => (calls.push('idle'), false)));
    expect(handleBack()).toBe(true);
    expect(calls).toEqual(['idle', 'view']);
    removers.splice(0).forEach((r) => r());
    expect(handleBack()).toBe(false);
  });

  it('stops calling a removed handler', () => {
    let n = 0;
    const remove = addBackHandler(() => (n++, true));
    remove();
    expect(handleBack()).toBe(false);
    expect(n).toBe(0);
  });
});

describe('save file', () => {
  it('is not the native app under tests (browser path)', () => {
    expect(isNativeApp()).toBe(false);
  });

  it('makes names the phone file system accepts', () => {
    expect(safeFileName('AH_Balancer_JC/12:3?.csv')).toBe('AH_Balancer_JC_12_3_.csv');
    expect(safeFileName('  ')).toBe('export');
    expect(safeFileName('Report LFP 2026-12-01.xlsx')).toBe('Report LFP 2026-12-01.xlsx');
  });
});
