import { describe, expect, it } from 'vitest';
import { cardMeasure, formatShare, measuresByWeek, median, summarizeMeasures, unionMinutes, weekStart } from '../../src/lib/vehicleService/index.ts';
import type { JobCard, PhaseLogEntry, StageLog } from '../../src/lib/vehicleService/index.ts';

const at = (hhmm: string, day = '2026-12-07') => `${day}T${hhmm}:00Z`;
const card = (over: Partial<JobCard> = {}): JobCard =>
  ({
    id: 'jc',
    job_card_no: 'VS-1',
    status: 'completed',
    received_at: at('08:00'),
    expected_delivery_at: at('16:00'),
    revised_delivery_at: null,
    delivered_at: at('14:00'),
    ...over,
  }) as JobCard;
const log = (from: string, to: string | null): StageLog =>
  ({ id: from, job_card_id: 'jc', stage_id: 's', problem_id: null, technician_id: null, started_at: at(from), ended_at: to ? at(to) : null, notes: null }) as StageLog;
const visit = (phase: PhaseLogEntry['phase'], from: string, to: string | null): PhaseLogEntry => ({ id: phase + from, job_card_id: 'jc', phase, entered_at: at(from), left_at: to ? at(to) : null });

describe('union of intervals', () => {
  it('counts overlaps once and clips to the window', () => {
    const t = (h: number) => Date.UTC(2026, 11, 7, h);
    expect(unionMinutes([[t(9), t(11)], [t(10), t(12)], [t(13), t(14)]], t(8), t(20))).toBe(240);
    expect(unionMinutes([[t(7), t(9)]], t(8), t(20))).toBe(60);
    expect(unionMinutes([], t(8), t(20))).toBe(0);
  });
});

describe('card measure', () => {
  it('splits lead time into work (overlaps once) and waiting', () => {
    const m = cardMeasure({ card: card(), stageLogs: [log('09:00', '10:00'), log('09:30', '11:00'), log('12:00', '12:30')], phaseLog: [] });
    expect(m).toMatchObject({ leadMinutes: 360, workMinutes: 150, waitingMinutes: 210, vsOriginal: -120, onTimeOriginal: true, onTimeLatest: true, moved: false });
  });
  it('counts a stage still running at delivery up to delivery', () => {
    expect(cardMeasure({ card: card(), stageLogs: [log('13:00', null)], phaseLog: [] }).workMinutes).toBe(60);
  });
  it('is late against the original promise but on time against a later revised one', () => {
    const m = cardMeasure({ card: card({ expected_delivery_at: at('12:00'), revised_delivery_at: at('15:00') }), stageLogs: [], phaseLog: [] });
    expect(m).toMatchObject({ vsOriginal: 120, vsLatest: -60, onTimeOriginal: false, onTimeLatest: true, moved: true });
  });
  it('has no on-time result without a promise', () => {
    expect(cardMeasure({ card: card({ expected_delivery_at: null }), stageLogs: [], phaseLog: [] })).toMatchObject({ onTimeOriginal: null, onTimeLatest: null });
  });
  it('adds up time per phase, open visits ending at delivery', () => {
    const m = cardMeasure({ card: card(), stageLogs: [], phaseLog: [visit('inspection', '08:00', '09:00'), visit('in_service', '09:00', '11:00'), visit('in_service', '12:00', null)] });
    expect(m.phaseMinutes).toEqual({ inspection: 60, in_service: 240 });
  });
});

describe('informed in time', () => {
  it('counts slipped cards where the customer was reached before the original promise', () => {
    const late = (contacts: Array<{ contacted_at: string; reached: boolean }>) =>
      cardMeasure({ card: card({ expected_delivery_at: at('12:00') }), stageLogs: [], phaseLog: [], contacts });
    expect(late([{ contacted_at: at('11:00'), reached: true }])).toMatchObject({ slipped: true, informedInTime: true });
    expect(late([{ contacted_at: at('11:00'), reached: false }]).informedInTime).toBe(false);
    expect(late([{ contacted_at: at('13:00'), reached: true }]).informedInTime).toBe(false);
    expect(cardMeasure({ card: card(), stageLogs: [], phaseLog: [] })).toMatchObject({ slipped: false, informedInTime: null });
    const s = summarizeMeasures([late([{ contacted_at: at('11:00'), reached: true }]), late([]), cardMeasure({ card: card(), stageLogs: [], phaseLog: [] })]);
    expect(s).toMatchObject({ slipped: 2, informedInTime: 0.5 });
  });
});

describe('summary', () => {
  const a = cardMeasure({ card: card(), stageLogs: [log('09:00', '11:00')], phaseLog: [visit('inspection', '08:00', '10:00')] }); // lead 360, work 120, on time
  const b = cardMeasure({ card: card({ id: 'b', expected_delivery_at: at('12:00'), revised_delivery_at: at('15:00') }), stageLogs: [], phaseLog: [] }); // lead 360, late vs original
  const c = cardMeasure({ card: card({ id: 'c', expected_delivery_at: null, delivered_at: at('20:00') }), stageLogs: [], phaseLog: [] }); // lead 720, no promise
  it('rates on time over cards with a promise and work over all lead time', () => {
    const s = summarizeMeasures([a, b, c]);
    expect(s).toMatchObject({ delivered: 3, withPromise: 2, onTimeOriginal: 0.5, onTimeLatest: 1, moved: 0.5, avgLeadMinutes: 480, medianLeadMinutes: 360, avgWorkMinutes: 40, avgWaitingMinutes: 440 });
    expect(s.workShare).toBeCloseTo(120 / 1440);
    expect(s.avgPhaseMinutes.inspection).toBe(40);
    expect(s.avgPhaseMinutes.quotation).toBe(0);
  });
  it('is empty-safe', () => {
    expect(summarizeMeasures([])).toMatchObject({ delivered: 0, onTimeOriginal: null, avgLeadMinutes: null, workShare: null });
  });
  it('groups by delivery week (Monday start)', () => {
    const later = cardMeasure({ card: card({ id: 'd', received_at: at('08:00', '2026-12-14'), delivered_at: at('10:00', '2026-12-14') }), stageLogs: [], phaseLog: [] });
    expect(measuresByWeek([later, a, b]).map((w) => [w.week, w.summary.delivered])).toEqual([
      [weekStart(at('14:00')), 2],
      [weekStart(at('10:00', '2026-12-14')), 1],
    ]);
  });
  it('has small helpers', () => {
    expect(median([5, 1, 3, 2])).toBe(2.5);
    expect(formatShare(0.456)).toBe('46%');
    expect(formatShare(null)).toBe('—');
  });
});
