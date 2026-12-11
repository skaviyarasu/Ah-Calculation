import { describe, expect, it } from 'vitest';
import {
  chargeTotals,
  closeBlocker,
  canCloseWithoutDelivery,
  canRecordDelivery,
  canEditCharges,
  canEditService,
  canReopen,
  completeBlocker,
  currentExpected,
  deliveryInfo,
  formatMinutes,
  logMinutes,
  summarizeDurations,
} from '../../src/lib/vehicleService/index.ts';
import type { Deviation, JobCard, Labour, Problem, Spare, StageLog, VehicleServiceAccess } from '../../src/lib/vehicleService/index.ts';

const log = (id: string, stage: string, tech: string | null, problem: string | null, start: string, end: string | null): StageLog => ({
  id,
  job_card_id: 'jc',
  stage_id: stage,
  technician_id: tech,
  problem_id: problem,
  started_at: start,
  ended_at: end,
  notes: null,
});

describe('durations', () => {
  const now = new Date('2026-12-01T12:00:00Z');
  const logs = [
    log('1', 'diag', 'ravi', 'p1', '2026-12-01T09:00:00Z', '2026-12-01T09:30:00Z'),
    log('2', 'repair', 'ravi', 'p1', '2026-12-01T10:00:00Z', '2026-12-01T11:15:00Z'),
    log('3', 'repair', 'mani', 'p2', '2026-12-01T11:00:00Z', '2026-12-01T11:45:00Z'),
    log('4', 'qc', null, null, '2026-12-01T11:50:00Z', null),
  ];

  it('counts finished logs and running logs up to now', () => {
    expect(logMinutes(logs[0], now)).toBe(30);
    expect(logMinutes(logs[3], now)).toBe(10);
  });

  it('never returns negative minutes', () => {
    expect(logMinutes(log('x', 's', null, null, '2026-12-01T13:00:00Z', null), now)).toBe(0);
  });

  it('sums per stage, technician and problem', () => {
    const s = summarizeDurations(logs, now);
    expect(s.total).toBe(30 + 75 + 45 + 10);
    expect(s.byStage.find((r) => r.key === 'repair')).toMatchObject({ minutes: 120, logs: 2, running: false });
    expect(s.byTechnician.find((r) => r.key === 'ravi')?.minutes).toBe(105);
    expect(s.byTechnician.find((r) => r.key === null)).toMatchObject({ minutes: 10, running: true });
    expect(s.byProblem.find((r) => r.key === 'p2')?.minutes).toBe(45);
    expect(s.running.map((l) => l.id)).toEqual(['4']);
  });

  it('formats minutes', () => {
    expect(formatMinutes(45)).toBe('45 min');
    expect(formatMinutes(125)).toBe('2 h 05 min');
    expect(formatMinutes(60 * 28)).toBe('1 d 4 h');
  });
});

describe('charge totals', () => {
  const spare = (problem: string, quantity: number, unit_price: number): Spare => ({
    id: `${problem}-${quantity}`,
    job_card_id: 'jc',
    problem_id: problem,
    description: 'Spare',
    part_no: null,
    item_id: null,
    location_id: null,
    inventory_transaction_id: null,
    quantity,
    unit_price,
    gst_pct: 0,
  });
  const labour = (problem: string, amount: number): Labour => ({ id: `${problem}-l${amount}`, job_card_id: 'jc', problem_id: problem, description: 'x', hours: null, amount, gst_pct: 0 });

  it('adds spares and labour per problem and overall', () => {
    const t = chargeTotals([spare('p1', 2, 150.5), spare('p2', 1, 99.99)], [labour('p1', 500), labour('p1', 250), labour('p3', 100)]);
    expect(t.byProblem.get('p1')).toEqual({ problemId: 'p1', spares: 301, labour: 750, total: 1051, gst: 0, grandTotal: 1051 });
    expect(t.byProblem.get('p2')?.total).toBe(99.99);
    expect(t.byProblem.get('p3')?.spares).toBe(0);
    expect(t.spares).toBe(400.99);
    expect(t.labour).toBe(850);
    expect(t.total).toBe(1250.99);
  });

  it('is zero with no charges', () => {
    expect(chargeTotals([], [])).toMatchObject({ spares: 0, labour: 0, total: 0 });
  });
});

describe('status rules', () => {
  const access = (over: Partial<VehicleServiceAccess> = {}): VehicleServiceAccess => ({
    canView: true,
    canRecordOwnWork: false,
    canManageJobCards: false,
    canRecordCharges: false,
    canManageSetup: false,
    isAdmin: false,
    ...over,
  });
  const advisor = access({ canManageJobCards: true });
  const accounts = access({ canRecordCharges: true });
  const admin = access({ canManageJobCards: true, canRecordCharges: true, canManageSetup: true, isAdmin: true });
  const card = (status: JobCard['status']) => ({ status }) as JobCard;
  const problem = { id: 'p1' } as Problem;

  it('lets advisors edit service entries only while open', () => {
    expect(canEditService('open', advisor)).toBe(true);
    expect(canEditService('completed', advisor)).toBe(false);
    expect(canEditService('open', accounts)).toBe(false);
  });

  it('lets accounts edit charges only while completed', () => {
    expect(canEditCharges('completed', accounts)).toBe(true);
    expect(canEditCharges('open', accounts)).toBe(false);
    expect(canEditCharges('closed', accounts)).toBe(false);
    expect(canEditCharges('completed', advisor)).toBe(false);
  });

  it('lets only admins reopen', () => {
    expect(canReopen('closed', admin)).toBe(true);
    expect(canReopen('open', admin)).toBe(false);
    expect(canReopen('completed', advisor)).toBe(false);
  });

  it('blocks completing without problems or with a running stage', () => {
    const passed = [{ id: 'q', job_card_id: 'jc', checker_id: 't', checked_at: '2026-12-01T12:00:00Z', passed: true, note: null, items: [] }];
    expect(completeBlocker({ card: card('open'), problems: [], stageLogs: [], qualityChecks: [] }, advisor)).toMatch(/at least one problem/);
    expect(completeBlocker({ card: card('open'), problems: [problem], stageLogs: [log('1', 's', null, null, '2026-12-01T09:00:00Z', null)], qualityChecks: [] }, advisor)).toMatch(/running stage/);
    expect(completeBlocker({ card: card('open'), problems: [problem], stageLogs: [], qualityChecks: [] }, advisor)).toMatch(/quality check/);
    expect(completeBlocker({ card: card('open'), problems: [problem], stageLogs: [], qualityChecks: passed }, advisor)).toBeNull();
    expect(completeBlocker({ card: card('open'), problems: [problem], stageLogs: [], qualityChecks: passed }, accounts)).toMatch(/service advisor/);
  });

  it('closes only completed cards, by accounts', () => {
    const delivered = (status: JobCard['status']) => ({ status, delivered_at: '2026-12-01T12:00:00Z' }) as JobCard;
    expect(closeBlocker({ card: delivered('completed') }, accounts)).toBeNull();
    expect(closeBlocker({ card: card('open') }, accounts)).toMatch(/completed/);
    expect(closeBlocker({ card: delivered('completed') }, advisor)).toMatch(/Accounts/);
    const dev = (reason_id: string | null) => ({ reason_id }) as Deviation;
    expect(closeBlocker({ card: delivered('completed'), deviations: [dev('r'), dev(null), dev(null)] }, accounts)).toMatch(/2 without a reason/);
    expect(closeBlocker({ card: delivered('completed'), deviations: [dev('r')] }, accounts)).toBeNull();
  });

  it('closes only after delivery; an admin may close an undelivered card with a reason (KAN-113)', () => {
    expect(closeBlocker({ card: card('completed') }, accounts)).toMatch(/Record the delivery before closing/);
    expect(canCloseWithoutDelivery({ card: card('completed') }, admin)).toBe(true);
    expect(canCloseWithoutDelivery({ card: card('completed') }, accounts)).toBe(false);
    expect(canCloseWithoutDelivery({ card: { status: 'completed', delivered_at: '2026-12-01T12:00:00Z' } as JobCard }, admin)).toBe(false);
    expect(canCloseWithoutDelivery({ card: card('completed'), deviations: [{ reason_id: null } as Deviation] }, admin)).toBe(false);
    expect(canCloseWithoutDelivery({ card: card('open') }, admin)).toBe(false);
  });

  it('records the delivery only while completed, not after close (KAN-113)', () => {
    expect(canRecordDelivery('completed', advisor)).toBe(true);
    expect(canRecordDelivery('closed', advisor)).toBe(false);
    expect(canRecordDelivery('open', advisor)).toBe(false);
    expect(canRecordDelivery('completed', accounts)).toBe(false);
  });
});

describe('delivery dates', () => {
  const now = new Date('2026-12-05T12:00:00Z');
  const card = (expected: string | null, revised: string | null, delivered: string | null) => ({
    expected_delivery_at: expected,
    revised_delivery_at: revised,
    delivered_at: delivered,
  });

  it('uses the latest revision as the current promise', () => {
    expect(currentExpected(card('2026-12-03T10:00:00Z', '2026-12-06T10:00:00Z', null))).toBe('2026-12-06T10:00:00Z');
    expect(currentExpected(card('2026-12-03T10:00:00Z', null, null))).toBe('2026-12-03T10:00:00Z');
  });

  it('is due or overdue before delivery', () => {
    expect(deliveryInfo(card('2026-12-06T10:00:00Z', null, null), now).state).toBe('due');
    expect(deliveryInfo(card('2026-12-03T10:00:00Z', null, null), now)).toMatchObject({ state: 'overdue', vsCurrent: 2 * 24 * 60 + 120 });
    expect(deliveryInfo(card(null, null, null), now).state).toBe('not_set');
  });

  it('judges a delivery against the revised promise, and still reports the slip from the original', () => {
    const d = deliveryInfo(card('2026-12-03T10:00:00Z', '2026-12-06T10:00:00Z', '2026-12-05T10:00:00Z'), now);
    expect(d.state).toBe('on_time');
    expect(d.vsCurrent).toBe(-24 * 60);
    expect(d.vsOriginal).toBe(2 * 24 * 60);
    expect(d.slipped).toBe(true);
  });

  it('is late when delivered after the current promise', () => {
    expect(deliveryInfo(card('2026-12-03T10:00:00Z', null, '2026-12-03T11:30:00Z'), now)).toMatchObject({ state: 'late', vsCurrent: 90, slipped: false });
  });
});
