import type { PackModel } from '../production/index.ts';

/**
 * Materials (supermarket phase 2): the material list, its stock, the battery recipe (materials for one battery) and the
 * check of a work order against them. The database decides (functions mt_*, mf_*request*, migration
 * 20261230150000_materials_and_requests); these are the same rules for what the screens show.
 */
export const KINDS = { cell: 'Cells', bms: 'BMS', strip: 'Strips', case: 'Cases', wire: 'Wires', connector: 'Connectors', other: 'Other' } as const;
export type MaterialKind = keyof typeof KINDS;
export const UNITS = ['pcs', 'm', 'kg', 'g', 'litre', 'roll', 'sheet'] as const;
export type MaterialUnit = (typeof UNITS)[number];

export interface Material {
  id: string;
  name: string;
  kind: MaterialKind;
  unit: MaterialUnit;
  low_level: number | null;
  is_active: boolean;
}

/** on_hand may be below zero: more was used than counted. counted = there is a count or a receipt. */
export interface MaterialStock {
  material_id: string;
  on_hand: number;
  reserved: number;
  counted: boolean;
}

/** quantity = for one battery */
export interface RecipeLine {
  pack_model_id: string;
  material_id: string;
  quantity: number;
}

export type MoveKind = 'count' | 'received' | 'returned' | 'used';
export const MOVE_LABEL: Record<MoveKind, string> = { count: 'Counted', received: 'Goods received', returned: 'Parts added back', used: 'Used' };

export interface MaterialMove {
  id: string;
  kind: MoveKind;
  quantity: number;
  note: string | null;
  pack_number: string | null;
  person: string | null;
  created_at: string;
}

export interface WorkRequest {
  id: string;
  number: string;
  kind: 'customer' | 'stock';
  customer_name: string | null;
  customer_phone: string | null;
  needed_on: string | null;
  note: string | null;
  status: 'open' | 'released' | 'cancelled';
  /** the supermarket order it belongs to; null = the planner's own work order */
  block_id: string | null;
  work_order_id: string | null;
  /** why it was released although material was short */
  short_reason: string | null;
  cancel_reason: string | null;
  created_at: string;
}

export interface BatteryLine {
  pack_model_id: string;
  quantity: number;
}

export interface RequestLine extends BatteryLine {
  request_id: string;
}

export interface RequestProgress {
  request_id: string;
  asked_by: string | null;
  short: boolean;
  work_order: string | null;
  promised_on: string | null;
  made: number;
  total: number;
  order_cancelled: boolean;
}

/** Everything the planner needs to check materials; loaded together. */
export interface PlanningData {
  models: PackModel[];
  materials: Material[];
  stock: MaterialStock[];
  recipe: RecipeLine[];
  requests: WorkRequest[];
  requestLines: RequestLine[];
  progress: RequestProgress[];
}

/** Quantities have at most 3 decimals; this removes what adding decimals leaves behind (0.1 + 0.2). */
export const round3 = (n: number) => Math.round(n * 1000) / 1000;
export const formatQuantity = (n: number, unit?: string) => `${round3(n).toLocaleString('en-IN', { maximumFractionDigits: 3 })}${unit ? ` ${unit}` : ''}`;

/** "1,200" or "2.5"; null when it is not a quantity of this unit (pieces are whole). */
export function parseQuantity(text: string, unit?: MaterialUnit): number | null {
  const t = text.replace(/[\s,]/g, '');
  if (!/^\d{1,9}(\.\d{1,3})?$/.test(t)) return null;
  const n = Number(t);
  return unit === 'pcs' && !Number.isInteger(n) ? null : n;
}

export interface MaterialRow {
  material: Material;
  onHand: number;
  reserved: number;
  /** below zero when more is reserved than there is */
  free: number;
  counted: boolean;
  low: boolean;
}

const KIND_ORDER = Object.keys(KINDS);

/** Materials in use, and those out of use that still have stock; by type, then name. */
export function materialRows(materials: Material[], stock: MaterialStock[]): MaterialRow[] {
  const byId = new Map(stock.map((s) => [s.material_id, s]));
  return materials
    .map((material) => {
      const s = byId.get(material.id);
      const free = round3((s?.on_hand ?? 0) - (s?.reserved ?? 0));
      return { material, onHand: s?.on_hand ?? 0, reserved: s?.reserved ?? 0, free, counted: s?.counted ?? false, low: material.is_active && material.low_level !== null && free <= material.low_level };
    })
    .filter((r) => r.material.is_active || r.onHand !== 0 || r.reserved !== 0)
    .sort((a, b) => KIND_ORDER.indexOf(a.material.kind) - KIND_ORDER.indexOf(b.material.kind) || a.material.name.localeCompare(b.material.name, 'en', { numeric: true }));
}

export interface Need {
  material: Material;
  need: number;
  free: number;
  short: number;
}

export interface MaterialCheck {
  needs: Need[];
  short: Need[];
  /** batteries without a recipe: nothing to check for them */
  noRecipe: string[];
}

/** What these batteries need against what is free (not on the shelf and reserved for others). */
export function checkMaterials(lines: BatteryLine[], recipe: RecipeLine[], rows: MaterialRow[]): MaterialCheck {
  const need = new Map<string, number>();
  const noRecipe = new Set<string>();
  for (const l of lines) {
    const parts = recipe.filter((r) => r.pack_model_id === l.pack_model_id);
    if (!parts.length) noRecipe.add(l.pack_model_id);
    for (const p of parts) need.set(p.material_id, round3((need.get(p.material_id) ?? 0) + p.quantity * l.quantity));
  }
  const needs = rows
    .filter((r) => need.has(r.material.id))
    .map((r) => {
      const free = Math.max(r.free, 0);
      const n = need.get(r.material.id)!;
      return { material: r.material, need: n, free, short: Math.max(0, round3(n - free)) };
    });
  return { needs, short: needs.filter((n) => n.short > 0), noRecipe: [...noRecipe] };
}

/** What to buy so that every open request can be released, all together. */
export function toBuy(data: Pick<PlanningData, 'requests' | 'requestLines' | 'recipe'>, rows: MaterialRow[]): Need[] {
  const open = new Set(data.requests.filter((r) => r.status === 'open').map((r) => r.id));
  return checkMaterials(data.requestLines.filter((l) => open.has(l.request_id)), data.recipe, rows).short;
}

export interface MaterialInput {
  name: string;
  kind: MaterialKind | '';
  unit: MaterialUnit;
  low: string;
  firstCount: string;
}

export const emptyMaterial = (): MaterialInput => ({ name: '', kind: '', unit: 'pcs', low: '', firstCount: '' });

/** The same material whatever the spaces and capitals, as in the database. */
const sameName = (s: string) => s.toLowerCase().replace(/\s+/g, '');

/** What is missing or wrong in the material form; null when it can be saved. id = the material being changed. */
export function materialProblem(input: MaterialInput, materials: Material[], id: string | null = null): string | null {
  if (!input.name.trim()) return 'Type the name of the material.';
  const twin = materials.find((m) => m.id !== id && sameName(m.name) === sameName(input.name));
  if (twin) return `${twin.name} is already in the material list${twin.is_active ? '' : ' (not in use)'}.`;
  if (!input.kind) return 'Choose the type.';
  if (input.low.trim() && parseQuantity(input.low, input.unit) === null) return 'Type the low-stock level as a number.';
  if (input.firstCount.trim() && parseQuantity(input.firstCount, input.unit) === null) return 'Type the first count as a number.';
  return null;
}

export interface RecipeInput {
  material_id: string;
  quantity: string;
}

export function recipeProblem(lines: RecipeInput[], materials: Material[]): string | null {
  for (const [i, l] of lines.entries()) {
    const m = materials.find((x) => x.id === l.material_id);
    if (!m) return 'Choose the material on every line.';
    if (lines.findIndex((x) => x.material_id === l.material_id) !== i) return `${m.name} is there twice.`;
    if (!parseQuantity(l.quantity, m.unit)) return `Type how much ${m.name} goes into one battery${m.unit === 'pcs' ? ' (a whole number)' : ''}.`;
  }
  return null;
}
