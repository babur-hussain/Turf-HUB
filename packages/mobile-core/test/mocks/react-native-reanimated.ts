export const ReduceMotion = {
  System: 'system',
  Always: 'always',
  Never: 'never',
} as const;

export const Easing = {
  bezier: () => (t: number) => t,
  linear: (t: number) => t,
  out: (fn: (t: number) => number) => fn,
};

export function useSharedValue<T>(initial: T) {
  return { value: initial };
}

export function useAnimatedStyle(updater: () => Record<string, unknown>) {
  return updater();
}

export function useAnimatedKeyboard() {
  return { height: { value: 0 }, state: { value: 0 } };
}

export function useReducedMotion() {
  return false;
}

export function withTiming<T>(
  toValue: T,
  _config?: unknown,
  callback?: (finished?: boolean) => void,
): T {
  callback?.(true);
  return toValue;
}

export function withSpring<T>(
  toValue: T,
  _config?: unknown,
  callback?: (finished?: boolean) => void,
): T {
  callback?.(true);
  return toValue;
}

export function cancelAnimation() {}

export function runOnJS<T extends (...args: any[]) => any>(fn: T): T {
  return fn;
}

const Animated = {
  View: 'AnimatedView',
  Text: 'AnimatedText',
  Image: 'AnimatedImage',
  ScrollView: 'AnimatedScrollView',
  createAnimatedComponent: (comp: unknown) => comp,
};

export default Animated;
