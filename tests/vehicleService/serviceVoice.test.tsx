import { describe, expect, it } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import VoiceInput from '../../src/components/VoiceInput.tsx';
import { jobCardInputError } from '../../src/components/vehicleService/JobCards.tsx';
import type { JobCardInput, ServiceType } from '../../src/lib/vehicleService/index.ts';

// KAN-218: voice typing on service data entry.
describe('service voice typing (KAN-218)', () => {
  const base = {
    customer_name: 'Ravi',
    received_at: '2026-12-22T04:00:00.000Z',
    expected_delivery_at: '2026-12-22T10:00:00.000Z',
  } as unknown as JobCardInput;
  const type = { id: 't' } as unknown as ServiceType;

  it('refuses Tamil letters in the customer name, allows them in notes', () => {
    expect(jobCardInputError(base, type)).toBeNull();
    expect(jobCardInputError({ ...base, customer_name: 'ரவி' }, type)).toMatch(/English letters/);
    expect(jobCardInputError({ ...base, notes: 'பேட்டரி drains overnight' } as JobCardInput, type)).toBeNull();
  });

  it('renders a textarea when multiline and no mic when locked', () => {
    const multi = renderToStaticMarkup(<VoiceInput multiline rows={4} value="x" onValueChange={() => {}} />);
    expect(multi).toContain('<textarea');
    expect(multi).toContain('rows="4"');
    const locked = renderToStaticMarkup(<VoiceInput disabled value="x" onValueChange={() => {}} />);
    expect(locked).not.toContain('Speak to type');
    expect(locked).toContain('disabled');
  });
});
