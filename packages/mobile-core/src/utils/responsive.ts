import { useMemo } from 'react';
import { useWindowDimensions } from 'react-native';

export const ALL_SUPPORTED_ORIENTATIONS = [
  'portrait',
  'portrait-upside-down',
  'landscape',
  'landscape-left',
  'landscape-right',
] as const;

export type SupportedOrientation = (typeof ALL_SUPPORTED_ORIENTATIONS)[number];

export interface ResponsiveMetrics {
  width: number;
  height: number;
  fontScale: number;
  isLandscape: boolean;
  isTablet: boolean;
  isLargeTablet: boolean;
  horizontalPadding: number;
  /** Maximum container width for multi-column browse & discovery screens. */
  contentMaxWidth: number;
  /** Maximum container width for reading, forms, booking pass, and profile settings. */
  readableMaxWidth: number;
  /** Maximum width for sheets and centered dialogs on tablets. */
  modalMaxWidth: number;
  /** 1 column on phones / Slide Over, 2 on portrait iPad, 3 on landscape large iPad. */
  gridColumns: number;
  /** 1 column on phones / Slide Over, 2 on tablet screens. */
  twoColumnOnTablet: number;
  /** 3 slot tiles on phone, 4 on medium tablet, 5 on wide tablet. */
  slotColumns: number;
  /** Effective inner width inside `contentMaxWidth` minus horizontal padding. */
  contentInnerWidth: number;
}

/**
 * Pure responsive breakpoint computation so Split View, Slide Over, and unit tests
 * evaluate identically from window dimensions.
 */
export function getResponsiveMetrics(
  width: number,
  height: number,
  fontScale = 1,
): ResponsiveMetrics {
  const safeWidth = Math.max(width, 320);
  const safeHeight = Math.max(height, 320);
  const isLandscape = safeWidth > safeHeight;
  const isTablet = safeWidth >= 768;
  const isLargeTablet = safeWidth >= 1024;

  const horizontalPadding = isLargeTablet ? 28 : isTablet ? 24 : 20;
  const contentMaxWidth = isLargeTablet ? 1020 : isTablet ? 760 : safeWidth;
  const readableMaxWidth = isTablet ? 720 : safeWidth;
  const modalMaxWidth = isTablet ? 560 : safeWidth;

  const gridColumns = safeWidth >= 1060 ? 3 : isTablet ? 2 : 1;
  const twoColumnOnTablet = isTablet ? 2 : 1;
  const slotColumns = safeWidth >= 960 ? 5 : safeWidth >= 680 ? 4 : safeWidth >= 350 ? 3 : 2;

  const effectiveContainerWidth = Math.min(safeWidth, contentMaxWidth);
  const contentInnerWidth = Math.max(effectiveContainerWidth - horizontalPadding * 2, 240);

  return {
    width: safeWidth,
    height: safeHeight,
    fontScale,
    isLandscape,
    isTablet,
    isLargeTablet,
    horizontalPadding,
    contentMaxWidth,
    readableMaxWidth,
    modalMaxWidth,
    gridColumns,
    twoColumnOnTablet,
    slotColumns,
    contentInnerWidth,
  };
}

/**
 * Computes exact equal-width pixel card size for a fixed column count and gap.
 */
export function getGridCardWidth(
  containerWidth: number,
  columns: number,
  gap: number,
  minCardWidth = 48,
): number {
  const safeCols = Math.max(1, columns);
  return Math.max(Math.floor((containerWidth - gap * (safeCols - 1)) / safeCols), minCardWidth);
}

/**
 * Live responsive metrics driven by `useWindowDimensions` (updates across
 * rotation, iPad Split View, and Slide Over resizing).
 */
export function useResponsiveLayout(): ResponsiveMetrics {
  const { width, height, fontScale } = useWindowDimensions();

  return useMemo(() => getResponsiveMetrics(width, height, fontScale), [width, height, fontScale]);
}
