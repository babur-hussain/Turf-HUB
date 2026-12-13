import React, { useState, useEffect, useRef } from 'react';
import {
  KeyboardAvoidingView,
  NativeModules,
  Platform,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  TurboModuleRegistry,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import * as AuthSession from 'expo-auth-session';
import * as Crypto from 'expo-crypto';
import * as Google from 'expo-auth-session/providers/google';
import {
  InAppRecaptchaModal,
  InAppRecaptchaVerifierHandle,
  hasNativeInAppRecaptcha,
} from '../../components/InAppRecaptchaModal';
import { OtpDeckVerification, OtpDeckStatus } from '../../components/OtpDeckVerification';
import {
  Screen,
  Header,
  Text,
  Button,
  Input,
  PhoneInput,
  useTheme,
  useTranslation,
  useAuth,
  useResponsiveLayout,
  haptic,
} from '@turfhub/mobile-core';
import { X, Phone, Mail, Lock, User as UserIcon } from 'lucide-react-native';

WebBrowser.maybeCompleteAuthSession();

export default function LoginScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const { t, locale } = useTranslation();
  const {
    user,
    isAuthenticated,
    signInWithPhone,
    confirmOtp,
    signInWithEmail,
    signUpWithEmail,
    signInWithGoogle,
    signInWithApple,
  } = useAuth();

  // Mode: phone or email
  const [authMode, setAuthMode] = useState<'phone' | 'email'>('phone');

  // Phone OTP State
  const [step, setStep] = useState<'phone' | 'otp'>('phone');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [verificationId, setVerificationId] = useState('');
  const [otp, setOtp] = useState('');
  const [otpDeckStatus, setOtpDeckStatus] = useState<OtpDeckStatus>('idle');
  const [countdown, setCountdown] = useState(30);

  // Email Auth State
  const [isEmailSignUp, setIsEmailSignUp] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');

  // General Loading & Error State
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [appleLoading, setAppleLoading] = useState(false);
  const [error, setError] = useState('');
  const inAppRecaptchaRef = useRef<InAppRecaptchaVerifierHandle>(null);

  const webClientId =
    process.env.EXPO_PUBLIC_FIREBASE_WEB_CLIENT_ID ||
    '40851658661-gvv03ohf6g70lq5ac4hgoj4lbgrtknve.apps.googleusercontent.com';
  const androidClientId =
    process.env.EXPO_PUBLIC_FIREBASE_ANDROID_CLIENT_ID ||
    '40851658661-14bsgn4eadtnrc7vbg0reofdrt342vgk.apps.googleusercontent.com';
  const iosClientId =
    process.env.EXPO_PUBLIC_FIREBASE_IOS_CLIENT_ID ||
    '40851658661-vnsnq2mk38q1n8t1dd5l8rvgjegeb90k.apps.googleusercontent.com';

  const [request, response, promptAsync] = Google.useAuthRequest({
    clientId: webClientId,
    webClientId,
    androidClientId,
    iosClientId,
    responseType: 'id_token',
    selectAccount: true,
    scopes: ['openid', 'profile', 'email'],
  });

  // Handle Google AuthSession response
  useEffect(() => {
    async function onGoogleResponse() {
      if (!response) return;

      if (response.type === 'success') {
        const idToken = response.params?.id_token || (response as any).authentication?.idToken;

        if (idToken) {
          setGoogleLoading(true);
          try {
            const success = await signInWithGoogle(idToken);
            if (success) {
              haptic.success();
              router.back();
            } else {
              setError(
                locale === 'hi'
                  ? 'गूगल साइन-इन पूरा नहीं हो सका।'
                  : 'Google sign-in could not be completed with server.',
              );
              haptic.error();
            }
          } catch (err: any) {
            setError(err?.message || 'Google sign-in failed.');
            haptic.error();
          } finally {
            setGoogleLoading(false);
          }
        } else {
          setError('No ID token received from Google.');
          setGoogleLoading(false);
        }
      } else if (response.type === 'cancel' || response.type === 'dismiss') {
        setGoogleLoading(false);
      } else if (response.type === 'error') {
        setError(response.error?.message || 'Google sign-in error.');
        setGoogleLoading(false);
        haptic.error();
      }
    }

    onGoogleResponse();
  }, [response, signInWithGoogle, router, locale]);

  // Auto redirect if already logged in
  useEffect(() => {
    if (isAuthenticated) {
      router.back();
    }
  }, [isAuthenticated, router]);

  const handleClose = () => {
    haptic.selection();
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/(tabs)' as any);
    }
  };

  // 1. Phone OTP Handlers
  const handleSendOtp = async () => {
    const cleanNumber = phoneNumber.trim().replace(/\D/g, '');
    if (cleanNumber.length !== 10) {
      setError(
        locale === 'hi'
          ? 'कृपया 10-अंकीय वैध मोबाइल नंबर दर्ज करें'
          : 'Please enter a valid 10-digit mobile number',
      );
      haptic.warning();
      return;
    }
    setError('');
    setLoading(true);
    try {
      const e164Phone = `+91${cleanNumber}`;
      const appVerifier = hasNativeInAppRecaptcha()
        ? undefined
        : ({
            type: 'recaptcha',
            _reset: () => {},
            verify: () => {
              if (!inAppRecaptchaRef.current) {
                return Promise.reject(new Error('In-app verification is not ready yet.'));
              }
              return inAppRecaptchaRef.current.verifyPhone(e164Phone);
            },
          } as any);
      const result = await signInWithPhone(cleanNumber, appVerifier ? { appVerifier } : undefined);
      setVerificationId(result.verificationId);
      setOtp('');
      setOtpDeckStatus('idle');
      setStep('otp');
      setCountdown(30);
      haptic.success();
    } catch (err: any) {
      setError(
        err?.message ||
          (locale === 'hi' ? 'OTP भेजने में त्रुटि हुई' : 'Failed to send OTP. Please try again.'),
      );
      haptic.error();
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async (codeToVerify?: string) => {
    const finalCode = (codeToVerify || otp).trim();
    if (finalCode.length !== 6) {
      setOtpDeckStatus('error');
      setError(
        locale === 'hi' ? 'कृपया 6-अंकीय कोड दर्ज करें' : 'Please enter the complete 6-digit code',
      );
      haptic.warning();
      return;
    }
    setError('');
    setLoading(true);
    setOtpDeckStatus('checking');
    const startedAt = Date.now();
    try {
      if (!verificationId) {
        setOtpDeckStatus('error');
        setError(
          locale === 'hi'
            ? 'सत्यापन सत्र समाप्त हो गया है। कृपया नया OTP मंगाएं।'
            : 'Verification session missing. Please request a new OTP.',
        );
        haptic.error();
        setLoading(false);
        return;
      }
      const success = await confirmOtp(verificationId, finalCode);
      if (success) {
        // Ensure stacked deck + edge-spark animation is visible before transitioning to success verdict
        const remainingCheckMs = Math.max(0, 580 - (Date.now() - startedAt));
        if (remainingCheckMs > 0) {
          await new Promise(resolve => setTimeout(resolve, remainingCheckMs));
        }
        setOtpDeckStatus('success');
        haptic.success();
        await new Promise(resolve => setTimeout(resolve, 360));
        router.back();
      } else {
        setOtpDeckStatus('error');
        setError(locale === 'hi' ? 'अमान्य OTP कोड' : 'Invalid OTP code. Please check and retry.');
        haptic.error();
      }
    } catch (err: any) {
      setOtpDeckStatus('error');
      setError(
        err?.message || (locale === 'hi' ? 'सत्यापन विफल हुआ' : 'Verification failed. Please retry.'),
      );
      haptic.error();
    } finally {
      setLoading(false);
    }
  };

  // 2. Email & Password Handlers
  const handleEmailAuth = async () => {
    if (!email.trim() || !password.trim()) {
      setError(
        locale === 'hi' ? 'कृपया ईमेल और पासवर्ड दर्ज करें' : 'Please enter both email and password.',
      );
      haptic.warning();
      return;
    }
    if (password.length < 6) {
      setError(
        locale === 'hi'
          ? 'पासवर्ड कम से कम 6 अक्षरों का होना चाहिए'
          : 'Password must be at least 6 characters.',
      );
      haptic.warning();
      return;
    }

    setError('');
    setLoading(true);
    try {
      let success = false;
      if (isEmailSignUp) {
        success = await signUpWithEmail(email.trim(), password, fullName.trim() || undefined);
      } else {
        success = await signInWithEmail(email.trim(), password);
      }

      if (success) {
        haptic.success();
        router.back();
      } else {
        setError(
          locale === 'hi'
            ? 'ईमेल साइन-इन पूरा नहीं हो सका। कृपया पुनः प्रयास करें।'
            : 'Email sign-in could not be completed with the server. Please try again.',
        );
        haptic.error();
      }
    } catch (err: any) {
      setError(err?.message || 'Authentication failed. Please check credentials.');
      haptic.error();
    } finally {
      setLoading(false);
    }
  };

  // 3. Google Sign In Handler
  const handleGoogleSignIn = async () => {
    setError('');
    setGoogleLoading(true);
    haptic.selection();

    // Safely check if native Google Sign-In module is registered in the binary.
    // In Expo Go, this is false. In standalone / production builds (com.turfhost.app), this is true.
    const isNativeGoogleSigninAvailable = Boolean(
      (typeof TurboModuleRegistry !== 'undefined' &&
        typeof TurboModuleRegistry.get === 'function' &&
        TurboModuleRegistry.get('RNGoogleSignin')) ||
      NativeModules?.RNGoogleSignin,
    );

    // 1. In standalone / production builds (com.turfhost.app), use native Google Play Services
    if (isNativeGoogleSigninAvailable) {
      try {
        // eslint-disable-next-line @typescript-eslint/no-require-imports, @typescript-eslint/no-var-requires
        const { GoogleSignin } = require('@react-native-google-signin/google-signin');
        if (GoogleSignin && typeof GoogleSignin.configure === 'function') {
          GoogleSignin.configure({
            webClientId,
            iosClientId,
            offlineAccess: false,
          });
          if (Platform.OS === 'android') {
            await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
          }
          const signInResult = await GoogleSignin.signIn();
          if (signInResult?.type === 'cancelled') {
            setGoogleLoading(false);
            return;
          }
          let idToken = signInResult.data?.idToken || (signInResult as any).idToken;
          if (!idToken && typeof GoogleSignin.getTokens === 'function') {
            const tokens = await GoogleSignin.getTokens().catch(() => null);
            idToken = tokens?.idToken || undefined;
          }
          if (idToken) {
            const success = await signInWithGoogle(idToken);
            if (success) {
              haptic.success();
              router.back();
              return;
            } else {
              setError(
                locale === 'hi'
                  ? 'गूगल साइन-इन पूरा नहीं हो सका।'
                  : 'Google sign-in could not be completed with server.',
              );
              haptic.error();
            }
          } else {
            setError(
              locale === 'hi'
                ? 'गूगल से ऑथेंटिकेशन टोकन प्राप्त नहीं हुआ।'
                : 'No authentication token received from Google.',
            );
            haptic.error();
          }
          setGoogleLoading(false);
          return;
        }
      } catch (nativeErr: any) {
        if (
          nativeErr?.code === 'SIGN_IN_CANCELLED' ||
          nativeErr?.code === '12501' ||
          nativeErr?.message?.toLowerCase().includes('cancel')
        ) {
          setGoogleLoading(false);
          return;
        }
        console.warn('Native Google Sign-In error:', nativeErr);
        const isConfigError =
          nativeErr?.code === '10' ||
          nativeErr?.code === 'DEVELOPER_ERROR' ||
          nativeErr?.message?.includes('10');
        setError(
          isConfigError
            ? locale === 'hi'
              ? 'गूगल साइन-इन कॉन्फ़िगरेशन त्रुटि। कृपया मोबाइल OTP से लॉगिन करें।'
              : 'Google Sign-In configuration error. Please sign in with Mobile OTP.'
            : nativeErr?.message ||
                (locale === 'hi' ? 'गूगल साइन-इन विफल रहा।' : 'Google Sign-In failed.'),
        );
        setGoogleLoading(false);
        haptic.error();
        return;
      }
    }

    // 2. In Expo Go / Web Browser Auth fallback:
    if ((androidClientId || webClientId || iosClientId) && request) {
      try {
        const res = await promptAsync();
        if (res?.type === 'cancel' || res?.type === 'dismiss') {
          setGoogleLoading(false);
        }
        return;
      } catch (err: any) {
        setError(err?.message || 'Unable to open Google Sign-In.');
        setGoogleLoading(false);
        haptic.error();
        return;
      }
    }

    // 3. Fallback when Google Sign-In is completely unavailable
    setGoogleLoading(false);
    setError(
      locale === 'hi'
        ? 'गूगल साइन-इन उपलब्ध नहीं है। कृपया मोबाइल OTP से लॉगिन करें।'
        : 'Google Sign-In is unavailable on this device. Please sign in using Mobile OTP.',
    );
    haptic.warning();
  };

  const handleAppleSignIn = async () => {
    setError('');
    setAppleLoading(true);
    haptic.selection();
    try {
      const nonceBytes = Crypto.getRandomBytes(16);
      const rawNonce = Array.from(nonceBytes, b => b.toString(16).padStart(2, '0')).join('');
      const hashedNonce = await Crypto.digestStringAsync(
        Crypto.CryptoDigestAlgorithm.SHA256,
        rawNonce,
      );

      // 1. Prefer native Sign in with Apple module when linked in standalone iOS binary
      let nativeIdentityToken: string | null = null;
      try {
        const modName = 'expo-apple-authentication';
        // eslint-disable-next-line @typescript-eslint/no-require-imports, @typescript-eslint/no-var-requires
        const AppleAuth = require(modName) as any;
        if (AppleAuth && typeof AppleAuth.isAvailableAsync === 'function') {
          const available = await AppleAuth.isAvailableAsync();
          if (available) {
            const cred = await AppleAuth.signInAsync({
              requestedScopes: [0, 1],
              nonce: hashedNonce,
            });
            nativeIdentityToken = cred?.identityToken || null;
          }
        }
      } catch (nativeErr: any) {
        if (nativeErr?.code === 'ERR_REQUEST_CANCELED' || nativeErr?.code === 'ERR_CANCELED') {
          return;
        }
        // Optional native package not installed in JS bundle — fall back to OAuth session if configured
      }

      if (nativeIdentityToken) {
        const success = await signInWithApple(nativeIdentityToken, rawNonce);
        if (success) {
          haptic.success();
          router.back();
          return;
        }
      }

      // 2. Web ASWebAuthenticationSession fallback using configured Apple Services ID
      const appleClientId = process.env.EXPO_PUBLIC_APPLE_CLIENT_ID;
      if (appleClientId) {
        const redirectUri = AuthSession.makeRedirectUri({ scheme: 'turfhub-player' });
        const authUrl =
          `https://appleid.apple.com/auth/authorize?` +
          `client_id=${encodeURIComponent(appleClientId)}` +
          `&redirect_uri=${encodeURIComponent(redirectUri)}` +
          `&response_type=${encodeURIComponent('code id_token')}` +
          `&response_mode=fragment` +
          `&nonce=${encodeURIComponent(hashedNonce)}`;

        const result = await WebBrowser.openAuthSessionAsync(authUrl, redirectUri);
        if (result.type === 'cancel' || result.type === 'dismiss') {
          return;
        }
        if (result.type === 'success' && result.url) {
          const fragment = result.url.split('#')[1] || '';
          const params = new URLSearchParams(fragment);
          const idToken = params.get('id_token');
          if (idToken) {
            const success = await signInWithApple(idToken, rawNonce);
            if (success) {
              haptic.success();
              router.back();
              return;
            }
          }
        }
        throw new Error('Apple sign-in could not be completed.');
      }

      setError(
        locale === 'hi'
          ? 'Apple साइन-इन अभी कॉन्फ़िगर नहीं है। कृपया मोबाइल OTP या Google से लॉगिन करें।'
          : 'Sign in with Apple requires native Apple Auth or EXPO_PUBLIC_APPLE_CLIENT_ID.',
      );
      haptic.warning();
    } catch (err: any) {
      setError(err?.message || 'Apple sign-in failed. Please try again.');
      haptic.error();
    } finally {
      setAppleLoading(false);
    }
  };

  const { isTablet } = useResponsiveLayout();
  const isModalIosTablet = isTablet && Platform.OS === 'ios';

  return (
    <Screen edges={isModalIosTablet ? ['bottom'] : ['top', 'bottom']}>
      <Header
        title="Turf Host"
        maxWidth={520}
        rightAction={
          <TouchableOpacity
            onPress={handleClose}
            accessibilityLabel="Close"
            accessibilityRole="button"
            hitSlop={8}
            style={[
              styles.closeButton,
              { borderColor: colors.border, backgroundColor: colors.card },
            ]}
          >
            <X size={18} color={colors.foreground} />
          </TouchableOpacity>
        }
      />

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={[
            styles.container,
            { maxWidth: 480, width: '100%', alignSelf: 'center' },
          ]}
          keyboardShouldPersistTaps="handled"
        >
          {/* Hero Section (hidden during OTP deck stage so the card owns the focal composition) */}
          {!(authMode === 'phone' && step === 'otp') && (
            <View style={styles.heroSection}>
              <Text variant="title1" style={styles.title}>
                {authMode === 'phone'
                  ? t('auth.loginTitle')
                  : isEmailSignUp
                    ? 'Create Player Account'
                    : 'Sign In to Turf Host'}
              </Text>
              <Text variant="body" color={colors.mutedForeground} style={styles.subtitle}>
                {authMode === 'phone'
                  ? t('auth.loginSubtitle')
                  : isEmailSignUp
                    ? 'Register with your email to book sports turfs and track games'
                    : 'Sign in to access your bookings and court reservations'}
              </Text>
            </View>
          )}

          {/* Auth Mode Tabs (Phone vs Email) */}
          {step === 'phone' && (
            <View style={[styles.tabBar, { backgroundColor: colors.muted }]}>
              <TouchableOpacity
                onPress={() => {
                  haptic.selection();
                  setAuthMode('phone');
                  setError('');
                }}
                style={[
                  styles.tabButton,
                  authMode === 'phone' && {
                    backgroundColor: colors.card,
                    shadowColor: '#000',
                    shadowOpacity: 0.05,
                    shadowRadius: 3,
                  },
                ]}
              >
                <Phone
                  size={16}
                  color={authMode === 'phone' ? colors.primary : colors.mutedForeground}
                />
                <Text
                  variant="subheadline"
                  color={authMode === 'phone' ? colors.foreground : colors.mutedForeground}
                  style={{ fontWeight: authMode === 'phone' ? '700' : '500' }}
                >
                  Mobile OTP
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={() => {
                  haptic.selection();
                  setAuthMode('email');
                  setError('');
                }}
                style={[
                  styles.tabButton,
                  authMode === 'email' && {
                    backgroundColor: colors.card,
                    shadowColor: '#000',
                    shadowOpacity: 0.05,
                    shadowRadius: 3,
                  },
                ]}
              >
                <Mail
                  size={16}
                  color={authMode === 'email' ? colors.primary : colors.mutedForeground}
                />
                <Text
                  variant="subheadline"
                  color={authMode === 'email' ? colors.foreground : colors.mutedForeground}
                  style={{ fontWeight: authMode === 'email' ? '700' : '500' }}
                >
                  Email & Password
                </Text>
              </TouchableOpacity>
            </View>
          )}

          {/* Error message banner (OTP deck surfaces errors inline inside the deck card) */}
          {error && !(authMode === 'phone' && step === 'otp') ? (
            <View
              style={[styles.errorBanner, { backgroundColor: '#fee2e2', borderColor: '#ef4444' }]}
            >
              <Text variant="caption" color="#b91c1c" style={{ fontWeight: '600' }}>
                {error}
              </Text>
            </View>
          ) : null}

          {/* FORM SECTION */}
          {authMode === 'phone' ? (
            step === 'phone' ? (
              <View style={styles.formSection}>
                <PhoneInput
                  label={t('auth.phoneLabel')}
                  value={phoneNumber}
                  onChangeText={text => {
                    setPhoneNumber(text);
                    if (error) setError('');
                  }}
                />
                <Button
                  title={loading ? t('auth.sending') : t('auth.sendOtp')}
                  onPress={handleSendOtp}
                  loading={loading}
                  style={styles.actionButton}
                />

                <View style={styles.dividerRow}>
                  <View style={[styles.dividerLine, { backgroundColor: colors.border }]} />
                  <Text variant="caption" color={colors.mutedForeground} style={styles.dividerText}>
                    {t('auth.orContinueWith')}
                  </Text>
                  <View style={[styles.dividerLine, { backgroundColor: colors.border }]} />
                </View>

                <Button
                  title="Continue with Google"
                  variant="outline"
                  loading={googleLoading}
                  onPress={handleGoogleSignIn}
                  style={styles.socialButton}
                />

                {Platform.OS === 'ios' && (
                  <Button
                    title="Continue with Apple"
                    variant="outline"
                    loading={appleLoading}
                    onPress={handleAppleSignIn}
                    style={[styles.socialButton, { marginTop: 10 }]}
                  />
                )}
              </View>
            ) : (
              <View style={[styles.formSection, { justifyContent: 'center', paddingVertical: 12 }]}>
                <OtpDeckVerification
                  phoneDisplay={phoneNumber}
                  otp={otp}
                  onChangeOtp={val => {
                    setOtp(val);
                    if (error) setError('');
                    if (otpDeckStatus === 'error') setOtpDeckStatus('idle');
                  }}
                  onComplete={code => handleVerifyOtp(code)}
                  onResend={() => {
                    setCountdown(30);
                    setOtpDeckStatus('idle');
                    handleSendOtp();
                  }}
                  onChangePhone={() => {
                    setOtpDeckStatus('idle');
                    setError('');
                    setStep('phone');
                  }}
                  status={otpDeckStatus}
                  errorMessage={error}
                  countdown={countdown}
                  locale={locale}
                />
              </View>
            )
          ) : (
            /* Email Auth Form */
            <View style={styles.formSection}>
              {isEmailSignUp && (
                <Input
                  label="Full Name"
                  placeholder={locale === 'hi' ? 'पूरा नाम' : 'Full Name'}
                  value={fullName}
                  onChangeText={text => {
                    setFullName(text);
                    if (error) setError('');
                  }}
                  leftIcon={<UserIcon size={18} color={colors.mutedForeground} />}
                  containerStyle={{ marginBottom: 12 }}
                />
              )}

              <Input
                label="Email Address"
                placeholder={locale === 'hi' ? 'ईमेल पता' : 'name@example.com'}
                keyboardType="email-address"
                autoCapitalize="none"
                value={email}
                onChangeText={text => {
                  setEmail(text);
                  if (error) setError('');
                }}
                leftIcon={<Mail size={18} color={colors.mutedForeground} />}
                containerStyle={{ marginBottom: 12 }}
              />

              <Input
                label="Password"
                placeholder="••••••••"
                secureTextEntry
                value={password}
                onChangeText={text => {
                  setPassword(text);
                  if (error) setError('');
                }}
                leftIcon={<Lock size={18} color={colors.mutedForeground} />}
                containerStyle={{ marginBottom: 16 }}
              />

              <Button
                title={
                  loading
                    ? 'Connecting...'
                    : isEmailSignUp
                      ? 'Create Firebase Account'
                      : 'Sign In with Firebase'
                }
                onPress={handleEmailAuth}
                loading={loading}
                style={styles.actionButton}
              />

              <TouchableOpacity
                onPress={() => {
                  haptic.selection();
                  setIsEmailSignUp(!isEmailSignUp);
                  setError('');
                }}
                style={styles.toggleAuthMode}
              >
                <Text variant="subheadline" color={colors.primary} style={{ fontWeight: '600' }}>
                  {isEmailSignUp
                    ? 'Already have an account? Sign In'
                    : "Don't have an account? Create One"}
                </Text>
              </TouchableOpacity>

              <View style={styles.dividerRow}>
                <View style={[styles.dividerLine, { backgroundColor: colors.border }]} />
                <Text variant="caption" color={colors.mutedForeground} style={styles.dividerText}>
                  {t('auth.orContinueWith')}
                </Text>
                <View style={[styles.dividerLine, { backgroundColor: colors.border }]} />
              </View>

              <Button
                title="Continue with Google"
                variant="outline"
                loading={googleLoading}
                onPress={handleGoogleSignIn}
                style={styles.socialButton}
              />

              {Platform.OS === 'ios' && (
                <Button
                  title="Continue with Apple"
                  variant="outline"
                  loading={appleLoading}
                  onPress={handleAppleSignIn}
                  style={[styles.socialButton, { marginTop: 10 }]}
                />
              )}
            </View>
          )}

          <View style={styles.footerSection}>
            <Text variant="caption" color={colors.mutedForeground} align="center">
              {locale === 'hi' ? 'जारी रखकर, आप हमारी ' : 'By continuing, you agree to our '}
              <Text
                variant="caption"
                color={colors.primary}
                style={{ textDecorationLine: 'underline', fontWeight: '600' }}
                onPress={() =>
                  WebBrowser.openBrowserAsync(
                    process.env.EXPO_PUBLIC_TERMS_URL || 'https://turfhost.lfvs.in/terms',
                  ).catch(() => {})
                }
              >
                {locale === 'hi' ? 'सेवा की शर्तें' : 'Terms of Service'}
              </Text>
              {locale === 'hi' ? ' और ' : ' & '}
              <Text
                variant="caption"
                color={colors.primary}
                style={{ textDecorationLine: 'underline', fontWeight: '600' }}
                onPress={() =>
                  WebBrowser.openBrowserAsync(
                    process.env.EXPO_PUBLIC_PRIVACY_URL || 'https://turfhost.lfvs.in/privacy',
                  ).catch(() => {})
                }
              >
                {locale === 'hi' ? 'गोपनीयता नीति' : 'Privacy Policy'}
              </Text>
              {locale === 'hi' ? ' से सहमत होते हैं।' : '.'}
            </Text>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
      <InAppRecaptchaModal ref={inAppRecaptchaRef} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  container: {
    padding: 24,
    flexGrow: 1,
    justifyContent: 'space-between',
  },
  closeButton: {
    minWidth: 44,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderRadius: 22,
  },
  heroSection: {
    marginTop: 16,
    marginBottom: 20,
  },
  title: {
    marginBottom: 8,
  },
  subtitle: {
    fontSize: 15,
  },
  tabBar: {
    flexDirection: 'row',
    padding: 4,
    borderRadius: 12,
    marginBottom: 20,
    gap: 4,
  },
  tabButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    gap: 8,
    borderRadius: 8,
  },
  errorBanner: {
    borderWidth: 1,
    padding: 12,
    borderRadius: 8,
    marginBottom: 16,
  },
  formSection: {
    flex: 1,
  },
  actionButton: {
    marginTop: 8,
  },
  toggleAuthMode: {
    alignItems: 'center',
    marginTop: 16,
    paddingVertical: 8,
  },
  dividerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginVertical: 20,
  },
  dividerLine: {
    flex: 1,
    height: 1,
  },
  dividerText: {
    marginHorizontal: 12,
  },
  socialButton: {
    marginBottom: 12,
  },
  footerSection: {
    marginTop: 24,
  },
});
