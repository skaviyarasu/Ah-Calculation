/**
 * UI audit (KAN-107): checks the service screens against REQ-APP-001 NFR-APP-008 and NFR-APP-009
 * in a real browser at every NFR-APP-008 test size.
 *
 *   node tools/ui-audit/run.mjs [--screens job-cards,job-card] [--sizes 390x844] [--shots <dir>] [--json <file>]
 *
 * Builds tools/ui-audit (sample data, no database), serves it, drives Chrome over the DevTools
 * protocol and reports, per screen and size:
 *   - sideways  page scrolls sideways, or content sticks out of the screen (NFR-APP-008)
 *   - text<12   visible text below 12 px (NFR-APP-009 rule 14)
 *   - touch<48  buttons, links and inputs smaller than 48 × 48 px on phone and tablet (NFR-APP-008, rule 15)
 *   - primary>1 more than one main (navy) button visible on the screen (rule 1)
 * Exit code 1 when anything fails.
 */
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdtempSync, readFileSync, writeFileSync, mkdirSync, existsSync, rmSync } from 'node:fs';
import { join, extname, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';
import react from '@vitejs/plugin-react';

const here = dirname(fileURLToPath(import.meta.url));
const arg = (name) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : null;
};

/** NFR-APP-008 acceptance sizes; "text130" = 390 × 844 with device text size 130%. */
const SIZES = [
  { name: '320x568', w: 320, h: 568 },
  { name: '360x740', w: 360, h: 740 },
  { name: '390x844', w: 390, h: 844 },
  { name: '430x932', w: 430, h: 932 },
  { name: '390x844 text130', w: 390, h: 844, text: 1.3 },
  { name: '768x1024', w: 768, h: 1024 },
  { name: '1024x768', w: 1024, h: 768 },
  { name: '1280x800', w: 1280, h: 800 },
  { name: '1440x900', w: 1440, h: 900 },
];
const SCREENS = [
  'login', 'resume-check', 'na-cells', 'service-my-work', 'service-my-work-hidden-running', 'job-cards', 'job-card', 'job-card-no-checks', 'job-card-questions', 'service-my-inspection', 'job-card-inspection', 'job-card-quotation', 'job-card-planning', 'job-card-scheduled', 'job-card-field', 'job-card-picked-up', 'service-andon', 'service-priority', 'service-technician-day',
  'service-follow-ups', 'service-deviations', 'service-measures', 'service-problem-solving', 'service-setup', 'service-setup-checklist', 'service-setup-problems', 'service-setup-spares', 'service-setup-stages', 'service-setup-targets', 'service-setup-technicians', 'service-setup-types', 'service-setup-calendar', 'service-setup-vendors', 'service-setup-models', 'service-setup-reasons',
  'service-skills', 'service-skills-cell', 'service-time', 'service-time-open', 'sales-price-calculator', 'sales-price-rates', 'sales-price-rates-pack', 'sales-leads', 'sales-lead', 'sales-lead-admin', 'sales-lead-service', 'sales-price-lists', 'sales-price-lists-lead', 'sales-targets', 'sales-targets-admin', 'sales-plan', 'sales-plan-start', 'sales-lead-goal', 'sales-lead-goal-admin', 'sales-goal-card-new', 'sales-goal-card-mine', 'sales-goal-card-next', 'sales-goal-card-admin', 'sales-goal-form', 'sales-plan-team', 'sales-plan-admin-mine', 'sales-plan-review', 'sales-today', 'sales-today-admin', 'sales-dashboard', 'sales-dashboard-admin', 'marketing-expo-leads', 'marketing-expo-leads-list', 'marketing-expo-leads-admin', 'marketing-expo-leads-team', 'production-line', 'materials-stock', 'materials-list', 'materials-recipe', 'supermarket-stock', 'supermarket-my-blocks', 'supermarket-blocks', 'supermarket-store', 'billing-open', 'billing-admin', 'billing-billed', 'dealer-follow-ups', 'dealer-stock', 'dealer-sold', 'dealers-list', 'dealers-customers', 'dealers-logins', 'dealers-load', 'dealers-load-pick', 'pack-balancing', 'pack-balancing-result', 'admin-reset-password', 'admin-account-used', 'admin-account-unused', 'admin-account-disabled', 'production-output', 'production-times', 'production-orders', 'production-planner', 'production-planner-line', 'production-flow', 'production-setup',
];
/** Tabs opened on the job card, by the start of their label. */
// KAN-240: the earlier phases are checked as their own screens (job-card-inspection, ...).
const JOB_CARD_TABS = ['Now', 'In service', 'Quality', 'Charges', 'Info'];
/** KAN-164: the NA page, measured after each step (buttons and tick boxes, by the start of their text). */
const NA_STEPS = ['Load NA cells', '1. Suggest new groups', 'Add each ticked', '3. Check the new groups'];

const onlyScreens = arg('screens')?.split(',');
const onlySizes = arg('sizes')?.split(',');
const shots = arg('shots');
// Any other "WxH" given in --sizes is used as it is (e.g. 390x3000 for a whole-page picture).
const extraSizes = (onlySizes ?? []).filter((n) => /^\d+x\d+$/.test(n) && !SIZES.some((s) => s.name === n)).map((n) => ({ name: n, w: Number(n.split('x')[0]), h: Number(n.split('x')[1]) }));
const sizes = [...SIZES.filter((s) => !onlySizes || onlySizes.includes(s.name) || onlySizes.includes(s.name.split(' ')[0])), ...extraSizes];
const screens = SCREENS.filter((s) => !onlyScreens || onlyScreens.includes(s));

// 1. Build the audit page.
const out = mkdtempSync(join(tmpdir(), 'ui-audit-'));
await build({ configFile: false, root: here, base: './', plugins: [react()], logLevel: 'error', build: { outDir: out, emptyOutDir: true } });

// 2. Serve it.
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.woff': 'font/woff' };
const server = createServer((req, res) => {
  const path = join(out, decodeURIComponent(new URL(req.url, 'http://x').pathname));
  const file = existsSync(path) && !path.endsWith('\\') && !path.endsWith('/') ? path : join(out, 'index.html');
  res.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream' });
  res.end(readFileSync(file));
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}/index.html`;

// 3. Chrome over the DevTools protocol (exact phone widths need device emulation).
const chromePath = process.env.CHROME ?? (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : 'google-chrome');
const profile = mkdtempSync(join(tmpdir(), 'ui-audit-chrome-'));
const chrome = spawn(chromePath, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--hide-scrollbars', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
const wsUrl = await new Promise((resolve, reject) => {
  let buf = '';
  chrome.stderr.on('data', (d) => {
    buf += d;
    const m = buf.match(/DevTools listening on (ws:\/\/\S+)/);
    if (m) resolve(m[1]);
  });
  setTimeout(() => reject(new Error('Chrome did not start')), 20000);
});
const port = new URL(wsUrl).port;
const target = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })).json();
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener('open', r));
let nextId = 0;
const pending = new Map();
ws.addEventListener('message', (e) => {
  const msg = JSON.parse(e.data);
  if (msg.id && pending.has(msg.id)) {
    const { resolve, reject } = pending.get(msg.id);
    pending.delete(msg.id);
    msg.error ? reject(new Error(msg.error.message)) : resolve(msg.result);
  }
});
const send = (method, params = {}) => new Promise((resolve, reject) => {
  const id = ++nextId;
  pending.set(id, { resolve, reject });
  ws.send(JSON.stringify({ id, method, params }));
});
const evaluate = async (fn, ...args) => {
  const r = await send('Runtime.evaluate', { expression: `(${fn})(...${JSON.stringify(args)})`, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
  return r.result.value;
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
await send('Page.enable');
await send('Runtime.enable');

/** Runs in the page: what breaks the NFRs on the screen as shown now. */
function measure(touch) {
  const W = window.innerWidth;
  const visible = (el) => {
    const r = el.getBoundingClientRect();
    const s = getComputedStyle(el);
    return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none' && Number(s.opacity) > 0;
  };
  const scrollsSideways = (el) => {
    for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
      const o = getComputedStyle(p).overflowX;
      if (o === 'auto' || o === 'scroll' || o === 'hidden' || o === 'clip') return true;
    }
    return false;
  };
  const describe = (el) => {
    const text = (el.innerText || el.value || el.getAttribute('aria-label') || el.placeholder || '').trim().replace(/\s+/g, ' ').slice(0, 40);
    return `${el.tagName.toLowerCase()}${text ? ` "${text}"` : ''}`;
  };
  const main = document.querySelector('main') ?? document.body;
  const all = [...document.querySelectorAll('body *')].filter(visible);

  const sideways = [];
  if (document.documentElement.scrollWidth > W + 1) sideways.push(`page ${document.documentElement.scrollWidth}px wide`);
  for (const el of all) {
    const r = el.getBoundingClientRect();
    if (r.right > W + 1 && !scrollsSideways(el) && el.children.length === 0) sideways.push(`${describe(el)} to ${Math.round(r.right)}px`);
  }

  const small = [];
  for (const el of all) {
    const own = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
    if (!own) continue;
    const size = parseFloat(getComputedStyle(el).fontSize);
    if (size < 11.95) small.push(`${describe(el)} ${size}px`);
  }

  const lowTouch = [];
  if (touch) {
    const targets = all.filter((el) => el.matches('button, a[href], input:not([type=hidden]), select, textarea, summary, [role=button], [role=tab]') && !el.disabled);
    for (const el of targets) {
      // A checkbox or radio counts with its label as the target.
      const box = el.matches('input[type=checkbox], input[type=radio]') ? (el.closest('label') ?? el) : el;
      const r = box.getBoundingClientRect();
      if (r.height < 47.5 || r.width < 47.5) lowTouch.push(`${describe(el)} ${Math.round(r.width)}×${Math.round(r.height)}px`);
    }
  }

  const primaries = all.filter((el) => el.matches('button') && main.contains(el) && /(^|\s)(genie-btn-primary|genie-btn-tap-primary)(\s|$)/.test(el.className));
  const primary = primaries.length > 1 ? primaries.map(describe) : [];
  return { sideways, small, lowTouch, primary };
}

async function open(screen, size) {
  await send('Emulation.setDeviceMetricsOverride', { width: size.w, height: size.h, deviceScaleFactor: 1, mobile: size.w < 1024 });
  await send('Emulation.setTouchEmulationEnabled', { enabled: size.w < 1024 });
  await send('Page.navigate', { url: `${base}?screen=${screen}` });
  await sleep(900);
  if (size.text) await evaluate((f) => { document.documentElement.style.fontSize = `${f * 100}%`; }, size.text);
  await sleep(150);
}

const results = [];
let shotNo = 0;
for (const screen of screens) {
  for (const size of sizes) {
    await open(screen, size);
    const tabs = screen === 'job-card' ? JOB_CARD_TABS : screen === 'na-cells' ? [null, ...NA_STEPS] : screen.startsWith('job-card-') ? [null] : [null];
    for (const tab of tabs) {
      if (tab) {
        const found = await evaluate((label, sel) => {
          const b = [...document.querySelectorAll(sel)].find((x) => x.innerText.trim().startsWith(label));
          if (!b) return false;
          b.click();
          return true;
        }, tab, screen === 'na-cells' ? 'main button, main label' : 'main button');
        if (!found) continue;
        await sleep(400);
      }
      const m = await evaluate(measure, size.w < 1024);
      const name = tab ? `${screen} › ${tab}` : screen;
      results.push({ screen: name, size: size.name, ...m });
      if (shots) {
        mkdirSync(shots, { recursive: true });
        const { data } = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true });
        writeFileSync(join(shots, `${String(++shotNo).padStart(3, '0')} ${name.replace(/[^\w-]+/g, '_')} ${size.name.replace(' ', '_')}.png`), Buffer.from(data, 'base64'));
      }
    }
  }
}

ws.close();
// Wait for Chrome to exit, then remove its profile (100+ MB per run otherwise left in the temp folder).
await new Promise((r) => { chrome.once('exit', r); chrome.kill(); setTimeout(r, 5000); });
server.close();
rmSync(out, { recursive: true, force: true });
for (let i = 0; i < 10 && existsSync(profile); i++) {
  try { rmSync(profile, { recursive: true, force: true }); } catch { await sleep(500); }
}

// 4. Report.
const checks = ['sideways', 'small', 'lowTouch', 'primary'];
const label = { sideways: 'sideways', small: 'text<12', lowTouch: 'touch<48', primary: 'primary>1' };
const byScreen = new Map();
for (const r of results) {
  if (!byScreen.has(r.screen)) byScreen.set(r.screen, []);
  byScreen.get(r.screen).push(r);
}
let failures = 0;
for (const [screen, rows] of byScreen) {
  const bad = rows.filter((r) => checks.some((c) => r[c].length));
  console.log(`\n${bad.length ? '✗' : '✓'} ${screen}`);
  for (const r of bad) {
    failures++;
    const parts = checks.filter((c) => r[c].length).map((c) => `${label[c]} ${r[c].length}`);
    console.log(`  ${r.size.padEnd(16)} ${parts.join('  ')}`);
    for (const c of checks) for (const s of [...new Set(r[c])].slice(0, 4)) console.log(`      ${label[c]}: ${s}`);
  }
}
if (arg('json')) writeFileSync(arg('json'), JSON.stringify(results, null, 2));
console.log(`\n${results.length} screen views checked, ${failures} with problems.`);
process.exit(failures ? 1 : 0);
