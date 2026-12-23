import { describe, expect, it } from 'vitest';
import { PHASES, showReadiness, showSchedule, startFor, visibleTabs } from '../../src/lib/vehicleService/index.ts';
import type { JobCardBundle, JobCardPhase, JobCardStatus } from '../../src/lib/vehicleService/index.ts';

// KAN-219: a job card shows the work of its past and current phases only.
const bundle = (phase: JobCardPhase, status: JobCardStatus = 'open', extra: Partial<JobCardBundle> = {}) =>
  ({ card: { phase, status }, quotations: [], spares: [], labour: [], deviations: [], qualityChecks: [], ...extra }) as unknown as JobCardBundle;
const problem = { planned_start_at: null, spares_state: 'not_checked', outsourced: false } as const;

describe('job card sections by phase (KAN-219)', () => {
  it('adds each phase’s tabs to the earlier ones', () => {
    expect(visibleTabs(bundle('inspection'))).toEqual(['details', 'problems', 'inspection']);
    expect(visibleTabs(bundle('quotation'))).toEqual(['details', 'problems', 'inspection', 'quotation']);
    expect(visibleTabs(bundle('planning'))).toEqual(['details', 'problems', 'inspection', 'quotation', 'stages']);
    expect(visibleTabs(bundle('scheduled'))).toEqual(['details', 'problems', 'inspection', 'quotation', 'stages']);
    expect(visibleTabs(bundle('in_service'))).toEqual(['details', 'problems', 'inspection', 'quotation', 'stages', 'quality', 'time', 'charges']);
  });

  it('shows everything on completed and closed cards, quality only when checked', () => {
    expect(visibleTabs(bundle('in_service', 'completed'))).toEqual(['details', 'problems', 'inspection', 'quotation', 'stages', 'time', 'charges']);
    expect(visibleTabs(bundle('in_service', 'closed', { qualityChecks: [{ passed: true }] } as never))).toContain('quality');
  });

  it('keeps a tab that already holds records, e.g. after moving back a phase', () => {
    const tabs = visibleTabs(bundle('inspection', 'open', { quotations: [{}], spares: [{}], deviations: [{}] } as never));
    expect(tabs).toEqual(['details', 'problems', 'inspection', 'quotation', 'time', 'charges']);
  });

  it('hides Quotation when the service type does not use it', () => {
    const phases: JobCardPhase[] = ['inspection', 'planning', 'scheduled', 'in_service'];
    expect(visibleTabs(bundle('planning'), phases)).toEqual(['details', 'problems', 'inspection', 'stages']);
  });

  it('Planning opens the Schedule panel, Scheduled the Readiness panel', () => {
    expect(showSchedule(bundle('quotation').card, problem)).toBe(false);
    expect(showSchedule(bundle('planning').card, problem)).toBe(true);
    expect(showReadiness(bundle('planning').card, problem)).toBe(false);
    expect(showReadiness(bundle('scheduled').card, problem)).toBe(true);
    // recorded earlier: stays visible
    expect(showSchedule(bundle('quotation').card, { planned_start_at: '2026-12-23T04:00:00Z' })).toBe(true);
    expect(showReadiness(bundle('planning').card, { spares_state: 'ordered', outsourced: false })).toBe(true);
  });

  it('a skipped phase moves its sections to the type’s phase before it', () => {
    const noScheduled: JobCardPhase[] = ['inspection', 'quotation', 'planning', 'in_service'];
    expect(startFor('scheduled', noScheduled)).toBe('planning');
    expect(showReadiness(bundle('planning').card, problem, noScheduled)).toBe(true);
    const onlyInspectAndService: JobCardPhase[] = ['inspection', 'in_service'];
    expect(startFor('planning', onlyInspectAndService)).toBe('inspection');
    expect(startFor('in_service', PHASES)).toBe('in_service');
  });
});
