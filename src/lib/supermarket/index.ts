import type { PackModel } from '../production/index.ts';

/**
 * Supermarket (phase 1): battery stock before packing (passed the ageing test) and finished (packed). Sales checks an
 * order against it and blocks what is free for 1 hour; the rest is short and needs a work order.
 * The database decides (functions sm_*, migration 20261230090000_supermarket); this is what the screens show.
 */
export type StockStage = 'before_packing' | 'finished';
export const STAGE_LABEL: Record<StockStage, string> = { finished: 'Finished', before_packing: 'Before packing' };

export interface StockCount {
  pack_model_id: string;
  stage: StockStage;
  free: number;
  blocked: number;
  reserved: number;
}

export interface Block {
  id: string;
  number: string;
  customer_name: string;
  note: string | null;
  status: 'blocked' | 'confirmed' | 'released' | 'dispatched';
  expires_at: string;
  blocked_by: string;
  created_at: string;
  end_reason: string | null;
}

export interface BlockLine {
  block_id: string;
  pack_model_id: string;
  wanted: number;
  blocked: number;
}

/** The work order request of an order that was short, as sales sees it. */
export interface BlockRequest {
  block_id: string;
  status: 'open' | 'released' | 'cancelled';
  cancel_reason: string | null;
  needed_on: string | null;
  /** material is short, so the planner waits */
  short: boolean;
  work_order: string | null;
  promised_on: string | null;
  made: number;
  total: number;
}

/** Where the missing batteries are, in one line; showDate writes a 'YYYY-MM-DD' date. */
export function requestText(r: BlockRequest, showDate: (date: string) => string): string {
  if (r.status === 'cancelled') return `Not made: ${r.cancel_reason ?? ''}`;
  const by = r.needed_on ? `, needed by ${showDate(r.needed_on)}` : '';
  if (r.status === 'open') return r.short ? `Waiting for material${by}` : `Sent to the production planner${by}`;
  return `${r.work_order}: ${r.made} of ${r.total} made${r.promised_on ? `, promised ${showDate(r.promised_on)}` : ''}`;
}

/** A battery in stock. */
export interface Unit {
  id: string;
  number: string;
  serial: string | null;
  pack_model_id: string;
  stage: StockStage;
  reserved: boolean;
  block_id: string | null;
  mf_pack_id: string | null;
  /** still on the production line (waiting for or at Packing): it is packed there */
  on_line: boolean;
}

export interface StockRow {
  model: PackModel;
  finished: number;
  before: number;
  free: number;
  blocked: number;
  reserved: number;
  total: number;
}

/** One row per battery model, models with stock first; a model out of the pack list stays while it has stock. */
export function stockRows(models: PackModel[], stock: StockCount[]): StockRow[] {
  return models
    .map((model) => {
      const mine = stock.filter((s) => s.pack_model_id === model.id);
      const sum = (pick: (s: StockCount) => number) => mine.reduce((n, s) => n + pick(s), 0);
      const free = sum((s) => s.free);
      const blocked = sum((s) => s.blocked);
      const reserved = sum((s) => s.reserved);
      return {
        model,
        finished: sum((s) => (s.stage === 'finished' ? s.free : 0)),
        before: sum((s) => (s.stage === 'before_packing' ? s.free : 0)),
        free,
        blocked,
        reserved,
        total: free + blocked + reserved,
      };
    })
    .filter((r) => r.model.active || r.total > 0)
    .sort((a, b) => Number(b.total > 0) - Number(a.total > 0));
}

export interface OrderLineInput {
  pack_model_id: string;
  quantity: string;
}

export interface CheckedLine {
  pack_model_id: string;
  wanted: number;
  /** taken from finished stock first, then before packing */
  finished: number;
  before: number;
  block: number;
  short: number;
}

/** The order against the free stock; lines of the same battery are added together. Lines not filled in are left out. */
export function checkOrder(lines: OrderLineInput[], rows: StockRow[]): CheckedLine[] {
  const wanted = new Map<string, number>();
  for (const l of lines) {
    const n = Number(l.quantity);
    if (l.pack_model_id && Number.isInteger(n) && n > 0) wanted.set(l.pack_model_id, (wanted.get(l.pack_model_id) ?? 0) + n);
  }
  return [...wanted].map(([id, n]) => {
    const row = rows.find((r) => r.model.id === id);
    const finished = Math.min(n, row?.finished ?? 0);
    const before = Math.min(n - finished, row?.before ?? 0);
    return { pack_model_id: id, wanted: n, finished, before, block: finished + before, short: n - finished - before };
  });
}

/** What is still missing before the stock can be blocked, or null. */
export function orderProblem(customer: string, lines: OrderLineInput[], checked: CheckedLine[]): string | null {
  if (lines.some((l) => !l.pack_model_id)) return 'Choose each battery.';
  if (lines.some((l) => !(Number(l.quantity) > 0)) || checked.some((c) => c.wanted > 500)) return 'Type how many of each battery (1 to 500).';
  if (!customer.trim()) return 'Type the dealer or customer name.';
  return null;
}

export type BlockState = Block['status'] | 'expired';

/** A block past its hour counts as ended at once; the database closes it at the next change of the stock. */
export const blockState = (b: Pick<Block, 'status' | 'expires_at'>, now: number): BlockState => (b.status === 'blocked' && Date.parse(b.expires_at) <= now ? 'expired' : b.status);

export const isOpenBlock = (state: BlockState): boolean => state === 'blocked' || state === 'confirmed';

/** "42 min left", counted up so it never says 0 while the block runs. */
export function timeLeft(expiresAt: string, now: number): string {
  const min = Math.ceil((Date.parse(expiresAt) - now) / 60000);
  return min <= 0 ? 'Time is over' : `${min} min left`;
}

/** Serial numbers typed or scanned, one per line (commas work too). */
export const serialList = (text: string): string[] => text.split(/[\n,]+/).map((s) => s.trim()).filter(Boolean);

export function loadProblem(model: string, quantity: string, serials: string[]): string | null {
  if (!model) return 'Choose the battery.';
  const n = Number(quantity);
  if (!Number.isInteger(n) || n < 1 || n > 500) return 'Type how many batteries (1 to 500).';
  if (serials.length > n) return `You typed ${serials.length} serial numbers for ${n} ${n === 1 ? 'battery' : 'batteries'}.`;
  const twice = serials.find((s, i) => serials.findIndex((t) => t.toUpperCase() === s.toUpperCase()) !== i);
  return twice ? `Serial number ${twice} is there twice.` : null;
}
