import { Easing, ReduceMotion } from 'react-native-reanimated';

/**
 * Shared TurfHub motion constants calibrated to tactile native mobile physics.
 */
export const MOTION = {
  /** Strong ease-out curve for entrances and exits: cubic-bezier(0.23, 1, 0.32, 1). */
  EASE_OUT: Easing.bezier(0.23, 1, 0.32, 1),
  /** Symmetrical ease-in-out for reversible transitions inside views. */
  EASE_IN_OUT: Easing.bezier(0.77, 0, 0.175, 1),
  /** Snappy spring config for bottom sheets and segmented pills. */
  SPRING_SNAPPY: {
    duration: 300,
    dampingRatio: 0.8,
    reduceMotion: ReduceMotion.System,
  },
  /** Tactile press scale target across buttons, cards, and interactive pills. */
  PRESS_SCALE: 0.97,
  PRESS_SCALE_SUBTLE: 0.985,
  PRESS_IN_MS: 110,
  PRESS_OUT_MS: 140,
  REDUCED_FADE_MS: 120,
  /** Gesture pan dismiss thresholds for interruptible bottom sheets. */
  SHEET_DISMISS_DISTANCE: 96,
  SHEET_DISMISS_VELOCITY_Y: 500,
  /** Standard press retention margin so slight finger jitter in scrolls doesn't drop taps. */
  PRESS_RETENTION_OFFSET: { top: 20, bottom: 20, left: 20, right: 20 },
  /** Hit slop expanding 36-40pt elements safely above the 44x44pt minimum touch target. */
  MIN_TOUCH_HIT_SLOP: { top: 8, bottom: 8, left: 8, right: 8 },
} as const;
