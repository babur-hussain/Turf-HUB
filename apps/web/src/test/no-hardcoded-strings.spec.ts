import { describe, it, expect } from 'vitest';
import en from '../messages/en.json';
import hi from '../messages/hi.json';

describe('i18n Catalogs Parity', () => {
  it('en.json and hi.json have identical root sections', () => {
    const enSections = Object.keys(en).sort();
    const hiSections = Object.keys(hi).sort();
    expect(enSections).toEqual(hiSections);
  });

  it('all common keys are translated in both en and hi', () => {
    const enCommon = Object.keys(en.common).sort();
    const hiCommon = Object.keys(hi.common).sort();
    expect(enCommon).toEqual(hiCommon);
  });

  it('all sports categories are translated in both en and hi', () => {
    const enSports = Object.keys(en.sports).sort();
    const hiSports = Object.keys(hi.sports).sort();
    expect(enSports).toEqual(hiSports);
  });

  it('has valid placeholders in booking strings', () => {
    expect(en.bookings.bookingPass).toContain('{id}');
    expect(hi.bookings.bookingPass).toContain('{id}');
  });
});
