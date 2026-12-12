import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { View, Modal, StyleSheet, Linking, Platform } from 'react-native';
import { getAppVersion } from '../utils/app-info';
import { ALL_SUPPORTED_ORIENTATIONS } from '../utils/responsive';
import { Text } from '../ui/Text';
import { Button } from '../ui/Button';
import { useTheme } from '../theme';
import { useTranslation } from '../i18n';
import { mobileApi } from '../api/api-client';

export interface MetaConfigResponse {
  minSupportedVersion?: {
    ios: string;
    android: string;
  };
  minVersion?: {
    player?: { ios?: string; android?: string };
    owner?: { ios?: string; android?: string };
  };
  latestVersion?: {
    ios: string;
    android: string;
  };
  recommendedVersion?: {
    player?: { ios?: string; android?: string };
    owner?: { ios?: string; android?: string };
  };
  storeUrls?: {
    appStore?: string;
    playStore?: string;
    player?: { ios?: string; android?: string };
    owner?: { ios?: string; android?: string };
  };
  maintenanceMode: boolean;
  maintenanceMessage?: string;
}

export interface UpdateGateContextValue {
  isChecking: boolean;
  isMaintenanceMode: boolean;
  isUpdateRequired: boolean;
  checkVersionPolicy: () => Promise<void>;
}

const UpdateGateContext = createContext<UpdateGateContextValue | null>(null);

import { compareSemver } from './semver';
export { compareSemver };

export function UpdateGateProvider({ children }: { children: React.ReactNode }) {
  const { colors } = useTheme();
  const { t } = useTranslation();

  const [isChecking, setIsChecking] = useState(true);
  const [isMaintenanceMode, setIsMaintenanceMode] = useState(false);
  const [isUpdateRequired, setIsUpdateRequired] = useState(false);
  const [storeUrl, setStoreUrl] = useState('');
  const [maintenanceMessage, setMaintenanceMessage] = useState('');

  const checkVersionPolicy = useCallback(async () => {
    try {
      setIsChecking(true);
      const config = await mobileApi.get<MetaConfigResponse>('/meta/config');

      if (config.maintenanceMode) {
        setIsMaintenanceMode(true);
        setMaintenanceMessage(
          config.maintenanceMessage || 'TurfHub is currently undergoing scheduled maintenance.',
        );
        return;
      } else {
        setIsMaintenanceMode(false);
      }

      const currentVer = getAppVersion();
      const minRequired =
        Platform.OS === 'ios'
          ? config.minSupportedVersion?.ios || config.minVersion?.player?.ios
          : config.minSupportedVersion?.android || config.minVersion?.player?.android;
      const targetStoreUrl =
        Platform.OS === 'ios'
          ? config.storeUrls?.appStore || config.storeUrls?.player?.ios || ''
          : config.storeUrls?.playStore || config.storeUrls?.player?.android || '';
      setStoreUrl(targetStoreUrl);

      if (minRequired && compareSemver(currentVer, minRequired) < 0) {
        setIsUpdateRequired(true);
      } else {
        setIsUpdateRequired(false);
      }
    } catch {
      // If offline or network issue, do not block the user
    } finally {
      setIsChecking(false);
    }
  }, []);

  useEffect(() => {
    checkVersionPolicy();
  }, [checkVersionPolicy]);

  const handleOpenStore = () => {
    if (storeUrl) {
      Linking.openURL(storeUrl).catch(err => console.warn('Could not open store URL:', err));
    }
  };

  return (
    <UpdateGateContext.Provider
      value={{
        isChecking,
        isMaintenanceMode,
        isUpdateRequired,
        checkVersionPolicy,
      }}
    >
      {children}

      {/* Force Update Modal */}
      <Modal
        visible={isUpdateRequired}
        animationType="fade"
        transparent
        supportedOrientations={[...ALL_SUPPORTED_ORIENTATIONS]}
        onRequestClose={() => {}}
      >
        <View style={styles.overlay}>
          <View
            style={[styles.dialog, { backgroundColor: colors.card, borderColor: colors.border }]}
          >
            <Text variant="title2" style={styles.title}>
              {t('common.updateRequired') || 'Update Required'}
            </Text>
            <Text variant="body" color={colors.mutedForeground} style={styles.message}>
              {t('common.updateRequiredDesc') ||
                'A new version of TurfHub is required to continue. Please update to the latest release for security and stability.'}
            </Text>
            <Button
              title="Update Now"
              variant="primary"
              onPress={handleOpenStore}
              style={styles.button}
            />
          </View>
        </View>
      </Modal>

      {/* Maintenance Mode Modal */}
      <Modal
        visible={isMaintenanceMode}
        animationType="fade"
        transparent
        supportedOrientations={[...ALL_SUPPORTED_ORIENTATIONS]}
        onRequestClose={() => {}}
      >
        <View style={styles.overlay}>
          <View
            style={[styles.dialog, { backgroundColor: colors.card, borderColor: colors.border }]}
          >
            <Text variant="title2" style={styles.title}>
              {t('common.underMaintenance') || 'Under Maintenance'}
            </Text>
            <Text variant="body" color={colors.mutedForeground} style={styles.message}>
              {maintenanceMessage}
            </Text>
            <Button
              title="Check Again"
              variant="outline"
              onPress={checkVersionPolicy}
              style={styles.button}
            />
          </View>
        </View>
      </Modal>
    </UpdateGateContext.Provider>
  );
}

export function useUpdateGate(): UpdateGateContextValue {
  const ctx = useContext(UpdateGateContext);
  if (!ctx) {
    throw new Error('useUpdateGate must be used within an UpdateGateProvider');
  }
  return ctx;
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.7)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  dialog: {
    width: '100%',
    maxWidth: 400,
    borderRadius: 20,
    borderWidth: 1,
    padding: 24,
    alignItems: 'center',
  },
  title: {
    textAlign: 'center',
    marginBottom: 12,
  },
  message: {
    textAlign: 'center',
    lineHeight: 22,
    marginBottom: 24,
  },
  button: {
    width: '100%',
  },
});
