import { describe, it, expect } from 'vitest';
import { searchIndiaCitiesIndex } from '../lib/location/india-cities';
import { searchLiveCities } from '../lib/location/city-service';

describe('Strictly Indian City Search & Geocoding', () => {
  it('instantly matches Nagpur from index as Maharashtra, India', () => {
    const results = searchIndiaCitiesIndex('nagpur');
    expect(results.length).toBeGreaterThan(0);
    const nagpur = results.find(r => r.city.toLowerCase() === 'nagpur');
    expect(nagpur).toBeDefined();
    expect(nagpur?.state).toBe('Maharashtra');
    expect(nagpur?.country).toBe('India');
    // Ensure coordinates are strictly within India bounds
    expect(nagpur?.latitude).toBeGreaterThanOrEqual(6.0);
    expect(nagpur?.latitude).toBeLessThanOrEqual(38.0);
    expect(nagpur?.longitude).toBeGreaterThanOrEqual(68.0);
    expect(nagpur?.longitude).toBeLessThanOrEqual(98.0);
  });

  it('matches Betul from index with accurate coordinates in Madhya Pradesh', () => {
    const results = searchIndiaCitiesIndex('betul');
    expect(results.length).toBeGreaterThan(0);
    const betul = results.find(r => r.city.toLowerCase() === 'betul');
    expect(betul).toBeDefined();
    expect(betul?.state).toBe('Madhya Pradesh');
    expect(betul?.country).toBe('India');
    expect(betul?.latitude).toBeCloseTo(21.9, 1);
  });

  it('prioritizes live venue cities for active arenas in India', async () => {
    const liveCities = ['Betul'];
    const results = await searchLiveCities('', liveCities);
    expect(results.length).toBe(1);
    expect(results[0]?.city).toBe('Betul');
    expect(results[0]?.country).toBe('India');
    expect(results[0]?.isLive).toBe(true);
  });

  it('strictly guarantees all static index cities are in India', () => {
    const results = searchIndiaCitiesIndex('a', 50);
    for (const city of results) {
      expect(city.country).toBe('India');
      expect(city.latitude).toBeGreaterThanOrEqual(6.0);
      expect(city.latitude).toBeLessThanOrEqual(38.0);
      expect(city.longitude).toBeGreaterThanOrEqual(68.0);
      expect(city.longitude).toBeLessThanOrEqual(98.0);
    }
  });
});
