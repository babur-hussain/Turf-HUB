export const AppState = {
  currentState: 'active',
  addEventListener: () => ({ remove: () => {} }),
};

export const Platform = {
  OS: 'android',
  select: (obj: any) => obj.android ?? obj.default,
};

export const Linking = {
  openURL: async () => {},
};

export const View = 'View';
export const Modal = 'Modal';
export const Text = 'Text';
export const TouchableOpacity = 'TouchableOpacity';

export const StyleSheet = {
  create: (styles: any) => styles,
};
