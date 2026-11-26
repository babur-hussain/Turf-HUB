import { describe, it, expect } from 'vitest';
import {
  normalizeCityName,
  calculateDistanceKm,
  findNearestMajorCity,
  MAJOR_INDIAN_CITIES,
} from '../src/location/cities';

describe('Location & City Detection Logic', () => {
  it('normalizes common Indian city variations and aliases', () => {
    expect(normalizeCityName('Bangalore')).toBe('Bengaluru');
    expect(normalizeCityName('bengaluru')).toBe('Bengaluru');
    expect(normalizeCityName('Bombay')).toBe('Mumbai');
    expect(normalizeCityName('mumbai')).toBe('Mumbai');
    expect(normalizeCityName('New Delhi')).toBe('Delhi NCR');
    expect(normalizeCityName('Gurgaon')).toBe('Delhi NCR');
    expect(normalizeCityName('Noida')).toBe('Delhi NCR');
    expect(normalizeCityName('Madras')).toBe('Chennai');
    expect(normalizeCityName('Calcutta')).toBe('Kolkata');
    expect(normalizeCityName('Cochin')).toBe('Kochi');
    expect(normalizeCityName('Secunderabad')).toBe('Hyderabad');
  });

  it('returns null for unknown locations', () => {
    expect(normalizeCityName(null)).toBeNull();
    expect(normalizeCityName('')).toBeNull();
    expect(normalizeCityName('Atlantis')).toBeNull();
  });

  it('calculates accurate Haversine distance between cities in km', () => {
    // Distance between Bengaluru (12.9716, 77.5946) and Mumbai (19.0760, 72.8777) is ~840 km
    const dist = calculateDistanceKm(12.9716, 77.5946, 19.0760, 72.8777);
    expect(dist).toBeGreaterThan(800);
    expect(dist).toBeLessThan(900);
  });

  it('matches nearest major city based on coordinates', () => {
    // Point near Koramangala, Bengaluru (12.9352, 77.6245)
    const nearestBlr = findNearestMajorCity(12.9352, 77.6245, 50);
    expect(nearestBlr?.city).toBe('Bengaluru');

    // Point near Bandra, Mumbai (19.0596, 72.8295)
    const nearestBom = findNearestMajorCity(19.0596, 72.8295, 50);
    expect(nearestBom?.city).toBe('Mumbai');

    // Point in the middle of Arabian Sea (far away)
    const farAway = findNearestMajorCity(15.0, 65.0, 50);
    expect(farAway).toBeNull();
  });

  it('has valid coordinates for all major Indian cities', () => {
    expect(MAJOR_INDIAN_CITIES.length).toBeGreaterThan(10);
    for (const c of MAJOR_INDIAN_CITIES) {
      expect(c.city).toBeTruthy();
      expect(c.lat).toBeGreaterThan(8);
      expect(c.lat).toBeLessThan(36);
      expect(c.lng).toBeGreaterThan(68);
      expect(c.lng).toBeLessThan(98);
      expect(c.state).toBeTruthy();
    }
  });
});
