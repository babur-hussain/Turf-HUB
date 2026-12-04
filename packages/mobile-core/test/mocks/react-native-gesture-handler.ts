const createGesture = () => {
  const chain: any = {
    onBegin: () => chain,
    onStart: () => chain,
    onUpdate: () => chain,
    onEnd: () => chain,
    onFinalize: () => chain,
    activeOffsetY: () => chain,
    failOffsetX: () => chain,
    enabled: () => chain,
  };
  return chain;
};

export const Gesture = {
  Pan: createGesture,
  Tap: createGesture,
};

export const GestureDetector = ({ children }: { children: unknown }) => children;
export const GestureHandlerRootView = 'GestureHandlerRootView';
