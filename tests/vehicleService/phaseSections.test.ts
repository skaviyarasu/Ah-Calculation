import { describe, expect, it } from 'vitest';
import { PHASES, defaultView, jobCardViews, sectionsOf, startFor } from '../../src/lib/vehicleService/index.ts';
import type { JobCardBundle, JobCardPhase, JobCardStatus } from '../../src/lib/vehicleService/index.ts';

// KAN-240: the phases are the job card's tabs.
const bundle = (phase: JobCardPhase, status: JobCardStatus = 'open', extra: Partial<JobCardBundle> = {}) =>
  ({ card: { phase, status, delivered_at: null }, quotations: [], spares: [], labour: [], deviations: [], qualityChecks: [], ...extra }) as unknown as JobCardBundle;
const states = (b: JobCardBundle, phases?: JobCardPhase[]) => jobCardViews(b, phases).map((v) => `${v.id}:${v.state}`);

describe('job card phase tabs (KAN-240)', () => {
  it('lists Now, the phases (done / current / future), Quality & delivery, Charges and Info', () => {
    expect(states(bundle('quotation'))).toEqual([
      'now:open', 'inspection:done', 'quotation:current', 'planning:future', 'scheduled:future', 'in_service:future', 'quality:future', 'charges:future', 'info:open',
    ]);
    expect(states(bundle('in_service'))).toContain('quality:open');
    expect(states(bundle('in_service'))).toContain('charges:open');
  });

  it('a completed card has every phase done; records open Quality and Charges early', () => {
    expect(states(bundle('in_service', 'completed')).filter((s) => s.endsWith(':done'))).toHaveLength(5);
    const early = bundle('planning', 'open', { spares: [{}], qualityChecks: [{ passed: false }] } as never);
    expect(states(early)).toEqual(expect.arrayContaining(['quality:open', 'charges:open']));
  });

  it('shows only the service type’s phases', () => {
    expect(states(bundle('in_service'), ['inspection', 'in_service']).slice(1, 3)).toEqual(['inspection:done', 'in_service:current']);
  });

  it('puts each section in its phase; a skipped phase’s sections move to the phase before it', () => {
    expect(PHASES.map((p) => sectionsOf(p).join(','))).toEqual(['inspect', 'quote', 'schedule', 'readiness', 'work']);
    const noScheduled: JobCardPhase[] = ['inspection', 'quotation', 'planning', 'in_service'];
    expect(sectionsOf('planning', noScheduled)).toEqual(['schedule', 'readiness']);
    const short: JobCardPhase[] = ['inspection', 'in_service'];
    expect(sectionsOf('inspection', short)).toEqual(['inspect', 'schedule', 'readiness']);
    expect(sectionsOf('inspection', short, { quotations: [{}] } as never)).toEqual(['inspect', 'quote', 'schedule', 'readiness']);
    expect(startFor('in_service', PHASES)).toBe('in_service');
  });

  it('opens on Now for an andon call, the current phase while open, then delivery or charges', () => {
    expect(defaultView(bundle('planning'), { openAndon: 1, canDeliver: true })).toBe('now');
    expect(defaultView(bundle('planning'), { openAndon: 0, canDeliver: true })).toBe('planning');
    expect(defaultView(bundle('in_service', 'completed'), { openAndon: 0, canDeliver: true })).toBe('quality');
    expect(defaultView(bundle('in_service', 'completed'), { openAndon: 0, canDeliver: false })).toBe('charges');
    expect(defaultView(bundle('in_service', 'closed'), { openAndon: 0, canDeliver: true })).toBe('charges');
  });
});
