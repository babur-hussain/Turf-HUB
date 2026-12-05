import React, { useState, useEffect } from 'react';
import { View, ScrollView, StyleSheet, TouchableOpacity } from 'react-native';
import { useRouter } from 'expo-router';
import * as Linking from 'expo-linking';
import {
  Screen,
  Header,
  Text,
  Button,
  PhoneInput,
  OtpInput,
  useTheme,
  useTranslation,
  useAuth,
  haptic,
} from '@turfhub/mobile-core';
import { Globe, Sun, Moon, ShieldCheck } from 'lucide-react-native';

export default function OwnerLoginScreen() {
  const router = useRouter();
  const { colors, isDark, setThemeMode } = useTheme();
  const { t, locale, setLocale } = useTranslation();
  const { signInWithPhone, confirmOtp } = useAuth();

  const [step, setStep] = useState<'phone' | 'otp'>('phone');
  const [phone, setPhone] = useState('');
  const [verificationId, setVerificationId] = useState('');
  const [otp, setOtp] = useState('');
  const [countdown, setCountdown] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (step !== 'otp' || countdown <= 0) return;
    const timer = setTimeout(() => setCountdown(c => c - 1), 1000);
    return () => clearTimeout(timer);
  }, [step, countdown]);

  const toggleLanguage = () => {
    haptic.selection();
    setLocale(locale === 'en' ? 'hi' : 'en');
  };

  const toggleTheme = () => {
    haptic.selection();
    setThemeMode(isDark ? 'light' : 'dark');
  };

  const handleSendOtp = async () => {
    const cleanPhone = phone.trim().replace(/\D/g, '');
    if (cleanPhone.length !== 10) {
      setError(
        locale === 'hi' ? 'कृपया 10-अंकीय वैध नंबर दर्ज करें' : 'Please enter a valid 10-digit number',
      );
      haptic.warning();
      return;
    }
    setError('');
    setLoading(true);
    try {
      const redirectUrl = Linking.createURL('auth-callback');
      const result = await signInWithPhone(cleanPhone, { redirectUrl });
      setVerificationId(result.verificationId);
      setOtp('');
      setCountdown(30);
      setStep('otp');
      haptic.success();
    } catch (err: any) {
      setError(err?.message || 'Failed to send OTP code');
      haptic.error();
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async (codeToVerify?: string) => {
    const finalCode = (codeToVerify || otp).trim();
    if (finalCode.length !== 6) {
      setError(
        locale === 'hi' ? 'कृपया 6-अंकीय कोड दर्ज करें' : 'Please enter the complete 6-digit code',
      );
      haptic.warning();
      return;
    }
    setError('');
    setLoading(true);
    try {
      if (!verificationId) {
        setError('Verification session missing. Please request a new OTP.');
        haptic.error();
        setLoading(false);
        return;
      }
      const success = await confirmOtp(verificationId, finalCode);
      if (success) {
        haptic.success();
        router.replace('/(tabs)');
      } else {
        setError('Invalid OTP code. Please retry.');
        haptic.error();
      }
    } catch (err: any) {
      setError(err?.message || 'Verification failed. Please retry.');
      haptic.error();
    } finally {
      setLoading(false);
    }
  };

  return (
    <Screen edges={['top', 'bottom']}>
      <Header
        title="TurfHub Partner"
        rightAction={
          <View style={styles.headerControls}>
            <TouchableOpacity
              onPress={toggleLanguage}
              style={[styles.controlPill, { borderColor: colors.border }]}
            >
              <Globe size={14} color={colors.foreground} />
              <Text variant="caption" style={styles.controlText}>
                {locale === 'en' ? 'हिन्दी' : 'EN'}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={toggleTheme}
              style={[styles.controlIcon, { borderColor: colors.border }]}
            >
              {isDark ? (
                <Sun size={16} color={colors.foreground} />
              ) : (
                <Moon size={16} color={colors.foreground} />
              )}
            </TouchableOpacity>
          </View>
        }
      />

      <ScrollView contentContainerStyle={styles.container}>
        <View style={styles.heroSection}>
          <View style={[styles.badgeContainer, { backgroundColor: 'rgba(217, 119, 6, 0.15)' }]}>
            <ShieldCheck size={16} color={colors.accent} />
            <Text variant="caption" color={colors.accent} style={styles.badgeText}>
              Owner & Staff Console
            </Text>
          </View>
          <Text variant="title1" style={styles.title}>
            {step === 'phone' ? 'Partner Login' : 'Enter 6-Digit Code'}
          </Text>
          <Text variant="body" color={colors.mutedForeground} style={styles.subtitle}>
            {step === 'phone'
              ? 'Sign in to access your court calendar, live walk-in bookings, and settlements'
              : `Verification code sent to +91 ${phone}`}
          </Text>
        </View>

        {step === 'phone' ? (
          <View style={styles.formSection}>
            <PhoneInput
              label="Registered mobile number"
              value={phone}
              onChangeText={text => {
                setPhone(text);
                if (error) setError('');
              }}
              error={error}
            />
            <Button
              title={loading ? 'Sending code...' : 'Send Verification Code'}
              onPress={handleSendOtp}
              loading={loading}
              style={styles.actionButton}
            />
          </View>
        ) : (
          <View style={styles.formSection}>
            <OtpInput
              value={otp}
              onChangeOtp={code => {
                setOtp(code);
                if (error) setError('');
              }}
              onComplete={code => handleVerifyOtp(code)}
              error={error}
            />
            <Button
              title={loading ? 'Verifying...' : 'Verify & Access Dashboard'}
              onPress={() => handleVerifyOtp()}
              loading={loading}
              style={styles.actionButton}
            />
            <View style={{ marginTop: 14, flexDirection: 'row', justifyContent: 'space-between' }}>
              {countdown > 0 ? (
                <Text variant="caption" color={colors.mutedForeground}>
                  Resend code in {countdown}s
                </Text>
              ) : (
                <TouchableOpacity onPress={handleSendOtp}>
                  <Text variant="caption" color={colors.primary} style={{ fontWeight: '700' }}>
                    Resend Code
                  </Text>
                </TouchableOpacity>
              )}
              <TouchableOpacity
                onPress={() => {
                  setStep('phone');
                  setOtp('');
                  setError('');
                }}
              >
                <Text variant="caption" color={colors.mutedForeground}>
                  Change Number
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        )}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  container: {
    padding: 24,
    flexGrow: 1,
  },
  headerControls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  controlPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 20,
  },
  controlIcon: {
    padding: 6,
    borderWidth: 1,
    borderRadius: 20,
  },
  controlText: {
    fontWeight: '600',
  },
  heroSection: {
    marginTop: 24,
    marginBottom: 32,
  },
  badgeContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 16,
    alignSelf: 'flex-start',
    marginBottom: 12,
  },
  badgeText: {
    fontWeight: '700',
  },
  title: {
    marginBottom: 8,
  },
  subtitle: {
    fontSize: 15,
  },
  formSection: {
    flex: 1,
  },
  actionButton: {
    marginTop: 12,
  },
});
