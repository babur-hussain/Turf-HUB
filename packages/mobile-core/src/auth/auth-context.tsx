import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import { NativeModules } from 'react-native';
import * as WebBrowser from 'expo-web-browser';
import { tokenStorage, StoredSession } from './auth-tokens';
import { extractPhoneCallbackVerificationId, normalizeMobilePhone } from './phone-otp-helpers';
import { haptic } from '../utils/haptics';
import { firebaseConfig, getFirebaseAuth } from './firebase';
import { tryVerifyPhoneInApp } from './in-app-recaptcha';
import { notificationService } from '../notifications/notification-service';
import {
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  updateProfile,
  signInWithCredential,
  GoogleAuthProvider,
  OAuthProvider,
  PhoneAuthProvider,
  ApplicationVerifier,
  signOut as fbSignOut,
  onAuthStateChanged,
} from 'firebase/auth';

export interface AuthState {
  user: StoredSession | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  activeTenantId: string | null;
}

export interface SignInWithPhoneOptions {
  redirectUrl?: string;
  appVerifier?: ApplicationVerifier;
}

export interface AuthContextValue extends AuthState {
  signInWithPhone: (
    phone: string,
    options?: SignInWithPhoneOptions,
  ) => Promise<{ verificationId: string }>;
  confirmOtp: (verificationId: string, code: string) => Promise<boolean>;
  signInWithEmail: (email: string, password: string) => Promise<boolean>;
  signUpWithEmail: (email: string, password: string, name?: string) => Promise<boolean>;
  signInWithGoogle: (idToken?: string) => Promise<boolean>;
  signInWithApple: (identityToken: string, rawNonce?: string) => Promise<boolean>;
  setActiveTenantId: (tenantId: string | null) => Promise<void>;
  signOut: () => Promise<void>;
  refreshSession: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export interface AuthProviderProps {
  children: React.ReactNode;
  apiUrl?: string;
  phoneVerifyUrl?: string;
  phoneAuthRedirectUrl?: string;
}

export function AuthProvider({
  children,
  apiUrl = process.env.EXPO_PUBLIC_API_URL || 'https://server.turfhub.lfvs.in/v1',
  phoneVerifyUrl,
  phoneAuthRedirectUrl,
}: AuthProviderProps) {
  const [user, setUser] = useState<StoredSession | null>(null);
  const [activeTenantId, setActiveTenantIdState] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const inFlightSessionRef = useRef<{ token: string; promise: Promise<boolean> } | null>(null);
  const activeSessionUidRef = useRef<string | null>(null);

  const mapFirebaseAuthError = (err: any, fallback: string): string => {
    const code = String(err?.code || '');
    if (
      code === 'auth/invalid-credential' ||
      code === 'auth/wrong-password' ||
      code === 'auth/user-not-found'
    ) {
      return 'Invalid email or password. Please check your credentials and try again.';
    }
    if (code === 'auth/email-already-in-use') {
      return 'An account with this email already exists. Please sign in instead.';
    }
    if (code === 'auth/weak-password') {
      return 'Password must be at least 6 characters long.';
    }
    if (code === 'auth/invalid-email') {
      return 'Please enter a valid email address.';
    }
    if (code === 'auth/invalid-verification-code') {
      return 'Invalid OTP code. Please check the 6-digit SMS code and retry.';
    }
    if (code === 'auth/code-expired' || code === 'auth/session-expired') {
      return 'OTP session expired. Please request a new code.';
    }
    if (code === 'auth/too-many-requests') {
      return 'Too many attempts. Please wait a minute and try again.';
    }
    if (code === 'auth/captcha-check-failed') {
      return 'Security verification failed. Please try sending the OTP again.';
    }
    if (code === 'auth/network-request-failed') {
      return 'Network error while connecting to Firebase. Check your internet connection.';
    }
    return err?.message || fallback;
  };

  // Common routine to exchange or initialize session with backend
  const establishSession = useCallback(
    async (
      idToken: string,
      overrideEmail?: string,
      overrideName?: string,
      options?: { silent?: boolean },
    ): Promise<boolean> => {
      if (inFlightSessionRef.current && inFlightSessionRef.current.token === idToken) {
        return inFlightSessionRef.current.promise;
      }

      const task = (async (): Promise<boolean> => {
        try {
          const cleanApiUrl = apiUrl.replace(/\/+$/, '');
          let currentToken = idToken;

          let res = await fetch(`${cleanApiUrl}/auth/session`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${currentToken}`,
            },
          });

          // If backend says token expired, attempt one immediate forced refresh from Firebase
          if (res.status === 401) {
            try {
              const a = getFirebaseAuth();
              if (a?.currentUser) {
                const freshToken = await a.currentUser.getIdToken(true);
                if (freshToken && freshToken !== currentToken) {
                  currentToken = freshToken;
                  res = await fetch(`${cleanApiUrl}/auth/session`, {
                    method: 'POST',
                    headers: {
                      'Content-Type': 'application/json',
                      Authorization: `Bearer ${currentToken}`,
                    },
                  });
                }
              }
            } catch (refreshErr) {
              console.warn('Forced token refresh during establishSession failed:', refreshErr);
            }
          }

          if (!res.ok) {
            const errBody = await res.json().catch(() => null);
            const serverMsg =
              (typeof errBody?.message === 'string' && errBody.message) ||
              `Server rejected authentication (${res.status}).`;
            // Fail closed: never create a fake authenticated session if backend rejects/errors
            await tokenStorage.clearAll();
            setUser(null);
            activeSessionUidRef.current = null;
            if (!options?.silent) {
              throw new Error(serverMsg);
            }
            return false;
          }

          const data = await res.json();
          const sessionUser: StoredSession = {
            uid: data.id || data.userId || data.firebaseUid,
            phone: data.phone,
            email: overrideEmail || data.email,
            name:
              overrideName ||
              data.name ||
              (getFirebaseAuth()?.currentUser?.displayName ?? 'Turf Host Player'),
            role: (data.roles?.[0] as any) || 'PLAYER',
            tenantId: data.memberships?.[0]?.tenantId,
          };

          await tokenStorage.setAccessToken(currentToken);
          await tokenStorage.setSession(sessionUser);
          if (sessionUser.tenantId) {
            await tokenStorage.setActiveTenantId(sessionUser.tenantId);
            setActiveTenantIdState(sessionUser.tenantId);
          }

          activeSessionUidRef.current = data.firebaseUid || sessionUser.uid;
          setUser(sessionUser);
          haptic.success();
          return true;
        } catch (err) {
          console.error('Failed to establish session with backend:', err);
          if (!options?.silent) {
            throw err;
          }
          return false;
        } finally {
          if (inFlightSessionRef.current?.token === idToken) {
            inFlightSessionRef.current = null;
          }
        }
      })();

      inFlightSessionRef.current = { token: idToken, promise: task };
      return task;
    },
    [apiUrl],
  );

  // Restore stored session on mount & wire Firebase auth state listener
  useEffect(() => {
    let isMounted = true;

    async function restoreAuth() {
      try {
        const storedUser = await tokenStorage.getSession();
        const storedTenant = await tokenStorage.getActiveTenantId();

        if (storedUser && isMounted) {
          setUser(storedUser);
          setActiveTenantIdState(storedTenant || storedUser.tenantId || null);

          // Resolve fresh token proactively from Firebase currentUser if available
          let tokenToUse: string | null = null;
          try {
            const fbAuth = getFirebaseAuth();
            if (fbAuth?.currentUser) {
              tokenToUse = await fbAuth.currentUser.getIdToken();
              if (tokenToUse) {
                await tokenStorage.setAccessToken(tokenToUse);
              }
            }
          } catch {
            // Fall back to stored token
          }

          if (!tokenToUse) {
            tokenToUse = await tokenStorage.getAccessToken();
          }

          if (tokenToUse) {
            // Proactively verify/sync user session with backend in background
            establishSession(tokenToUse, undefined, undefined, { silent: true }).catch(() => {});
          }
        }
      } catch (err) {
        console.warn('Failed to restore auth session:', err);
      } finally {
        if (isMounted) setIsLoading(false);
      }
    }

    restoreAuth();

    // Firebase Auth State Listener (safely attached after mount)
    let unsubscribe = () => {};
    try {
      const a = getFirebaseAuth();
      if (a) {
        unsubscribe = onAuthStateChanged(a, async (fbUser: any) => {
          if (fbUser && isMounted) {
            try {
              if (inFlightSessionRef.current || activeSessionUidRef.current === fbUser.uid) {
                return;
              }
              const idToken = await fbUser.getIdToken();
              await establishSession(idToken, undefined, undefined, { silent: true });
            } catch (err) {
              console.warn('Could not refresh Firebase ID token on auth change:', err);
            }
          }
        });
      }
    } catch (err) {
      console.warn('Firebase onAuthStateChanged setup warning:', err);
    }

    return () => {
      isMounted = false;
      unsubscribe();
    };
  }, [establishSession]);

  // Phone OTP Flow (real Firebase reCAPTCHA verification + SMS dispatch + credential sign-in)
  const signInWithPhone = useCallback(
    async (
      phone: string,
      options?: SignInWithPhoneOptions,
    ): Promise<{ verificationId: string }> => {
      const e164Phone = normalizeMobilePhone(phone);
      if (!e164Phone) {
        throw new Error('Please enter a valid 10-digit Indian mobile number.');
      }

      const inAppResult = await tryVerifyPhoneInApp({
        e164Phone,
        firebaseConfig,
        appVerifier: options?.appVerifier,
        nativeRecaptcha: NativeModules?.TurfHubRecaptcha,
        verifyPhoneNumber: (phoneNumber, verifier) => {
          const provider = new PhoneAuthProvider(getFirebaseAuth());
          return provider.verifyPhoneNumber(phoneNumber, verifier);
        },
      });
      if (inAppResult) {
        return inAppResult;
      }

      const cleanApiUrl = apiUrl.replace(/\/+$/, '');
      const callbackUrl =
        options?.redirectUrl || phoneAuthRedirectUrl || 'turfhub-player://auth-callback';
      const defaultVerifyUrl = `${cleanApiUrl}/auth/phone-verify`;
      const verifyBase =
        phoneVerifyUrl || process.env.EXPO_PUBLIC_PHONE_VERIFY_URL || defaultVerifyUrl;
      const sep = verifyBase.includes('?') ? '&' : '?';
      const challengeUrl = `${verifyBase}${sep}phone=${encodeURIComponent(e164Phone)}&redirectUrl=${encodeURIComponent(callbackUrl)}`;

      const result = await WebBrowser.openAuthSessionAsync(challengeUrl, callbackUrl);
      if (result.type !== 'success' || !result.url) {
        throw new Error('Phone verification was cancelled.');
      }

      const verificationId = extractPhoneCallbackVerificationId(result.url);
      return { verificationId };
    },
    [apiUrl, phoneVerifyUrl, phoneAuthRedirectUrl],
  );

  const confirmOtp = useCallback(
    async (verificationId: string, code: string): Promise<boolean> => {
      try {
        const trimmedCode = (code || '').trim();
        if (!/^\d{6}$/.test(trimmedCode)) {
          throw new Error('Please enter a valid 6-digit verification code.');
        }

        if (
          !verificationId ||
          verificationId.startsWith('fb-phone-') ||
          verificationId.startsWith('mock-')
        ) {
          throw new Error('Missing valid Firebase phone verification session.');
        }

        // Verify real Firebase PhoneAuthProvider credential
        const a = getFirebaseAuth();
        const credential = PhoneAuthProvider.credential(verificationId, trimmedCode);
        const result = await signInWithCredential(a, credential);
        const idToken = await result.user.getIdToken();
        return await establishSession(idToken);
      } catch (err: any) {
        console.error('confirmOtp error:', err);
        haptic.error();
        throw new Error(mapFirebaseAuthError(err, 'Verification failed. Please retry.'));
      }
    },
    [establishSession],
  );

  // Firebase Email & Password Sign In
  const signInWithEmail = useCallback(
    async (email: string, pass: string): Promise<boolean> => {
      try {
        const a = getFirebaseAuth();
        const cred = await signInWithEmailAndPassword(a, email.trim(), pass);
        const idToken = await cred.user.getIdToken();
        return await establishSession(idToken, email.trim());
      } catch (err: any) {
        console.error('Firebase signInWithEmail error:', err);
        haptic.error();
        throw new Error(mapFirebaseAuthError(err, 'Failed to sign in with email.'));
      }
    },
    [establishSession],
  );

  // Firebase Email & Password Sign Up
  const signUpWithEmail = useCallback(
    async (email: string, pass: string, name?: string): Promise<boolean> => {
      try {
        const a = getFirebaseAuth();
        const cred = await createUserWithEmailAndPassword(a, email.trim(), pass);
        if (name && cred.user) {
          await updateProfile(cred.user, { displayName: name }).catch(() => {});
        }
        const idToken = await cred.user.getIdToken();
        return await establishSession(idToken, email.trim(), name);
      } catch (err: any) {
        console.error('Firebase signUpWithEmail error:', err);
        haptic.error();
        throw new Error(mapFirebaseAuthError(err, 'Failed to create account with email.'));
      }
    },
    [establishSession],
  );

  // Firebase Google Sign In
  const signInWithGoogle = useCallback(
    async (idToken?: string): Promise<boolean> => {
      try {
        if (!idToken) {
          throw new Error('No Google ID token provided.');
        }
        const a = getFirebaseAuth();
        const cred = GoogleAuthProvider.credential(idToken);
        const userCred = await signInWithCredential(a, cred);
        const freshToken = await userCred.user.getIdToken(true);
        return await establishSession(freshToken);
      } catch (err: any) {
        console.error('Firebase signInWithGoogle error:', err?.code, err?.message);
        haptic.error();
        throw err;
      }
    },
    [establishSession],
  );

  const signInWithApple = useCallback(
    async (identityToken: string, rawNonce?: string): Promise<boolean> => {
      try {
        if (!identityToken) {
          throw new Error('No Apple identity token provided.');
        }
        const a = getFirebaseAuth();
        const provider = new OAuthProvider('apple.com');
        const cred = provider.credential({
          idToken: identityToken,
          ...(rawNonce ? { rawNonce } : {}),
        });
        const userCred = await signInWithCredential(a, cred);
        const freshToken = await userCred.user.getIdToken(true);
        return await establishSession(freshToken);
      } catch (err: any) {
        console.error('Firebase signInWithApple error:', err?.code, err?.message);
        haptic.error();
        throw err;
      }
    },
    [establishSession],
  );

  const setActiveTenantId = useCallback(async (tenantId: string | null) => {
    await tokenStorage.setActiveTenantId(tenantId);
    setActiveTenantIdState(tenantId);
  }, []);

  const signOut = useCallback(async () => {
    await notificationService.unregisterCurrentToken().catch(() => {});
    try {
      const a = getFirebaseAuth();
      if (a) {
        await fbSignOut(a).catch(() => {});
      }
    } finally {
      await tokenStorage.clearAll();
      activeSessionUidRef.current = null;
      setUser(null);
      setActiveTenantIdState(null);
      haptic.selection();
    }
  }, []);

  const refreshSession = useCallback(async () => {
    const a = getFirebaseAuth();
    if (a?.currentUser) {
      try {
        const freshToken = await a.currentUser.getIdToken(true);
        await establishSession(freshToken);
        return;
      } catch (err) {
        console.warn('Could not refresh Firebase token:', err);
      }
    }

    const token = await tokenStorage.getAccessToken();
    if (!token) {
      await signOut();
    }
  }, [establishSession, signOut]);

  const value: AuthContextValue = {
    user,
    isLoading,
    isAuthenticated: !!user,
    activeTenantId,
    signInWithPhone,
    confirmOtp,
    signInWithEmail,
    signUpWithEmail,
    signInWithGoogle,
    signInWithApple,
    setActiveTenantId,
    signOut,
    refreshSession,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return ctx;
}
