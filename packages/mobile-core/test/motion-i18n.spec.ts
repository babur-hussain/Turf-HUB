import { describe, it, expect } from 'vitest';
import { MOTION } from '../src/utils/motion';
import { translatePlural, resolvePluralCategory } from '../src/i18n';

describe('mobile-core motion tokens & i18n plurals', () => {
  it('defines tactile press scale, spring snappy config, and reduced-motion fade constants', () => {
    expect(MOTION.PRESS_SCALE).toBe(0.97);
    expect(MOTION.PRESS_IN_MS).toBeGreaterThanOrEqual(100);
    expect(MOTION.PRESS_IN_MS).toBeLessThanOrEqual(150);
    expect(MOTION.SPRING_SNAPPY).toMatchObject({
      duration: 300,
      dampingRatio: 0.8,
    });
    expect(MOTION.SHEET_DISMISS_VELOCITY_Y).toBeGreaterThan(0);
    expect(MOTION.PRESS_RETENTION_OFFSET.top).toBeGreaterThanOrEqual(16);
  });

  it('pluralizes English and Hindi match/stat counts via Intl.PluralRules', () => {
    expect(resolvePluralCategory('en', 1)).toBe('one');
    expect(resolvePluralCategory('en', 2)).toBe('other');

    expect(translatePlural('en', 'bookings.matchCount', 0)).toBe('0 matches');
    expect(translatePlural('en', 'bookings.matchCount', 1)).toBe('1 match');
    expect(translatePlural('en', 'bookings.matchCount', 5)).toBe('5 matches');

    expect(translatePlural('en', 'plurals.catches', 1)).toBe('1 catch');
    expect(translatePlural('en', 'plurals.catches', 3)).toBe('3 catches');

    expect(translatePlural('hi', 'bookings.matchCount', 1)).toBe('1 मैच');
    expect(translatePlural('hi', 'bookings.matchCount', 4)).toBe('4 मैच');
  });
});
