import React, { useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  NativeModules,
  Platform,
  StyleSheet,
  TouchableOpacity,
  View,
} from 'react-native';
import { WebView as DomWebView } from '@expo/dom-webview';
import { Text, useTheme } from '@turfhub/mobile-core';
import { ShieldCheck, X } from 'lucide-react-native';

export interface InAppRecaptchaVerifierHandle {
  verifyPhone: (e164Phone: string) => Promise<string>;
}

interface PendingRequest {
  phone: string;
  resolve: (token: string) => void;
  reject: (err: Error) => void;
}

/**
 * Cross-platform in-app reCAPTCHA modal fallback (used on iOS / platforms without the
 * Android native TurfHubRecaptcha WebView bridge) so Phone OTP never opens an external browser.
 */
export const InAppRecaptchaModal = React.forwardRef<InAppRecaptchaVerifierHandle>(
  function InAppRecaptchaModal(_props, ref) {
    const { colors } = useTheme();
    const [pending, setPending] = useState<PendingRequest | null>(null);
    const [challengeVisible, setChallengeVisible] = useState(false);
    const pendingRef = useRef<PendingRequest | null>(null);
    pendingRef.current = pending;

    const closeAndClear = useCallback(() => {
      setChallengeVisible(false);
      setPending(null);
    }, []);

    useEffect(() => {
      return () => {
        if (pendingRef.current) {
          pendingRef.current.reject(new Error('Phone verification was cancelled.'));
          pendingRef.current = null;
        }
      };
    }, []);

    useImperativeHandle(
      ref,
      () => ({
        verifyPhone: (e164Phone: string) => {
          return new Promise<string>((resolve, reject) => {
            if (pendingRef.current) {
              pendingRef.current.reject(new Error('Verification restarted.'));
            }
            setChallengeVisible(false);
            setPending({ phone: e164Phone, resolve, reject });
          });
        },
      }),
      [],
    );

    const handleCancel = useCallback(() => {
      const current = pendingRef.current;
      closeAndClear();
      current?.reject(new Error('Phone verification was cancelled.'));
    }, [closeAndClear]);

    const handleMessage = useCallback(
      (event: { nativeEvent?: { data?: string } }) => {
        const raw = event?.nativeEvent?.data;
        if (!raw) return;
        try {
          const msg = JSON.parse(raw);
          const current = pendingRef.current;
          if (!current) return;

          if (msg.type === 'recaptcha_challenge_visible') {
            setChallengeVisible(true);
            return;
          }
          if (msg.type === 'recaptcha_token' && typeof msg.token === 'string' && msg.token) {
            closeAndClear();
            current.resolve(msg.token);
            return;
          }
          if (msg.type === 'verification_cancelled') {
            handleCancel();
            return;
          }
          if (msg.type === 'verification_error') {
            closeAndClear();
            current.reject(new Error(msg.message || 'Security verification failed.'));
          }
        } catch {
          // Ignore unrelated WebView messages
        }
      },
      [closeAndClear, handleCancel],
    );

    if (!pending) return null;

    const apiBase = (
      process.env.EXPO_PUBLIC_API_URL || 'https://server.turfhub.lfvs.in/v1'
    ).replace(/\/+$/, '');
    const verifyBase = (
      process.env.EXPO_PUBLIC_PHONE_VERIFY_URL || `${apiBase}/auth/phone-verify`
    ).trim();
    const sep = verifyBase.includes('?') ? '&' : '?';
    const uri = `${verifyBase}${sep}phone=${encodeURIComponent(pending.phone)}&embed=1&tokenOnly=1`;

    return (
      <Modal
        visible
        transparent
        animationType="fade"
        statusBarTranslucent
        onRequestClose={handleCancel}
      >
        <View
          style={[
            styles.backdrop,
            { backgroundColor: challengeVisible ? 'rgba(0,0,0,0.6)' : 'rgba(0,0,0,0.35)' },
          ]}
        >
          <View
            style={[
              styles.card,
              {
                backgroundColor: colors.card,
                borderColor: colors.border,
              },
            ]}
          >
            <View style={[styles.header, { borderBottomColor: colors.border }]}>
              <View style={styles.titleRow}>
                <ShieldCheck size={18} color={colors.primary} />
                <Text variant="subheadline" style={{ fontWeight: '700' }}>
                  Security Verification
                </Text>
              </View>
              <TouchableOpacity
                onPress={handleCancel}
                hitSlop={8}
                accessibilityLabel="Cancel verification"
              >
                <X size={18} color={colors.mutedForeground} />
              </TouchableOpacity>
            </View>

            {!challengeVisible && (
              <View style={styles.loadingRow}>
                <ActivityIndicator size="small" color={colors.primary} />
                <Text variant="caption" color={colors.mutedForeground}>
                  Sending OTP cleanly inside Turf Host...
                </Text>
              </View>
            )}

            <View style={styles.webWrap}>
              <DomWebView
                source={{ uri }}
                onMessage={handleMessage}
                style={styles.webView}
                nestedScrollEnabled
              />
            </View>
          </View>
        </View>
      </Modal>
    );
  },
);

export function hasNativeInAppRecaptcha(): boolean {
  return Boolean(
    (Platform.OS === 'android' || Platform.OS === 'ios') &&
    NativeModules?.TurfHubRecaptcha &&
    typeof NativeModules.TurfHubRecaptcha.verify === 'function',
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 16,
  },
  card: {
    width: '100%',
    maxWidth: 400,
    height: 460,
    borderRadius: 18,
    borderWidth: 1,
    overflow: 'hidden',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  loadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 10,
  },
  webWrap: {
    flex: 1,
  },
  webView: {
    flex: 1,
    backgroundColor: 'transparent',
  },
});
