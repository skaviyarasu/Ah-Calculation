import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { detailAction, viewAction } from '../../src/lib/appHistory.ts';
import { installHelpNotice, isAndroid, isIos } from '../../src/lib/installPrompt.ts';

describe('page history (phone back button)', () => {
  it('pushes a new page, so back returns to the previous one', () => {
    expect(viewAction({ view: 'ah-balancer' }, 'inventory')).toBe('push');
  });

  it('replaces the open-menu entry when a page is picked from the menu', () => {
    expect(viewAction({ view: 'ah-balancer', drawer: true }, 'inventory')).toBe('replace');
  });

  it('adds nothing when the page does not change', () => {
    expect(viewAction({ view: 'inventory' }, 'inventory')).toBe('none');
  });

  it('replaces the very first entry (nothing to go back to inside the app)', () => {
    expect(viewAction(null, 'ah-balancer')).toBe('replace');
    expect(viewAction({}, 'inventory')).toBe('replace');
  });
});

describe('open job card (phone back button closes it)', () => {
  it('pushes an entry when a job card opens, so back closes it', () => {
    expect(detailAction({ view: 'job-cards' }, 'jc1')).toBe('push');
  });

  it('replaces the entry when another job card opens from an open one', () => {
    expect(detailAction({ view: 'job-cards', detail: 'jc1' }, 'jc2')).toBe('replace');
  });

  it('goes back when the open job card is closed in the app', () => {
    expect(detailAction({ view: 'job-cards', detail: 'jc1' }, null)).toBe('back');
  });

  it('does nothing when nothing changes', () => {
    expect(detailAction({ view: 'job-cards', detail: 'jc1' }, 'jc1')).toBe('none');
    expect(detailAction({ view: 'job-cards' }, null)).toBe('none');
  });
});

describe('install prompt', () => {
  it('recognises iPhone, iPad and iPadOS (which reports a Mac with touch)', () => {
    expect(isIos('Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) AppleWebKit/605.1.15')).toBe(true);
    expect(isIos('Mozilla/5.0 (iPad; CPU OS 19_0 like Mac OS X)')).toBe(true);
    expect(isIos('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15', 5)).toBe(true);
    expect(isIos('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15', 0)).toBe(false);
    expect(isIos('Mozilla/5.0 (Linux; Android 16; Pixel 10) AppleWebKit/537.36 Chrome/142.0 Mobile Safari/537.36')).toBe(false);
  });

  it('recognises Android phones, not iPhones or PCs', () => {
    expect(isAndroid('Mozilla/5.0 (Linux; Android 16; Pixel 10) AppleWebKit/537.36 Chrome/142.0 Mobile Safari/537.36')).toBe(true);
    expect(isAndroid('Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) AppleWebKit/605.1.15')).toBe(false);
    expect(isAndroid('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/142.0 Safari/537.36')).toBe(false);
  });

  it('explains the Chrome menu on Android and the Share button on iPhone', () => {
    expect(installHelpNotice('android')?.next).toMatch(/Add to home screen/);
    expect(installHelpNotice('ios')?.next).toMatch(/Add to Home Screen/);
    expect(installHelpNotice(null)).toBeNull();
  });
});

describe('web app manifest', () => {
  const manifest = JSON.parse(readFileSync('public/manifest.webmanifest', 'utf8'));

  it('has what browsers need to install the app', () => {
    expect(manifest.name).toBeTruthy();
    expect(manifest.start_url).toBe('/');
    expect(manifest.display).toBe('standalone');
    const sizes = manifest.icons.map((i: { sizes: string }) => i.sizes);
    expect(sizes).toEqual(expect.arrayContaining(['192x192', '512x512']));
    expect(manifest.icons.some((i: { purpose: string }) => i.purpose === 'maskable')).toBe(true);
  });

  it('is called Genie on the home screen (KAN-120)', () => {
    expect(manifest.name).toBe('Genie');
    expect(manifest.short_name).toBe('Genie');
    expect(readFileSync('index.html', 'utf8')).toContain('<meta name="apple-mobile-web-app-title" content="Genie" />');
  });

  it('points only at icons that exist', () => {
    for (const icon of manifest.icons) expect(() => readFileSync(`public${icon.src}`)).not.toThrow();
  });
});
