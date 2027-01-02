import { describe, expect, it } from 'vitest';
import type { DealerBattery, FollowUp, Sale, SoldBattery } from '../../src/lib/dealers/index.ts';
import { EMPTY_BUYER, buyerProblem, cardNeeded, dealerSummaries, dueNow, dueText, findBatteries, fullPhone, isBehind, loadedUnsold, monthsValue, openProblem, saleProblem, serialList, warrantyNow, warrantyText, whatsAppLink } from '../../src/lib/dealers/index.ts';
import { READ_FUNCTIONS } from '../../src/lib/supabaseRoute.ts';

const today = '2027-01-10';
const buyer = { name: 'Ravi', phone: '90000 00001', address: 'Salem', vehicle: '' };
const contact = (result: FollowUp['result'], note: string | null = null): FollowUp => ({ on: today, how: 'call', result, note });
const sold = (id: string, next: string | null, over: Partial<Sale> = {}, dealer = 'A'): SoldBattery => ({
  id, serial: `GN-${id}`, chemistry: 'LFP', voltage_v: 60.8, capacity_ah: 30, dealer_id: dealer, dealer_name: `Dealer ${dealer}`, received_on: '2026-09-01', warranty_months: 36, replacement_months: 24, loaded_on: null,
  sale: { id: `s${id}`, name: 'Ravi', phone: '9000000001', address: 'Salem', vehicle: null, sold_on: '2026-10-01', warranty_until: '2029-09-30', replacement_until: '2028-09-30', card_path: 'x', next_follow_up: next, contacts: [], ...over },
});
const stock = (id: string): DealerBattery => ({ ...sold(id, null), sale: null });

describe('dealers', () => {
  it('asks for name, a real mobile number, address, date and card', () => {
    expect(buyerProblem(EMPTY_BUYER)).toMatch(/name/);
    expect(buyerProblem({ ...buyer, phone: '12345' })).toMatch(/mobile/);
    expect(buyerProblem({ ...buyer, address: ' ' })).toMatch(/address/);
    expect(buyerProblem(buyer)).toBeNull();
    expect(saleProblem(buyer, '2027-01-11', true, stock('1'), today)).toMatch(/date/);
    expect(saleProblem(buyer, '2026-08-31', true, stock('1'), today)).toMatch(/date/);
    expect(saleProblem(buyer, today, false, stock('1'), today)).toMatch(/warranty card/);
    expect(saleProblem(buyer, today, true, stock('1'), today)).toBeNull();
  });
  it('an older battery: an earlier sale may be without the card, a new one not', () => {
    const old: DealerBattery = { ...stock('1'), received_on: null, loaded_on: '2027-01-05' };
    expect(saleProblem(buyer, '2025-03-01', false, old, today)).toBeNull();
    expect(saleProblem(buyer, '2027-01-05', false, old, today)).toMatch(/warranty card/);
    expect(saleProblem(buyer, '2027-01-11', true, old, today)).toMatch(/today or earlier/);
    expect(cardNeeded(stock('1'), '2026-12-01')).toBe(true);
    expect(loadedUnsold([old, stock('2'), { ...old, id: '3', loaded_on: '2027-01-08' }, { ...sold('4', null), loaded_on: '2027-01-01' }]).map((b) => b.id)).toEqual(['3', '1']);
  });
  it('reads typed serial numbers and months', () => {
    expect(serialList(' GN-1\n\ngn-1, GN-2 ;GN-3')).toEqual(['GN-1', 'GN-2', 'GN-3']);
    expect([monthsValue('36'), monthsValue('0'), monthsValue('241'), monthsValue('3 years'), monthsValue('')]).toEqual([36, 0, null, null, null]);
  });
  it('lists follow-ups due within a week, the longest waiting first', () => {
    const list = [sold('1', '2027-01-17'), sold('2', '2027-01-18'), sold('3', '2026-12-30'), sold('4', null), stock('5')];
    expect(dueNow(list, today).map((b) => b.id)).toEqual(['3', '1']);
    expect([dueText('2027-01-10', today), dueText('2027-01-09', today), dueText('2027-01-12', today)]).toEqual(['Due today', '1 day late', 'Due in 2 days']);
  });
  it('a dealer is behind when more than a week late', () => {
    expect(isBehind(sold('1', '2027-01-03'), today)).toBe(false);
    expect(isBehind(sold('1', '2027-01-02'), today)).toBe(true);
    expect(dealerSummaries([sold('1', '2027-01-05'), stock('2'), sold('3', '2026-12-01', { contacts: [contact('problem', 'x')] }, 'B')], today)).toEqual([
      { id: 'B', name: 'Dealer B', inShop: 0, sold: 1, due: 1, behind: 1, problems: 1 },
      { id: 'A', name: 'Dealer A', inShop: 1, sold: 1, due: 1, behind: 0, problems: 0 },
    ]);
  });
  it('a problem stays open until the customer says all is well', () => {
    expect(openProblem(sold('1', null, { contacts: [contact('no_answer'), contact('problem', 'Range')] }))?.note).toBe('Range');
    expect(openProblem(sold('1', null, { contacts: [contact('ok'), contact('problem', 'Range')] }))).toBeNull();
  });
  it('opens WhatsApp with the Indian number and the message', () => {
    expect([fullPhone('90000 00001'), fullPhone('+91 90000 00001'), fullPhone('09000000001')]).toEqual(Array(3).fill('919000000001'));
    const link = decodeURIComponent(whatsAppLink(sold('1', today)));
    expect(link).toMatch(/^https:\/\/wa\.me\/919000000001\?text=Hello Ravi, this is Dealer A\./);
    expect(link).toContain('30 Sept 2029');
  });
  it('finds by serial, customer and mobile with spaces', () => {
    const list = [sold('1', null), stock('2')];
    expect(findBatteries(list, 'gn-2').map((b) => b.id)).toEqual(['2']);
    expect(findBatteries(list, '90000 00001').map((b) => b.id)).toEqual(['1']);
  });
  it('reads are retried, changes are not', () => {
    expect(READ_FUNCTIONS).toEqual(expect.arrayContaining(['dl_batteries', 'dl_can', 'dl_login_list']));
    expect(READ_FUNCTIONS).not.toContain('dl_register_sale');
  });
  it('shows the two parts of the warranty', () => {
    expect([warrantyText(36, 24), warrantyText(12, 0), warrantyText(12, 12)]).toEqual(['36 months: 24 months replacement, then 12 months service', '12 months service', '12 months replacement']);
    const s = sold('1', null).sale;
    expect(warrantyNow(s, today)).toBe('replacement until 30 Sept 2028, then service until 30 Sept 2029');
    expect(warrantyNow(s, '2028-10-01')).toBe('service warranty until 30 Sept 2029');
    expect(warrantyNow(s, '2029-10-01')).toBe('warranty ended 30 Sept 2029');
  });
});
