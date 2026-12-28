import { describe, expect, it } from 'vitest';
import { countByEnquiry, enquiriesOf, enquiryText, toggleEnquiry } from '../../src/lib/salesLeads/enquiry.ts';

describe('what a lead asks for (KAN-258)', () => {
  it('older leads without the field are battery leads', () => {
    expect(enquiriesOf({})).toEqual(['battery']);
    expect(enquiriesOf({ enquiry_for: [] })).toEqual(['battery']);
    expect(enquiriesOf({ enquiry_for: ['vehicle_service'] })).toEqual(['vehicle_service']);
  });
  it('ticks and unticks in a fixed order', () => {
    expect(toggleEnquiry(['vehicle_service'], 'battery')).toEqual(['battery', 'vehicle_service']);
    expect(toggleEnquiry(['battery', 'vehicle_service'], 'battery')).toEqual(['vehicle_service']);
    expect(enquiryText(['new_vehicle', 'conversion_xl'])).toBe('Conversion – XL, New vehicle');
  });
  it('counts a lead under every kind it asks for', () => {
    const counts = countByEnquiry([{ enquiry_for: ['battery'] }, { enquiry_for: ['battery', 'conversion_bike'] }, {}]);
    expect(Object.fromEntries(counts.map((c) => [c.id, c.count]))).toEqual({ battery: 3, conversion_xl: 0, conversion_scooter: 0, conversion_bike: 1, new_vehicle: 0, vehicle_service: 0 });
  });
});
