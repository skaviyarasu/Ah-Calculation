// KAN-256: checks and wording for admin-manage-user, free of Deno and Supabase so they can be tested (tests/admin).
export type Action = 'disable' | 'enable' | 'delete';
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Sign-in blocked for about 100 years (GoTrue ban_duration). */
export const BAN_FOREVER = '876000h';

export function checkRequest(body: unknown, callerId: string): { ok: true; action: Action; userId: string } | { ok: false; error: string } {
  const b = (body && typeof body === 'object' ? body : {}) as { action?: unknown; userId?: unknown };
  const action = String(b.action ?? '');
  const userId = String(b.userId ?? '').trim();
  if (action !== 'disable' && action !== 'enable' && action !== 'delete') return { ok: false, error: 'Unknown action.' };
  if (!UUID_RE.test(userId)) return { ok: false, error: 'Choose the user.' };
  if (userId === callerId && action !== 'enable') return { ok: false, error: `You cannot ${action} your own account.` };
  return { ok: true, action, userId };
}

/** Plain names for the records admin_user_usage finds (table.column -> words). */
const NAMES: Record<string, string> = {
  battery_optimization_jobs: 'Job Optimizer jobs',
  vs_job_cards: 'job cards',
  mf_work_orders: 'production work orders',
  mf_stage_logs: 'production stage times',
  sp_leads: 'sales leads',
  sp_orders: 'sales orders',
  sp_price_lists: 'price lists',
  mk_expo_leads: 'expo leads',
  user_roles: 'roles given to others',
  cell_grouping_runs: 'cell grading runs',
};
export function usageText(rows: { record: string; n: number }[]): string {
  const byName = new Map<string, number>();
  for (const r of rows) {
    const table = r.record.split('.')[0];
    const name = NAMES[table] ?? table.replace(/^(vs|sp|mf|mk|inv)_/, '').replace(/_/g, ' ');
    byName.set(name, (byName.get(name) ?? 0) + Number(r.n));
  }
  return [...byName].map(([name, n]) => `${n} ${name}`).join(', ');
}
