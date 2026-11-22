import { describe, it, expect } from 'vitest';
import { BadRequestException } from '@nestjs/common';
import { validateOperatingHours } from '../src/modules/venues/services/owner-ground.service';
import { validateCoordinatesInIndia } from '../src/modules/venues/services/owner-venue.service';

describe('Ground & Venue Validation Logic', () => {
  it('rejects operating window not divisible by slotDurationMinutes with a clear error message', () => {
    const invalidHours = [
      { dayOfWeek: 0, open: '06:00', close: '09:45' }, // 225 minutes, not divisible by 60
    ];

    expect(() => validateOperatingHours(invalidHours, 60)).toThrow(BadRequestException);

    try {
      validateOperatingHours(invalidHours, 60);
    } catch (err: any) {
      expect(err.response.code).toBe('OPERATING_HOURS_NOT_DIVISIBLE');
      expect(err.response.message).toContain('225 minutes');
      expect(err.response.message).toContain('not divisible by slot duration 60 minutes');
    }
  });

  it('accepts operating windows divisible by slotDurationMinutes including overnight windows', () => {
    const validHours = [
      { dayOfWeek: 1, open: '06:00', close: '12:00' }, // 360 mins % 60 = 0
      { dayOfWeek: 1, open: '18:00', close: '02:00' }, // 480 mins % 60 = 0 (overnight)
    ];

    expect(() => validateOperatingHours(validHours, 60)).not.toThrow();
  });

  it('rejects overlapping operating windows on the same day', () => {
    const overlappingHours = [
      { dayOfWeek: 2, open: '06:00', close: '14:00' },
      { dayOfWeek: 2, open: '12:00', close: '20:00' }, // Overlaps 12:00-14:00
    ];

    expect(() => validateOperatingHours(overlappingHours, 60)).toThrow(BadRequestException);

    try {
      validateOperatingHours(overlappingHours, 60);
    } catch (err: any) {
      expect(err.response.code).toBe('OPERATING_HOURS_OVERLAP');
    }
  });

  it('validates geographical coordinates fall within India bounding box', () => {
    // Valid Indian coordinates
    expect(validateCoordinatesInIndia(28.6139, 77.209)).toBe(true); // New Delhi
    expect(validateCoordinatesInIndia(12.9716, 77.5946)).toBe(true); // Bengaluru
    expect(validateCoordinatesInIndia(23.2599, 77.4126)).toBe(true); // Bhopal
    expect(validateCoordinatesInIndia(19.076, 72.8777)).toBe(true); // Mumbai

    // Invalid coordinates outside India
    expect(validateCoordinatesInIndia(51.5074, -0.1278)).toBe(false); // London
    expect(validateCoordinatesInIndia(40.7128, -74.006)).toBe(false); // New York
    expect(validateCoordinatesInIndia(1.3521, 103.8198)).toBe(false); // Singapore
  });
});
