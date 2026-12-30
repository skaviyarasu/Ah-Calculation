/** Backup route to Supabase for networks that block supabase.co. */
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { BACKUP_PATH, BACKUP_PROJECT_HOST, READ_FUNCTIONS, createSupabaseRoute } from '../../src/lib/supabaseRoute.ts';

const direct = `https://${BACKUP_PROJECT_HOST}`;
const backup = `https://app.example${BACKUP_PATH}`;
const leads = `${direct}/rest/v1/mk_expo_leads?select=id`;

/** A network where each address can be up or down; records what was sent (without the health checks). */
function network(up: { direct: boolean; backup: boolean }) {
  const sent: string[] = [];
  const net = { up, sent, html: false };
  const send = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (!url.endsWith('/health')) sent.push(`${init?.method ?? 'GET'} ${url}`);
    if (!(url.startsWith(direct) ? net.up.direct : net.up.backup)) throw new TypeError('Load failed');
    return new Response('{}', { headers: { 'content-type': net.html ? 'text/html' : 'application/json' } });
  };
  return Object.assign(net, { route: createSupabaseRoute({ direct, backup, fetch: send }) });
}

describe('backup route to Supabase', () => {
  it('stays direct when Supabase answers', async () => {
    const n = network({ direct: true, backup: true });
    await n.route.fetch(leads);
    expect(n.sent).toEqual([`GET ${leads}`]);
    expect(n.route.url(`${direct}/storage/v1/a.png`)).toBe(`${direct}/storage/v1/a.png`);
  });

  it('uses the app address when Supabase is blocked, also for saves and file links', async () => {
    const n = network({ direct: false, backup: true });
    await n.route.fetch(leads, { method: 'POST' });
    expect(n.sent).toEqual([`POST ${backup}/rest/v1/mk_expo_leads?select=id`]);
    expect(n.route.url(`${direct}/storage/v1/a.png`)).toBe(`${backup}/storage/v1/a.png`);
    expect(n.route.url('https://other.example/a.png')).toBe('https://other.example/a.png');
  });

  it('switches when the network changes: reads are sent again, saves are not', async () => {
    const n = network({ direct: true, backup: true });
    await n.route.fetch(leads);
    n.up.direct = false;
    n.sent.length = 0;
    await expect(n.route.fetch(leads, { method: 'POST' })).rejects.toThrow('Load failed');
    expect(n.sent).toEqual([`POST ${leads}`]);
    expect(n.route.current()).toBe('backup');

    const m = network({ direct: true, backup: true });
    await m.route.fetch(leads);
    m.up.direct = false;
    expect((await m.route.fetch(leads)).ok).toBe(true);
    expect(m.sent.at(-1)).toBe(`GET ${backup}/rest/v1/mk_expo_leads?select=id`);
  });

  it('sends a read-only database function again (the technician of My work), but no other one', async () => {
    const rpc = (name: string) => `${direct}/rest/v1/rpc/${name}`;
    const n = network({ direct: true, backup: true });
    await n.route.fetch(leads);
    n.up.direct = false;
    expect((await n.route.fetch(rpc('vs_my_technician_id'), { method: 'POST' })).ok).toBe(true);
    expect(n.sent.at(-1)).toBe(`POST ${backup}/rest/v1/rpc/vs_my_technician_id`);

    const m = network({ direct: true, backup: true });
    await m.route.fetch(leads);
    m.up.direct = false;
    m.sent.length = 0;
    await expect(m.route.fetch(rpc('vs_start_my_stage'), { method: 'POST' })).rejects.toThrow('Load failed');
    expect(m.sent).toHaveLength(1);
  });

  it('repeats only functions the database declares read-only', () => {
    for (const name of READ_FUNCTIONS) {
      const file = `database/schema/functions/${name}.sql`;
      expect(existsSync(file), file).toBe(true);
      expect(readFileSync(file, 'utf8').split('AS $')[0], name).toMatch(/\bSTABLE\b/);
    }
  });

  it('uses the backup when the health check gets through but the data does not', async () => {
    const send = async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.startsWith(direct) && !url.endsWith('/health')) throw new TypeError('Failed to fetch');
      return new Response(url, { headers: { 'content-type': 'application/json' } });
    };
    const route = createSupabaseRoute({ direct, backup, fetch: send });
    expect(await (await route.fetch(leads)).text()).toBe(`${backup}/rest/v1/mk_expo_leads?select=id`);
    expect(route.current()).toBe('backup');
  });

  it('goes back to direct when Supabase answers again', async () => {
    const n = network({ direct: false, backup: true });
    await n.route.fetch(leads);
    await n.route.recheck();
    expect(n.route.current()).toBe('backup');
    n.up.direct = true;
    await n.route.recheck();
    expect(n.route.current()).toBe('direct');
  });

  it('keeps no route when offline or when the backup is only a web page', async () => {
    const n = network({ direct: false, backup: false });
    await expect(n.route.fetch(leads)).rejects.toThrow('Load failed');
    expect(n.route.current()).toBeNull();
    n.up.backup = true;
    n.html = true;
    await expect(n.route.fetch(leads)).rejects.toThrow('Load failed');
    expect(n.route.current()).toBeNull();
  });

  it('does not wait forever for a network that never answers', async () => {
    const send = (input: RequestInfo | URL, init?: RequestInit) =>
      String(input).startsWith(direct)
        ? new Promise<Response>((_, no) => init?.signal?.addEventListener('abort', () => no(new Error('aborted'))))
        : Promise.resolve(new Response('{}', { headers: { 'content-type': 'application/json' } }));
    const route = createSupabaseRoute({ direct, backup, fetch: send, timeoutMs: 20 });
    expect((await route.fetch(leads)).ok).toBe(true);
    expect(route.current()).toBe('backup');
  });

  it('vercel.json forwards to the same project, uncached, and the service worker leaves it alone', () => {
    const conf = JSON.parse(readFileSync('vercel.json', 'utf8'));
    for (const r of conf.rewrites) expect(`${direct}${r.source.slice(BACKUP_PATH.length)}`).toBe(r.destination);
    expect(conf.rewrites.map((r: { source: string }) => r.source.split('/')[2])).toEqual(['auth', 'rest', 'storage', 'functions']);
    expect(conf.headers[0].headers).toContainEqual({ key: 'x-vercel-enable-rewrite-caching', value: '0' });
    expect(readFileSync('public/sw.js', 'utf8')).toContain("startsWith('/supabase/')");
  });
});
