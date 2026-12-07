import { describe, expect, it } from 'vitest';
import { getGridCardWidth, getResponsiveMetrics } from '../src/utils/responsive';

describe('responsive layout metrics', () => {
  it('evaluates compact phone & iPad Slide Over widths as single-column phone layout', () => {
    const phone = getResponsiveMetrics(390, 844);
    expect(phone.isTablet).toBe(false);
    expect(phone.isLargeTablet).toBe(false);
    expect(phone.gridColumns).toBe(1);
    expect(phone.twoColumnOnTablet).toBe(1);
    expect(phone.slotColumns).toBe(3);
    expect(phone.contentMaxWidth).toBe(390);
    expect(phone.horizontalPadding).toBe(20);

    // 1/3 iPad Split View / Slide Over (~375pt) adapts back to phone layout cleanly
    const slideOver = getResponsiveMetrics(375, 1024);
    expect(slideOver.isTablet).toBe(false);
    expect(slideOver.gridColumns).toBe(1);
    expect(slideOver.slotColumns).toBe(3);
  });

  it('evaluates portrait iPad (768x1024 / 820x1180) as 2-column tablet layout with bounded containers', () => {
    const ipadPortrait = getResponsiveMetrics(820, 1180);
    expect(ipadPortrait.isTablet).toBe(true);
    expect(ipadPortrait.isLargeTablet).toBe(false);
    expect(ipadPortrait.isLandscape).toBe(false);
    expect(ipadPortrait.gridColumns).toBe(2);
    expect(ipadPortrait.twoColumnOnTablet).toBe(2);
    expect(ipadPortrait.slotColumns).toBe(4);
    expect(ipadPortrait.contentMaxWidth).toBe(760);
    expect(ipadPortrait.readableMaxWidth).toBe(720);
    expect(ipadPortrait.modalMaxWidth).toBe(560);
  });

  it('evaluates landscape iPad Pro (1180x820 / 1366x1024) as 3-column wide tablet layout', () => {
    const ipadLandscape = getResponsiveMetrics(1180, 820);
    expect(ipadLandscape.isTablet).toBe(true);
    expect(ipadLandscape.isLargeTablet).toBe(true);
    expect(ipadLandscape.isLandscape).toBe(true);
    expect(ipadLandscape.gridColumns).toBe(3);
    expect(ipadLandscape.twoColumnOnTablet).toBe(2);
    expect(ipadLandscape.slotColumns).toBe(5);
    expect(ipadLandscape.contentMaxWidth).toBe(1020);
    expect(ipadLandscape.readableMaxWidth).toBe(720);
    expect(ipadLandscape.modalMaxWidth).toBe(560);
    expect(ipadLandscape.horizontalPadding).toBe(28);
  });

  it('computes symmetric grid card widths without overflow across phones and iPads', () => {
    expect(getGridCardWidth(964, 3, 16)).toBe(310);
    expect(getGridCardWidth(712, 2, 16)).toBe(348);
    expect(getGridCardWidth(350, 1, 16)).toBe(350);

    // 3-column slot tiles inside a padded Card on a 390pt iPhone must never overflow containerWidth
    const phoneSlotContainer = 316;
    const phoneTile = getGridCardWidth(phoneSlotContainer, 3, 8);
    expect(phoneTile).toBe(100);
    expect(phoneTile * 3 + 8 * 2).toBeLessThanOrEqual(phoneSlotContainer);
  });
});
