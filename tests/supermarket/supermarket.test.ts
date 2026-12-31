import { describe, expect, it } from 'vitest';
import type { StockCount } from '../../src/lib/supermarket/index.ts';
import { blockState, checkOrder, isOpenBlock, loadProblem, orderProblem, requestText, serialList, stockRows, timeLeft } from '../../src/lib/supermarket/index.ts';

const model = (id: string, active = true) => ({ id, chemistry: 'LFP', voltage_v: 60, capacity_ah: 30, active }) as Parameters<typeof stockRows>[0][number];
const count = (pack_model_id: string, stage: StockCount['stage'], free: number, blocked = 0, reserved = 0): StockCount => ({ pack_model_id, stage, free, blocked, reserved });
const rows = stockRows([model('empty'), model('a'), model('old', false), model('gone', false)], [count('a', 'finished', 4, 1, 2), count('a', 'before_packing', 2), count('old', 'finished', 1)]);

describe('supermarket stock', () => {
  it('adds both stages, models with stock first; a retired model stays only while it has stock', () => {
    expect(rows.map((r) => r.model.id)).toEqual(['a', 'old', 'empty']);
    expect(rows[0]).toMatchObject({ finished: 4, before: 2, free: 6, blocked: 1, reserved: 2, total: 9 });
  });
});

describe('order against the stock', () => {
  it('takes finished first, then before packing; the rest is short', () => {
    expect(checkOrder([{ pack_model_id: 'a', quantity: '10' }], rows)).toEqual([{ pack_model_id: 'a', wanted: 10, finished: 4, before: 2, block: 6, short: 4 }]);
    expect(checkOrder([{ pack_model_id: 'a', quantity: '3' }], rows)[0]).toMatchObject({ finished: 3, before: 0, block: 3, short: 0 });
    expect(checkOrder([{ pack_model_id: 'empty', quantity: '2' }], rows)[0]).toMatchObject({ block: 0, short: 2 });
  });
  it('adds lines of the same battery, so the stock is not counted twice', () => {
    expect(checkOrder([{ pack_model_id: 'a', quantity: '4' }, { pack_model_id: 'a', quantity: '4' }, { pack_model_id: '', quantity: '1' }], rows)).toEqual([{ pack_model_id: 'a', wanted: 8, finished: 4, before: 2, block: 6, short: 2 }]);
  });
  it('says what is missing', () => {
    const lines = [{ pack_model_id: 'a', quantity: '1' }];
    expect(orderProblem('', lines, checkOrder(lines, rows))).toMatch(/name/);
    expect(orderProblem('Ravi', [{ pack_model_id: 'a', quantity: '' }], [])).toMatch(/how many/);
    expect(orderProblem('Ravi', [{ pack_model_id: '', quantity: '1' }], [])).toMatch(/battery/);
    expect(orderProblem('Ravi', lines, checkOrder(lines, rows))).toBeNull();
  });
});

describe('blocks', () => {
  const now = Date.parse('2026-12-30T10:00:00Z');
  it('ends at the hour; a confirmed order does not', () => {
    expect(blockState({ status: 'blocked', expires_at: '2026-12-30T10:00:01Z' }, now)).toBe('blocked');
    expect(blockState({ status: 'blocked', expires_at: '2026-12-30T10:00:00Z' }, now)).toBe('expired');
    expect(blockState({ status: 'confirmed', expires_at: '2026-12-29T10:00:00Z' }, now)).toBe('confirmed');
    expect(isOpenBlock('expired')).toBe(false);
  });
  it('shows the minutes left', () => {
    expect(timeLeft('2026-12-30T11:00:00Z', now)).toBe('60 min left');
    expect(timeLeft('2026-12-30T10:00:20Z', now)).toBe('1 min left');
    expect(timeLeft('2026-12-30T09:59:00Z', now)).toBe('Time is over');
  });
});

describe('what is still to be made', () => {
  const r = { block_id: 'b', status: 'open' as const, cancel_reason: null, needed_on: null, short: false, work_order: null, promised_on: null, made: 0, total: 0 };
  const show = (d: string) => `<${d}>`;
  it('says where the missing batteries are', () => {
    expect(requestText(r, show)).toBe('Sent to the production planner');
    expect(requestText({ ...r, short: true, needed_on: '2027-01-05' }, show)).toBe('Waiting for material, needed by <2027-01-05>');
    expect(requestText({ ...r, status: 'released', work_order: 'WO-1', promised_on: '2027-01-05', made: 1, total: 2 }, show)).toBe('WO-1: 1 of 2 made, promised <2027-01-05>');
    expect(requestText({ ...r, status: 'cancelled', cancel_reason: 'Model stopped' }, show)).toBe('Not made: Model stopped');
  });
});

describe('loading by hand', () => {
  it('reads serial numbers and checks the form', () => {
    expect(serialList(' G1\nG2, G3\n\n')).toEqual(['G1', 'G2', 'G3']);
    expect(loadProblem('a', '3', ['G1'])).toBeNull();
    expect(loadProblem('a', '1', ['G1', 'G2'])).toMatch(/2 serial numbers for 1 battery/);
    expect(loadProblem('a', '2', ['G1', 'g1'])).toMatch(/twice/);
    expect(loadProblem('a', '0', [])).toMatch(/1 to 500/);
    expect(loadProblem('', '1', [])).toMatch(/Choose/);
  });
});
