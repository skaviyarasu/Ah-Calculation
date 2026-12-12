import { describe, expect, it } from 'vitest';
import { matchesSpare, priceListFor, quoteVsActual, spareWithGst, sparesLimitState, sparesUsed, standardLines } from '../../src/lib/vehicleService/index.ts';
import type { ComponentSpare, JobCardBundle, Problem, Quotation, Spare } from '../../src/lib/vehicleService/index.ts';

const item = (id: string, over: Partial<ComponentSpare> = {}): ComponentSpare => ({
  id,
  service_type_id: 'es',
  unit_kind: 'charger',
  description: id,
  part_no: null,
  unit_price: 100,
  gst_pct: 18,
  active: true,
  ...over,
});
const spare = (over: Partial<Spare> = {}): Spare => ({
  id: 's',
  job_card_id: 'jc',
  problem_id: 'p1',
  description: 'MOSFET',
  part_no: null,
  quantity: 2,
  unit_price: 100,
  gst_pct: 18,
  item_id: null,
  location_id: null,
  inventory_transaction_id: null,
  price_list_id: 'cs1',
  ...over,
});

describe('spares picked at repair (KAN-123)', () => {
  it('offers the active price list of the service type for the unit’s component or for all, by name', () => {
    const list = [
      item('Zener diode'),
      item('Bridge rectifier'),
      item('Hall sensor', { unit_kind: 'motor' }),
      item('Fuse', { unit_kind: null }),
      item('Old relay', { active: false }),
      item('Brake pad', { service_type_id: 'vs', unit_kind: null }),
    ];
    expect(priceListFor(list, 'es', 'charger').map((s) => s.id)).toEqual(['Bridge rectifier', 'Fuse', 'Zener diode']);
    expect(priceListFor(list, 'es', 'motor').map((s) => s.id)).toEqual(['Fuse', 'Hall sensor']);
  });

  it('adds GST per line like the database and counts every spare on the card against the limit', () => {
    expect(spareWithGst({ quantity: 2, unit_price: 100, gst_pct: 18 })).toBe(236);
    expect(sparesUsed([spare(), spare({ quantity: 1, unit_price: 20 })])).toBe(259.6);
    expect(sparesLimitState(300, [spare(), spare({ quantity: 1, unit_price: 20 })])).toEqual({ limit: 300, used: 259.6, left: 40.4, over: false });
    expect(sparesLimitState(200, [spare()])).toMatchObject({ over: true, left: 0 });
    expect(sparesLimitState(null, [spare()])).toEqual({ limit: null, used: 236, left: null, over: false });
  });

  it('finds a spare by name or part number', () => {
    expect(matchesSpare({ description: 'MOSFET IRF3205', part_no: 'IRF3205' }, 'mosfet')).toBe(true);
    expect(matchesSpare({ description: 'Bridge rectifier', part_no: 'KBPC2510' }, 'kbpc')).toBe(true);
    expect(matchesSpare({ description: 'Fuse', part_no: null }, 'relay')).toBe(false);
    expect(matchesSpare({ description: 'Fuse', part_no: null }, '  ')).toBe(true);
  });

  it('quotes only labour when spares are picked at repair', () => {
    const typeSpares = [{ id: 'x', problem_type_id: 'pt', description: 'Standard part', part_no: null, quantity: 1, unit_price: 500, gst_pct: 18, sort_order: 10 }];
    const lines = standardLines(
      { id: 'p1', job_card_id: 'jc', estimated_hours: 1, problem_type_id: 'pt' },
      { id: 'pt', name: 'No output', standard_hours: 1, labour_charge: 450 },
      typeSpares,
      { labour_rate: 500, labour_gst_pct: 18, spares_at_repair: true },
    );
    expect(lines.map((l) => [l.kind, l.quantity, l.unit_price])).toEqual([['labour', 1, 450]]);
  });

  it('leaves spares fitted from the price list out of quote vs actual', () => {
    const problem = { id: 'p1', approval: 'approved', approval_quotation_id: 'q1' } as Problem;
    const quotation = {
      id: 'q1',
      problems: [{ id: 'p1', description: 'No output' }],
      lines: [{ problem_id: 'p1', kind: 'labour', description: 'Labour', part_no: null, quantity: 1, unit_price: 450, gst_pct: 18, amount: 450, gst_amount: 81 }],
    } as unknown as Quotation;
    const bundle = {
      problems: [problem],
      quotations: [quotation],
      spares: [spare(), spare({ id: 's2', price_list_id: null, quantity: 1, unit_price: 50 })],
      labour: [{ id: 'l', job_card_id: 'jc', problem_id: 'p1', description: 'Labour', hours: 1, amount: 450, gst_pct: 18 }],
    } as unknown as Pick<JobCardBundle, 'problems' | 'quotations' | 'spares' | 'labour'>;
    const result = quoteVsActual(bundle, 10);
    expect(result.rows[0]).toMatchObject({ quoted: 531, actual: 590, over: true });
    expect(quoteVsActual({ ...bundle, spares: [spare()] }, 10).rows[0]).toMatchObject({ actual: 531, over: false });
  });
});
