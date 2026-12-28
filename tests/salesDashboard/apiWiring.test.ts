// KAN-253: every call the Sales dashboard needs (DashboardApi in Dashboard.tsx) must exist on
// `salesDashboard` in src/lib/supabase.js. KAN-233 put listPriceLists on salesGoals by mistake and the
// dashboard broke with "listPriceLists is not a function". Read as text so no Supabase client is made.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');

function block(src: string, start: string): string {
  const at = src.indexOf(start);
  if (at < 0) throw new Error(`not found: ${start}`);
  const end = src.indexOf('\n}', at);
  return src.slice(at, end);
}

describe('Sales dashboard api wiring (KAN-253)', () => {
  it('salesDashboard has every DashboardApi call', () => {
    const iface = block(read('src/components/sales/Dashboard.tsx'), 'interface DashboardApi');
    const needed = [...iface.matchAll(/^\s+(\w+)\(/gm)].map((m) => m[1]);
    expect(needed).toContain('listPriceLists');
    const impl = block(read('src/lib/supabase.js'), 'export const salesDashboard = {');
    const have = new Set([...impl.matchAll(/^\s+(?:async\s+)?(\w+)\s*[:(]/gm)].map((m) => m[1]));
    expect(needed.filter((k) => !have.has(k))).toEqual([]);
  });
});
