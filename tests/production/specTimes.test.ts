import { describe, expect, it } from 'vitest';
import { gapText, specTimes } from '../../src/lib/production/specTimes.ts';
import { formatMinutes } from '../../src/lib/production/index.ts';
import type { Pack, Stage, StageLog, WorkOrderLine } from '../../src/lib/production/index.ts';

const NOW = Date.parse('2026-12-24T12:00:00Z');
const SINCE = NOW - 7 * 86400000;
const t = (minAgo: number) => new Date(NOW - minAgo * 60000).toISOString();
const stages = [
  { id: 'a', code: 'assembly', name: 'Assembly', seq: 1, on_line: true, budget_minutes: null, parallel: 1 },
  { id: 'p', code: 'packing', name: 'Packing', seq: 2, on_line: true, budget_minutes: null, parallel: 1 },
  { id: 'd', code: 'dismantling', name: 'Dismantling', seq: 9, on_line: false, budget_minutes: null, parallel: 1 },
] as Stage[];
const lines = [
  { id: 'lf', work_order_id: 'w', pack_model_id: 'm1', chemistry: 'LFP', voltage_v: 51.2, capacity_ah: 100, quantity: 9 },
  { id: 'nm', work_order_id: 'w', pack_model_id: 'm2', chemistry: 'NMC', voltage_v: 48, capacity_ah: 30, quantity: 9 },
] as WorkOrderLine[];
const pack = (id: string, line: string, createdAgo: number): Pack => ({
  id, number: id, work_order_id: 'w', line_id: line, stage_id: null, status: 'done', kwh: 5, replaces_pack_id: null, failed_reason: null, created_at: t(createdAgo), done_at: null,
});
const log = (id: string, packId: string, stage: string, start: number, end: number | null, note: string | null = null): StageLog => ({
  id, pack_id: packId, stage_id: stage, started_at: t(start), started_by: null, ended_at: end === null ? null : t(end), ended_by: null, note,
});
// History (10 days ago): LFP pack h waited 10, assembly 60, waited 20, packing 30.
// Now (1 day ago): LFP pack c waited 30, assembly 90, waited 5, packing 30.
const packs = [pack('h', 'lf', 14500), pack('c', 'lf', 1600), pack('n', 'nm', 1600), pack('f', 'lf', 1600)];
const logs = [
  log('h1', 'h', 'a', 14490, 14430), log('h2', 'h', 'p', 14410, 14380),
  log('c1', 'c', 'a', 1570, 1480), log('c2', 'c', 'p', 1475, 1445),
  log('n1', 'n', 'a', 1590, 1560),
  log('f1', 'f', 'a', 1590, 1500, 'Failed: 90 Ah'), // failed: left out
  log('f2', 'f', 'd', 1490, 1400), // off-line stage: left out
  log('r1', 'c', 'p', 10, null), // running: left out
];

describe('KAN-245 value and non-value time per battery specification', () => {
  const specs = specTimes(stages, packs, lines, logs, null, SINCE);
  const lfp = specs.find((s) => s.key === 'LFP|51.2|100')!;

  it('groups by chemistry, voltage and capacity, on-line stages only', () => {
    expect(specs.map((s) => s.label).sort()).toEqual(['LFP 51.2 V 100 Ah', 'NMC 48 V 30 Ah'].sort());
    expect(lfp.stages.map((s) => s.stage.code)).toEqual(['assembly', 'packing']);
    expect(lfp.currentPacks).toBe(1);
    expect(lfp.historyPacks).toBe(1);
  });

  it('measures value time and the wait before each stage, now against before', () => {
    const [asm, pk] = lfp.stages;
    expect(asm.value).toMatchObject({ current: 90, history: 60, gap: 30, gapShare: 0.5 });
    expect(asm.nonValue).toMatchObject({ current: 30, history: 10, gap: 20 });
    expect(pk.value).toMatchObject({ current: 30, history: 30, gap: 0 });
    expect(pk.nonValue).toMatchObject({ current: 5, history: 20, gap: -15 });
  });

  it('totals the stages and gives the value share', () => {
    expect(lfp.value).toMatchObject({ current: 120, history: 90, gap: 30 });
    expect(lfp.nonValue).toMatchObject({ current: 35, history: 30, gap: 5 });
    expect(lfp.valueShare.current).toBeCloseTo(120 / 155);
    expect(lfp.valueShare.history).toBeCloseTo(90 / 120);
  });

  it('leaves the gap empty when one side has no measure', () => {
    const nmc = specs.find((s) => s.key === 'NMC|48|30')!;
    expect(nmc.stages[0].value).toMatchObject({ current: 30, history: null, gap: null });
    expect(gapText(nmc.stages[0].value, formatMinutes)).toBeNull();
  });

  it('writes the gap with a sign and a share', () => {
    expect(gapText(lfp.stages[0].value, formatMinutes)).toBe('+30 min (+50%)');
    expect(gapText(lfp.stages[1].nonValue, formatMinutes)).toBe('−15 min (−75%)');
    expect(gapText(lfp.stages[1].value, formatMinutes)).toBe('same');
  });
});
