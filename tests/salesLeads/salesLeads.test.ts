import { describe, expect, it } from 'vitest';
import { cleanLead, leadProblem, matchesLead, normalizePhone, planUpload, priceList, priceListFileName, rs } from '../../src/lib/salesLeads/index.ts';
import type { Enquiry } from '../../src/lib/salesLeads/enquiry.ts';
import { priceListPdf } from '../../src/lib/salesLeads/pdf.ts';
import { rateMap } from '../../src/lib/priceCalculator/index.ts';
import type { Pack, Rate } from '../../src/lib/priceCalculator/index.ts';

const pack = (id: string, chemistry: 'LFP' | 'NMC', voltage_v: number, capacity_ah: number, active = true): Pack => ({ id, chemistry, voltage_v, capacity_ah, active });
const packs: Pack[] = [pack('p1', 'LFP', 48, 30), pack('p2', 'NMC', 60, 24), pack('p3', 'LFP', 48, 24), pack('p4', 'LFP', 72, 40, false)];
const rates: Rate[] = [
  { chemistry: 'LFP', rate_per_wh: 11.9, gst_pct: 18, updated_at: '' },
  { chemistry: 'NMC', rate_per_wh: 12.9, gst_pct: 18, updated_at: '' },
];

describe('phone', () => {
  it('keeps digits and a leading +', () => {
    expect(normalizePhone('98765 43210')).toBe('9876543210');
    expect(normalizePhone('+91 98765-43210')).toBe('+919876543210');
    expect(normalizePhone('0091 9876543210')).toBe('+919876543210');
    expect(normalizePhone('(044) 2345 6789')).toBe('04423456789');
  });
  it('refuses what is not a phone number', () => {
    expect(normalizePhone('12345')).toBeNull();
    expect(normalizePhone('98765abc10')).toBeNull();
    expect(normalizePhone('')).toBeNull();
    expect(normalizePhone('1234567890123456')).toBeNull();
  });
});

const NO_MAP = { latitude: null, longitude: null, map_link: null };

describe('lead input', () => {
  const B: Enquiry[] = ['battery'];
  it('needs a name, a phone and a location; company and map are optional', () => {
    expect(leadProblem({ name: 'Sri Balaji EV', phone: '9876543210', location: 'Madurai', enquiry_for: B })).toBeNull();
    expect(leadProblem({ name: '  ', phone: '9876543210', location: 'Madurai', enquiry_for: B })).toBe('Type the name.');
    expect(leadProblem({ name: 'A', phone: '98', location: 'Madurai', enquiry_for: B })).toMatch(/phone number/);
    expect(leadProblem({ name: 'A', phone: '9876543210', location: '  ', enquiry_for: B })).toBe('Type the location (town or area).');
    expect(leadProblem({ name: 'A', phone: '9876543210', location: 'x'.repeat(201), enquiry_for: B })).toMatch(/location/);
    expect(leadProblem({ name: 'A', phone: '9876543210', location: 'X', company: 'c'.repeat(121), enquiry_for: B })).toMatch(/company/);
    expect(leadProblem({ name: 'A', phone: '9876543210', location: 'X', map: 'near the bus stand', enquiry_for: B })).toMatch(/^Map location/);
    // KAN-258: at least one kind ticked; note up to 500 letters
    expect(leadProblem({ name: 'A', phone: '9876543210', location: 'X', enquiry_for: [] })).toMatch(/^Tick what the lead asks for/);
    expect(leadProblem({ name: 'A', phone: '9876543210', location: 'X', enquiry_for: B, enquiry_note: 'n'.repeat(501) })).toMatch(/enquiry note/);
  });
  it('cleans before saving', () => {
    expect(cleanLead({ name: ' Kumar Motors ', phone: '+91 98123 45678', location: ' Trichy ', company: ' ', enquiry_for: ['vehicle_service', 'battery'], enquiry_note: ' ' })).toEqual({
      name: 'Kumar Motors',
      phone: '+919812345678',
      location: 'Trichy',
      company: null,
      ...NO_MAP,
      enquiry_for: ['battery', 'vehicle_service'],
      enquiry_note: null,
    });
  });
});

describe('map location', () => {
  it('reads coordinates and map links', async () => {
    const { parseMap, mapUrl, mapText } = await import('../../src/lib/salesLeads/index.ts');
    expect(parseMap('')).toEqual(NO_MAP);
    expect(parseMap(' 9.9252016, 78.1197754 ')).toEqual({ latitude: 9.925202, longitude: 78.119775, map_link: null });
    expect(parseMap('https://www.google.com/maps/place/Madurai/@9.9252,78.1198,13z')).toEqual({
      latitude: 9.9252,
      longitude: 78.1198,
      map_link: 'https://www.google.com/maps/place/Madurai/@9.9252,78.1198,13z',
    });
    expect(parseMap('https://maps.google.com/?q=9.9252%2C78.1198')).toMatchObject({ latitude: 9.9252, longitude: 78.1198 });
    expect(parseMap('https://maps.app.goo.gl/AbCd123')).toEqual({ latitude: null, longitude: null, map_link: 'https://maps.app.goo.gl/AbCd123' });
    expect(parseMap('https://example.com/%zz')).toMatchObject({ map_link: 'https://example.com/%zz' });
    expect(parseMap('99, 78')).toBeUndefined();
    expect(parseMap('javascript:alert(1)')).toBeUndefined();
    expect(mapUrl({ latitude: 9.9252, longitude: 78.1198, map_link: null })).toBe('https://www.google.com/maps/search/?api=1&query=9.9252,78.1198');
    expect(mapUrl({ latitude: null, longitude: null, map_link: 'https://maps.app.goo.gl/x' })).toBe('https://maps.app.goo.gl/x');
    expect(mapUrl(NO_MAP)).toBeNull();
    expect(mapText({ latitude: 9.9252, longitude: 78.1198, map_link: null })).toBe('9.9252, 78.1198');
  });
});

describe('upload', () => {
  it('reads Name / Mobile / City / Company / Map headers and skips phones already in my leads', () => {
    const rows = [
      ['Customer Name', 'Mobile No', 'City', 'Company', 'Google Map'],
      ['Sri Balaji', 9876543210, 'Madurai', 'Sri Balaji EV', '9.9252, 78.1198'],
      ['Kumar', '+91 98123 45678', 'Trichy', '', ''],
      ['', '', '', '', ''],
      ['Same again', '98765 43210', 'Trichy', '', ''],
      ['Old lead', '9000000001', 'Salem', '', ''],
      ['', '9000000002', 'Erode', '', ''],
      ['Bad phone', '12-34', 'Erode', '', ''],
      ['No place', '9000000003', '', '', ''],
    ];
    const plan = planUpload(rows, ['9000000001']);
    expect(plan.missingColumns).toEqual([]);
    expect(plan.add).toEqual([
      { row: 2, name: 'Sri Balaji', phone: '9876543210', location: 'Madurai', company: 'Sri Balaji EV', latitude: 9.9252, longitude: 78.1198, map_link: null, enquiry_for: ['battery'], enquiry_note: null },
      { row: 3, name: 'Kumar', phone: '+919812345678', location: 'Trichy', company: null, ...NO_MAP, enquiry_for: ['battery'], enquiry_note: null },
    ]);
    expect(plan.already.map((r) => r.row)).toEqual([5, 6]);
    expect(plan.problems.map((p) => p.row)).toEqual([7, 8, 9]);
    expect(plan.problems[0].text).toMatch(/^No name \(9000000002\): Type the name/);
    expect(plan.problems[2].text).toMatch(/location/);
  });
  it('reads an optional Enquiry for column (KAN-258)', () => {
    const plan = planUpload(
      [
        ['Name', 'Phone', 'Place', 'Enquiry for'],
        ['A', '9876543210', 'Erode', 'Service, battery'],
        ['B', '9876543211', 'Erode', 'XL conversion'],
        ['C', '9876543212', 'Erode', ''],
        ['D', '9876543213', 'Erode', 'Solar'],
      ],
      [],
    );
    expect(plan.add.map((r) => r.enquiry_for)).toEqual([['battery', 'vehicle_service'], ['conversion_xl'], ['battery']]);
    expect(plan.problems.map((p) => p.row)).toEqual([5]);
    expect(plan.problems[0].text).toMatch(/Enquiry for "Solar" is not understood/);
  });
  it('says which columns are missing', () => {
    expect(planUpload([['Name', 'Place']], []).missingColumns).toEqual(['Phone']);
    expect(planUpload([['Name', 'Phone']], []).missingColumns).toEqual(['Location']);
    expect(planUpload([], []).missingColumns).toEqual(['Name', 'Phone', 'Location']);
  });
  it('finds the header below empty rows', () => {
    const plan = planUpload([[], ['', ''], ['name', 'phone', 'place'], ['A', '9876543210', 'Erode']], []);
    expect(plan.add).toEqual([{ row: 4, name: 'A', phone: '9876543210', location: 'Erode', company: null, ...NO_MAP, enquiry_for: ['battery'], enquiry_note: null }]);
  });
});

describe('price list', () => {
  it('prices one of each chosen pack from the price per Wh, with GST', () => {
    const list = priceList(['p2', 'p1'], packs, rateMap(rates));
    expect(list.lines.map((l) => [l.pack.id, l.price, l.gst, l.withGst])).toEqual([
      ['p1', 17136, 3084.48, 20220.48],
      ['p2', 18576, 3343.68, 21919.68],
    ]);
    expect(list.left).toEqual([]);
  });
  it('leaves out hidden packs and chemistries without a price', () => {
    const list = priceList(['p1', 'p2', 'p4'], packs, rateMap([rates[0]]));
    expect(list.lines.map((l) => l.pack.id)).toEqual(['p1']);
    expect(list.left.map((x) => [x.pack.id, x.why])).toEqual([
      ['p4', 'no longer offered'],
      ['p2', 'no NMC price yet'],
    ]);
  });
  it('names the file after the lead and the date', () => {
    expect(priceListFileName('Sri Balaji EV / Madurai', new Date(2026, 11, 15))).toBe('Price list - Sri Balaji EV Madurai - 15 Dec 2026.pdf');
    expect(priceListFileName('  ', new Date(2026, 11, 15))).toBe('Price list - Lead - 15 Dec 2026.pdf');
    expect(rs(20220.48)).toBe('Rs. 20,220.48');
  });
  it('makes a PDF (without the logo file in tests: writes "Genie")', async () => {
    const { newPriceList, pdfInput } = await import('../../src/lib/salesLeads/index.ts');
    const list = priceList(['p1', 'p2', 'p3'], packs, rateMap(rates));
    const lead = { id: 'l1', name: 'Sri Balaji', company: 'Sri Balaji EV', phone: '9876543210', location: 'Madurai' };
    const blob = await priceListPdf(pdfInput(newPriceList(lead, list.lines, 'Anu', new Date(2026, 11, 15), 'shared')));
    const head = new TextDecoder().decode(new Uint8Array(await blob.arrayBuffer()).slice(0, 5));
    expect(head).toBe('%PDF-');
    expect(blob.size).toBeGreaterThan(2000);
  });
});

describe('price lists sent (KAN-143)', () => {
  it('records the lead and each battery as sent, valid for 7 days', async () => {
    const { newPriceList } = await import('../../src/lib/salesLeads/index.ts');
    const list = priceList(['p1'], packs, rateMap(rates));
    const row = newPriceList({ id: 'l1', name: 'Ravi', company: null, phone: '9000000101', location: 'Madurai' }, list.lines, 'Anu', new Date(2026, 11, 28, 18, 30), 'downloaded');
    expect(row).toEqual({
      lead_id: 'l1',
      made_by_name: 'Anu',
      list_date: '2026-12-28',
      valid_until: '2027-01-04',
      sent_how: 'downloaded',
      resent_from: null,
      lead_name: 'Ravi',
      lead_company: null,
      lead_phone: '9000000101',
      lead_location: 'Madurai',
      lines: [
        { label: 'LFP 48 V 30 Ah', chemistry: 'LFP', voltage_v: 48, capacity_ah: 30, wh: 1440, rate_per_wh: 11.9, price: 17136, gst_pct: 18, gst: 3084.48, with_gst: 20220.48, pack_id: 'p1', quantity: 1, amount: 17136, amount_gst: 3084.48, amount_with_gst: 20220.48 },
      ],
      warranty_id: null,
      warranty_name: null,
      warranty_months: null,
      warranty_terms: null,
      value_excl_gst: 17136,
      value_with_gst: 20220.48,
      kwh: 1.44,
    });
  });
  it('sends an old one again as it was, and knows when it has expired', async () => {
    const { isExpired, newPriceList, pdfInput, resend } = await import('../../src/lib/salesLeads/index.ts');
    const first = { ...newPriceList({ id: 'l1', name: 'Ravi', phone: '9000000101', location: 'Madurai' }, priceList(['p1'], packs, rateMap(rates)).lines, 'Anu', new Date(2026, 11, 15), 'shared'), id: 'pl1', made_by: 'u1', made_at: '2026-12-15T06:00:00Z' };
    const again = resend(first, 'Bala', 'downloaded');
    expect(again).toMatchObject({ resent_from: 'pl1', list_date: '2026-12-15', valid_until: '2026-12-22', made_by_name: 'Bala', sent_how: 'downloaded', lines: first.lines });
    expect(pdfInput(again).validUntil).toEqual(new Date(2026, 11, 22));
    expect(isExpired(first, new Date(2026, 11, 22, 23, 0))).toBe(false);
    expect(isExpired(first, new Date(2026, 11, 23, 0, 30))).toBe(true);
  });
});

describe('search', () => {
  it('finds by name, company, location or phone digits', () => {
    const lead = { name: 'Sri Balaji EV', phone: '+919876543210', location: 'Madurai', company: 'Balaji Group' };
    expect(matchesLead(lead, 'group')).toBe(true);
    expect(matchesLead(lead, 'balaji')).toBe(true);
    expect(matchesLead(lead, 'madu')).toBe(true);
    expect(matchesLead(lead, '98765 4')).toBe(true);
    expect(matchesLead(lead, 'salem')).toBe(false);
    expect(matchesLead(lead, '')).toBe(true);
  });
});

describe('assign (admin)', () => {
  it('moves leads, skipping ones already theirs and phones they already have', async () => {
    const { assignPlan } = await import('../../src/lib/salesLeads/index.ts');
    const leads = [
      { id: 'a', owner_id: 'anu', phone: '9000000001', name: 'A' },
      { id: 'b', owner_id: 'anu', phone: '9000000002', name: 'B' },
      { id: 'c', owner_id: 'bala', phone: '9000000002', name: 'C' },
      { id: 'd', owner_id: 'bala', phone: '9000000003', name: 'D' },
      { id: 'e', owner_id: 'admin', phone: '9000000003', name: 'E' },
    ];
    expect(assignPlan(['a', 'b', 'c', 'x'], 'bala', leads)).toEqual({ move: ['a'], clash: ['B'], already: 1 });
    expect(assignPlan(['d', 'e'], 'anu', leads)).toEqual({ move: ['d'], clash: ['E'], already: 0 });
  });
});

describe('KAN-232 / KAN-233: warranty, quantities and orders from a price list', () => {
  const w3 = { id: 'w3', name: '3 years', months: 36, terms: 'Cells replaced within 3 years.' };
  it('prices the quantities and adds them up', () => {
    const list = priceList(['p1', 'p2'], packs, rateMap(rates), { p1: 3, p2: 0 });
    expect(list.lines.map((l) => [l.pack.id, l.quantity, l.amount, l.amountGst, l.amountWithGst])).toEqual([
      ['p1', 3, 51408, 9253.44, 60661.44],
      ['p2', 1, 18576, 3343.68, 21919.68],
    ]);
    expect([list.amount, list.gst, list.withGst, list.kwh]).toEqual([69984, 12597.12, 82581.12, 5.76]);
  });
  it('says which warranty has no price', () => {
    expect(priceList(['p2'], packs, rateMap([rates[0]]), {}, '3 years').left.map((x) => x.why)).toEqual(['no NMC price for 3 years yet']);
    // KAN-272: p1 is hidden for this warranty only
    const part = priceList(['p1', 'p2'], packs, rateMap(rates), {}, '5 years', ['p1']);
    expect(part.left.map((x) => x.why)).toEqual(['not sold with 5 years']);
    expect(part.lines.map((l) => l.pack.id)).toEqual(['p2']);
  });
  it('starts the quantities from the lead needs, else 1', async () => {
    const { startQuantities } = await import('../../src/lib/salesLeads/index.ts');
    expect(startQuantities({ pack_ids: ['p1', 'p2'], needs: [{ pack_id: 'p1', quantity: 20 }, { pack_id: 'p1', quantity: 5 }, { pack_id: null, quantity: 9 }] })).toEqual({ p1: 25, p2: 1 });
  });
  it('keeps the warranty and value with the price list, also when sent again, and prints them', async () => {
    const { newPriceList, pdfInput, resend } = await import('../../src/lib/salesLeads/index.ts');
    const list = priceList(['p1'], packs, rateMap(rates), { p1: 2 });
    const row = newPriceList({ id: 'l1', name: 'Ravi', phone: '9000000101', location: 'Madurai' }, list.lines, 'Anu', new Date(2026, 11, 15), 'shared', w3);
    expect(row).toMatchObject({ warranty_id: 'w3', warranty_name: '3 years', warranty_months: 36, value_excl_gst: 34272, value_with_gst: 40440.96, kwh: 2.88 });
    const again = resend({ ...row, id: 'pl1', made_by: 'u1', made_at: '2026-12-15T06:00:00Z' }, 'Bala', 'downloaded');
    expect(again).toMatchObject({ warranty_name: '3 years', value_excl_gst: 34272, resent_from: 'pl1' });
    const input = pdfInput(row);
    expect(input.warranty).toEqual({ name: '3 years', months: 36, terms: 'Cells replaced within 3 years.' });
    expect(input.totals).toEqual({ amount: 34272, gst: 6168.96, withGst: 40440.96, kwh: 2.88 });
    const blob = await priceListPdf(input);
    expect(blob.size).toBeGreaterThan(2000);
  });
  it('a price list without quantities (before KAN-233) has no totals', async () => {
    const { sentTotals } = await import('../../src/lib/salesLeads/index.ts');
    expect(sentTotals([{ label: 'x', chemistry: 'LFP', voltage_v: 48, capacity_ah: 30, wh: 1440, rate_per_wh: 11.9, price: 17136, gst_pct: 18, gst: 1, with_gst: 2 }])).toBeNull();
  });
  it('becomes an order only once, while valid, with quantities; a re-send counts as the first', async () => {
    const { newPriceList, orderBlock, orderLinesOf, quoteIdOf, resend } = await import('../../src/lib/salesLeads/index.ts');
    const list = priceList(['p1'], packs, rateMap(rates), { p1: 2 });
    const first = { ...newPriceList({ id: 'l1', name: 'Ravi', phone: '9', location: 'M' }, list.lines, 'Anu', new Date(2026, 11, 15), 'shared', w3), id: 'pl1', made_by: 'u1', made_at: 'x' };
    const again = { ...resend(first, 'Anu', 'shared'), id: 'pl2', made_by: 'u1', made_at: 'y' };
    expect(orderBlock(first, new Date(2026, 11, 20), new Set())).toBeNull();
    expect(orderBlock(first, new Date(2026, 11, 23), new Set())).toMatch(/Expired/);
    expect(orderBlock(again, new Date(2026, 11, 20), new Set(['pl1']))).toBe('Order placed');
    expect(quoteIdOf(again)).toBe('pl1');
    expect(orderLinesOf(first)).toEqual([{ pack_id: 'p1', quantity: 2 }]);
    const old = { ...first, lines: first.lines.map(({ quantity, amount, amount_gst, amount_with_gst, pack_id, ...l }) => l) };
    expect(orderBlock(old, new Date(2026, 11, 20), new Set())).toMatch(/No quantities/);
  });
});
