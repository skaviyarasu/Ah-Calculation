/**
 * Backup route to Supabase. Some mobile networks block *.supabase.co, while the app's own address works.
 * vercel.json forwards /supabase/* on the app's address to the Supabase project; this module picks the route:
 *  - direct first (Group cells checks the office IP address, which only the direct connection shows);
 *  - the backup only when Supabase does not answer directly and the backup does.
 * The route is checked with the first request, after a request fails, and when the app comes back while on the backup.
 */
export const BACKUP_PATH = '/supabase';
/** The project vercel.json forwards to. Another project (e.g. a test database) never uses the backup. */
export const BACKUP_PROJECT_HOST = 'ccztkyejfkjamlutcjns.supabase.co';

/**
 * Database functions that only read (STABLE in database/schema, checked by tests/access/supabaseRoute.test.ts).
 * They are sent as POST like a save, but are safe to send again.
 */
export const READ_FUNCTIONS = [
  'admin_disabled_users', 'admin_user_usage', 'bi_can', 'bi_dispatch_list', 'bi_orders', 'cell_grouping_device_status', 'cell_grouping_office_status', 'cell_grouping_published_rules', 'cell_grouping_rerun_candidates', 'dl_batteries', 'dl_can', 'dl_login_list',
  'current_user_has_any_permission', 'mf_can', 'mf_request_progress', 'mf_team_names', 'mk_can', 'mk_sales_progress', 'mk_salespeople', 'mk_team_names', 'mt_history', 'mt_stock', 'sm_can', 'sm_people', 'sm_stock', 'sp_can', 'sp_salespeople',
  'vehicle_service_can', 'vs_my_board', 'vs_my_technician_id', 'vs_rework_candidates', 'vs_technician_labour',
];
const isRead = (address: string, method: string) =>
  method === 'GET' || method === 'HEAD' || (method === 'POST' && READ_FUNCTIONS.includes(/\/rest\/v1\/rpc\/(\w+)(?:\?|$)/.exec(address)?.[1] ?? ''));

const HEALTH = '/auth/v1/health';
const PROBE_TIMEOUT_MS = 4000;

type Fetch = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
type Route = 'direct' | 'backup';

export interface SupabaseRoute {
  fetch: Fetch;
  /** The address to open for a Supabase file link (image, download) on the current route. */
  url(address: string): string;
  current(): Route | null;
  /** Checks again whether Supabase answers directly (only when on the backup). */
  recheck(): Promise<void>;
}

export function createSupabaseRoute({ direct, backup, fetch: send, timeoutMs = PROBE_TIMEOUT_MS }: { direct: string; backup: string; fetch: Fetch; timeoutMs?: number }): SupabaseRoute {
  const base = direct.replace(/\/$/, '');
  let route: Route | null = null;
  let picking: Promise<Route> | null = null;

  const probe = async (address: string, init: RequestInit, ok: (r: Response) => boolean) => {
    const stop = new AbortController();
    const timer = setTimeout(() => stop.abort(), timeoutMs);
    try {
      return ok(await send(address, { ...init, cache: 'no-store', signal: stop.signal }));
    } catch {
      return false;
    } finally {
      clearTimeout(timer);
    }
  };
  // Any answer counts, also "no API key": it shows that the network lets the request through.
  const directAnswers = () => probe(base + HEALTH, { mode: 'no-cors' }, () => true);
  // The app's own address always answers; an HTML page or a server error is not Supabase.
  const backupAnswers = () => probe(backup + HEALTH, {}, (r) => r.status < 500 && r.status !== 404 && !(r.headers.get('content-type') ?? '').includes('text/html'));

  const pick = () => {
    picking ??= (async () => {
      let found: Route | null = null;
      if (await directAnswers()) found = 'direct';
      else if (await backupAnswers()) found = 'backup';
      route = found; // neither answers (offline): not kept, the next request checks again
      return found ?? 'direct';
    })().finally(() => {
      picking = null;
    });
    return picking;
  };

  const isOurs = (address: string) => address === base || address.startsWith(`${base}/`);
  const on = (r: Route, address: string) => (r === 'backup' && isOurs(address) ? backup + address.slice(base.length) : address);

  return {
    async fetch(input, init) {
      if (typeof input !== 'string' && !(input instanceof URL)) return send(input, init);
      const address = String(input);
      if (!isOurs(address)) return send(input, init);
      const used = route ?? (await pick());
      try {
        return await send(on(used, address), init);
      } catch (error) {
        if (init?.signal?.aborted) throw error;
        route = null;
        const next = await pick();
        // Only a read is sent again: a save may have arrived before the connection dropped.
        if (route === null || !isRead(address, (init?.method ?? 'GET').toUpperCase())) throw error;
        try {
          return await send(on(next, address), init);
        } catch (again) {
          // The health check gets through but the data does not: use the backup.
          if (init?.signal?.aborted || next === 'backup' || !(await backupAnswers())) throw again;
          route = 'backup';
          return send(on('backup', address), init);
        }
      }
    },
    url: (address) => on(route ?? 'direct', address),
    current: () => route,
    async recheck() {
      if (route === 'backup' && (await directAnswers())) route = 'direct';
    },
  };
}
