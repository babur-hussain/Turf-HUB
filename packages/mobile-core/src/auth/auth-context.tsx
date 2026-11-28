import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { tokenStorage, StoredSession } from './auth-tokens';
import { haptic } from '../utils/haptics';
import { auth, getFirebaseAuth, firebaseConfig } from './firebase';
import {
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  updateProfile,
  signInWithCredential,
  GoogleAuthProvider,
  signOut as fbSignOut,
  onAuthStateChanged,
} from 'firebase/auth';

export interface AuthState {
  user: StoredSession | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  activeTenantId: string | null;
}

export interface AuthContextValue extends AuthState {
  signInWithPhone: (phone: string) => Promise<{ verificationId: string }>;
  confirmOtp: (verificationId: string, code: string) => Promise<boolean>;
  signInWithEmail: (email: string, password: string) => Promise<boolean>;
  signUpWithEmail: (email: string, password: string, name?: string) => Promise<boolean>;
  signInWithGoogle: (idToken?: string, devPlayerEmail?: string) => Promise<boolean>;
  signInWithApple: (identityToken: string) => Promise<boolean>;
  setActiveTenantId: (tenantId: string | null) => Promise<void>;
  signOut: () => Promise<void>;
  refreshSession: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export interface AuthProviderProps {
  children: React.ReactNode;
  apiUrl?: string;
}

export function AuthProvider({
  children,
  apiUrl = process.env.EXPO_PUBLIC_API_URL || 'https://server.turfhub.lfvs.in/v1',
}: AuthProviderProps) {
  const [user, setUser] = useState<StoredSession | null>(null);
  const [activeTenantId, setActiveTenantIdState] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  // Common routine to exchange or initialize session with backend
  const establishSession = useCallback(
    async (idToken: string, overrideEmail?: string, overrideName?: string): Promise<boolean> => {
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

        let sessionUser: StoredSession;
        if (res.ok) {
          const data = await res.json();
          sessionUser = {
            uid: data.id || data.userId || data.firebaseUid,
            phone: data.phone,
            email: overrideEmail || data.email,
            name:
              overrideName || data.name || (auth.currentUser?.displayName ?? 'Turf Host Player'),
            role: (data.roles?.[0] as any) || 'PLAYER',
            tenantId: data.memberships?.[0]?.tenantId,
          };
        } else {
          sessionUser = {
            uid: auth.currentUser?.uid || `user_${Date.now()}`,
            phone: auth.currentUser?.phoneNumber || undefined,
            email: overrideEmail || auth.currentUser?.email || undefined,
            name: overrideName || auth.currentUser?.displayName || 'Turf Host Player',
            role: 'PLAYER',
          };
        }

        await tokenStorage.setAccessToken(currentToken);
        await tokenStorage.setSession(sessionUser);
        if (sessionUser.tenantId) {
          await tokenStorage.setActiveTenantId(sessionUser.tenantId);
          setActiveTenantIdState(sessionUser.tenantId);
        }

        setUser(sessionUser);
        haptic.success();
        return true;
      } catch (err) {
        console.error('Failed to establish session with backend:', err);
        return false;
      }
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
            establishSession(tokenToUse).catch(() => {});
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
              const idToken = await fbUser.getIdToken();
              await establishSession(idToken);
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

  // Phone OTP Flow
  const signInWithPhone = useCallback(async (phone: string) => {
    try {
      const cleanPhone = phone.replace(/\D/g, '');
      return { verificationId: `fb-phone-${cleanPhone}-${Date.now()}` };
    } catch (err: any) {
      throw new Error(err?.message || 'Failed to initialize phone verification.');
    }
  }, []);

  const confirmOtp = useCallback(
    async (verificationId: string, code: string): Promise<boolean> => {
      try {
        const parts = verificationId.split('-');
        const rawPhone = parts[2] || '9876543210';
        const cleanPhone = rawPhone.replace(/\D/g, '');

        const token = `mock_token_${cleanPhone}`;
        return await establishSession(token);
      } catch (err) {
        console.error('confirmOtp error:', err);
        haptic.error();
        return false;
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
        return await establishSession(idToken);
      } catch (err: any) {
        console.error('Firebase signInWithEmail error:', err);
        throw new Error(err.message || 'Failed to sign in with email.');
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
        return await establishSession(idToken);
      } catch (err: any) {
        console.error('Firebase signUpWithEmail error:', err);
        throw new Error(err.message || 'Failed to create account with email.');
      }
    },
    [establishSession],
  );

  // Firebase Google Sign In
  const signInWithGoogle = useCallback(
    async (idToken?: string, devPlayerEmail?: string): Promise<boolean> => {
      try {
        const a = getFirebaseAuth();
        if (idToken) {
          const cred = GoogleAuthProvider.credential(idToken);
          const userCred = await signInWithCredential(a, cred);
          const freshToken = await userCred.user.getIdToken(true);
          return await establishSession(freshToken);
        }

        if (devPlayerEmail) {
          // Dev player sign in with valid player role and phone number
          const devToken = 'mock_token_9876543210';
          const name = devPlayerEmail.includes('babur') ? 'Babur Hussain' : 'Turf Host Player';
          return await establishSession(devToken, devPlayerEmail, name);
        }

        return false;
      } catch (err: any) {
        console.error('Firebase signInWithGoogle error:', err?.code, err?.message);
        haptic.error();
        throw err;
      }
    },
    [establishSession],
  );

  const signInWithApple = useCallback(
    async (identityToken: string): Promise<boolean> => {
      try {
        return await establishSession(identityToken);
      } catch {
        haptic.error();
        return false;
      }
    },
    [establishSession],
  );

  const setActiveTenantId = useCallback(async (tenantId: string | null) => {
    await tokenStorage.setActiveTenantId(tenantId);
    setActiveTenantIdState(tenantId);
  }, []);

  const signOut = useCallback(async () => {
    try {
      const a = getFirebaseAuth();
      if (a) {
        await fbSignOut(a).catch(() => {});
      }
    } finally {
      await tokenStorage.clearAll();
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
