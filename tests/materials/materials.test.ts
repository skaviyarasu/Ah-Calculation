import { describe, expect, it } from 'vitest';
import type { Material, MaterialStock, RecipeLine, WorkRequest } from '../../src/lib/materials/index.ts';
import { checkMaterials, emptyMaterial, formatQuantity, materialProblem, materialRows, parseQuantity, recipeProblem, toBuy } from '../../src/lib/materials/index.ts';

const mat = (id: string, more: Partial<Material> = {}): Material => ({ id, name: id, kind: 'cell', unit: 'pcs', low_level: null, is_active: true, ...more });
const stock = (material_id: string, on_hand: number, reserved = 0): MaterialStock => ({ material_id, on_hand, reserved, counted: true });
const cell = mat('Cell', { low_level: 100 });
const strip = mat('Strip', { kind: 'strip', unit: 'm' });
const bms = mat('BMS', { kind: 'bms' });
const rows = materialRows([strip, bms, cell, mat('Gone', { is_active: false }), mat('Old', { is_active: false })], [stock('Cell', 850, 200), stock('Strip', 2, 5), stock('Old', 3)]);
const recipe: RecipeLine[] = [
  { pack_model_id: 'a', material_id: 'Cell', quantity: 80 },
  { pack_model_id: 'a', material_id: 'Strip', quantity: 0.1 },
  { pack_model_id: 'b', material_id: 'Cell', quantity: 20 },
];

describe('material stock', () => {
  it('goes by type; free is what is not reserved; out of use only while there is stock', () => {
    expect(rows.map((r) => r.material.id)).toEqual(['Cell', 'Old', 'BMS', 'Strip']);
    expect(rows[0]).toMatchObject({ onHand: 850, reserved: 200, free: 650, low: false });
    expect(rows[2]).toMatchObject({ onHand: 0, counted: false, low: false });
  });
  it('is low at the level, counting only what is free', () => {
    expect(materialRows([cell], [stock('Cell', 300, 200)])[0].low).toBe(true);
    expect(materialRows([cell], [stock('Cell', 301, 200)])[0].low).toBe(false);
  });
});

describe('check of a work order', () => {
  it('10 batteries need 800 cells: 650 free, 150 short', () => {
    const c = checkMaterials([{ pack_model_id: 'a', quantity: 10 }], recipe, rows);
    expect(c.short[0]).toMatchObject({ need: 800, free: 650, short: 150 });
  });
  it('adds lines sharing a material; free below zero counts as nothing; no rounding dust', () => {
    const c = checkMaterials([{ pack_model_id: 'a', quantity: 3 }, { pack_model_id: 'b', quantity: 21 }], recipe, rows);
    expect(c.needs.map((n) => [n.material.id, n.need, n.free, n.short])).toEqual([['Cell', 660, 650, 10], ['Strip', 0.3, 0, 0.3]]);
  });
  it('names batteries without a recipe instead of calling them ready', () => {
    expect(checkMaterials([{ pack_model_id: 'x', quantity: 1 }], recipe, rows)).toEqual({ needs: [], short: [], noRecipe: ['x'] });
  });
  it('to buy: all open requests together, each fits alone but not both', () => {
    const req = (id: string, status: WorkRequest['status']) => ({ id, status }) as WorkRequest;
    const requestLines = ['1', '2', '3'].map((request_id) => ({ request_id, pack_model_id: 'b', quantity: 20 }));
    expect(toBuy({ requests: [req('1', 'open'), req('2', 'open'), req('3', 'released')], requestLines, recipe }, rows).map((n) => n.short)).toEqual([150]);
  });
});

describe('typing', () => {
  it('reads quantities', () => {
    expect(parseQuantity('1,200')).toBe(1200);
    expect(parseQuantity('2.5', 'm')).toBe(2.5);
    expect(parseQuantity('2.5', 'pcs')).toBeNull();
    for (const bad of ['', '-1', 'abc', '1.2345', '1e3']) expect(parseQuantity(bad)).toBeNull();
    expect(formatQuantity(150000.5, 'm')).toBe('1,50,000.5 m');
  });
  it('checks the material form, the same name whatever the spaces and capitals', () => {
    const input = { ...emptyMaterial(), name: ' ce ll', kind: 'cell' as const };
    expect(materialProblem(input, [cell])).toMatch(/already/);
    expect(materialProblem(input, [cell], 'Cell')).toBeNull();
    expect(materialProblem({ ...input, name: 'New', kind: '' }, [cell])).toMatch(/type/);
    expect(materialProblem({ ...input, name: 'New', firstCount: '1.5' }, [cell])).toMatch(/first count/);
  });
  it('checks the recipe', () => {
    const all = [cell, strip];
    expect(recipeProblem([{ material_id: 'Cell', quantity: '80' }, { material_id: 'Strip', quantity: '0.5' }], all)).toBeNull();
    expect(recipeProblem([{ material_id: 'Cell', quantity: '80' }, { material_id: 'Cell', quantity: '1' }], all)).toMatch(/twice/);
    expect(recipeProblem([{ material_id: 'Cell', quantity: '0' }], all)).toMatch(/how much/);
    expect(recipeProblem([{ material_id: '', quantity: '1' }], all)).toMatch(/Choose/);
  });
});
