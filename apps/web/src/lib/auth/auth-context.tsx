'use client';

import * as React from 'react';
import {
  User,
  onIdTokenChanged,
  signInWithPhoneNumber,
  signInWithPopup,
  signOut as firebaseSignOut,
  ConfirmationResult,
  UserCredential,
  ApplicationVerifier,
} from 'firebase/auth';
import { auth, googleProvider } from '@/lib/firebase';
import { useQueryClient } from '@tanstack/react-query';
import { setAuthTokenProvider } from '@/lib/api/browser';

export interface UserProfile {
  id: string;
  phone?: string;
  email?: string;
  displayName?: string;
  roles: string[];
  tenantId?: string;
  status: string;
}

export interface AuthContextValue {
  user: User | null;
  profile: UserProfile | null;
  isLoading: boolean;
  currentTenantId: string | null;
  currentVenueId: string | null;
  setCurrentTenantId: (tenantId: string | null) => void;
  setCurrentVenueId: (venueId: string | null) => void;
  getIdToken: (forceRefresh?: boolean) => Promise<string | null>;
  sendPhoneOtp: (
    phoneNumber: string,
    appVerifier: ApplicationVerifier,
  ) => Promise<ConfirmationResult>;
  verifyPhoneOtp: (
    confirmation: ConfirmationResult,
    verificationCode: string,
  ) => Promise<UserCredential>;
  signInWithGoogle: () => Promise<UserCredential>;
  signOut: () => Promise<void>;
}

const AuthContext = React.createContext<AuthContextValue | null>(null);

const STORAGE_KEY_TENANT = 'turfhub_active_tenant';
const STORAGE_KEY_VENUE = 'turfhub_active_venue';

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = React.useState<User | null>(null);
  const [profile, setProfile] = React.useState<UserProfile | null>(null);
  const [isLoading, setIsLoading] = React.useState(true);
  const [currentTenantId, setCurrentTenantIdState] = React.useState<string | null>(null);
  const [currentVenueId, setCurrentVenueIdState] = React.useState<string | null>(null);

  const queryClient = useQueryClient();
  const currentTenantIdRef = React.useRef<string | null>(currentTenantId);
  currentTenantIdRef.current = currentTenantId;

  // Load active tenant/venue from session storage on mount
  React.useEffect(() => {
    if (typeof window !== 'undefined') {
      const storedTenant = sessionStorage.getItem(STORAGE_KEY_TENANT);
      const storedVenue = sessionStorage.getItem(STORAGE_KEY_VENUE);
      if (storedTenant) setCurrentTenantIdState(storedTenant);
      if (storedVenue) setCurrentVenueIdState(storedVenue);
    }
  }, []);

  const setCurrentTenantId = React.useCallback((tenantId: string | null) => {
    setCurrentTenantIdState(tenantId);
    if (typeof window !== 'undefined') {
      if (tenantId) {
        sessionStorage.setItem(STORAGE_KEY_TENANT, tenantId);
      } else {
        sessionStorage.removeItem(STORAGE_KEY_TENANT);
      }
    }
  }, []);

  const setCurrentVenueId = React.useCallback((venueId: string | null) => {
    setCurrentVenueIdState(venueId);
    if (typeof window !== 'undefined') {
      if (venueId) {
        sessionStorage.setItem(STORAGE_KEY_VENUE, venueId);
      } else {
        sessionStorage.removeItem(STORAGE_KEY_VENUE);
      }
    }
  }, []);

  // Sync token changes with Firebase and authoritative backend roles
  React.useEffect(() => {
    let cancelled = false;
    const unsubscribe = onIdTokenChanged(auth, async currentUser => {
      setUser(currentUser);

      if (currentUser) {
        setIsLoading(true);
        let roles: string[] = ['PLAYER'];
        let tenantId: string | undefined;
        let resolvedEmail = currentUser.email || undefined;
        let resolvedName = currentUser.displayName || undefined;
        let resolvedPhone = currentUser.phoneNumber || undefined;

        try {
          const tokenResult = await currentUser.getIdTokenResult();
          if (Array.isArray(tokenResult.claims.roles) && tokenResult.claims.roles.length > 0) {
            roles = tokenResult.claims.roles as string[];
          }
          tenantId = (tokenResult.claims.tenantId as string) || undefined;

          const apiBase = (
            process.env.NEXT_PUBLIC_API_URL || 'https://server.turfhub.lfvs.in/v1'
          ).replace(/\/+$/, '');
          const sessionRes = await fetch(`${apiBase}/auth/session`, {
            method: 'POST',
            headers: {
              Accept: 'application/json',
              'Content-Type': 'application/json',
              Authorization: `Bearer ${tokenResult.token}`,
            },
            body: '{}',
          });
          if (sessionRes.ok) {
            const session = (await sessionRes.json()) as {
              roles?: string[];
              memberships?: Array<{ tenantId: string }>;
              email?: string;
              name?: string;
              phone?: string;
            };
            if (Array.isArray(session.roles) && session.roles.length > 0) {
              // Trust authoritative backend session roles so revoked claims never persist
              roles = Array.from(new Set(session.roles));
            }
            if (
              !tenantId &&
              Array.isArray(session.memberships) &&
              session.memberships[0]?.tenantId
            ) {
              tenantId = session.memberships[0].tenantId;
            }
            resolvedEmail = session.email || resolvedEmail;
            resolvedName = session.name || resolvedName;
            resolvedPhone = session.phone || resolvedPhone;
          }
        } catch {
          // Retain claim-based / default PLAYER profile if backend session sync fails
        }

        if (cancelled) return;

        setProfile({
          id: currentUser.uid,
          phone: resolvedPhone,
          email: resolvedEmail,
          displayName: resolvedName,
          roles,
          tenantId,
          status: 'ACTIVE',
        });

        // Default active tenant from token/session if not yet selected
        if (tenantId && !currentTenantIdRef.current) {
          setCurrentTenantId(tenantId);
        }
      } else {
        setUser(null);
        setProfile(null);
      }

      if (!cancelled) {
        setIsLoading(false);
      }
    });

    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [setCurrentTenantId]);

  const getIdToken = React.useCallback(
    async (forceRefresh = false): Promise<string | null> => {
      if (user?.getIdToken) {
        try {
          const t = await user.getIdToken(forceRefresh);
          if (t) return t;
        } catch {
          // ignore
        }
      }
      if (auth.currentUser) {
        try {
          const t = await auth.currentUser.getIdToken(forceRefresh);
          if (t) return t;
        } catch {
          // ignore
        }
      }
      return null;
    },
    [user],
  );

  React.useEffect(() => {
    setAuthTokenProvider(getIdToken);
  }, [getIdToken]);

  const sendPhoneOtp = React.useCallback(
    async (phoneNumber: string, appVerifier: ApplicationVerifier): Promise<ConfirmationResult> => {
      return await signInWithPhoneNumber(auth, phoneNumber, appVerifier);
    },
    [],
  );

  const verifyPhoneOtp = React.useCallback(
    async (confirmation: ConfirmationResult, verificationCode: string): Promise<UserCredential> => {
      const cred = await confirmation.confirm(verificationCode);
      return cred;
    },
    [],
  );

  const signInWithGoogle = React.useCallback(async (): Promise<UserCredential> => {
    return await signInWithPopup(auth, googleProvider);
  }, []);

  const signOut = React.useCallback(async () => {
    await firebaseSignOut(auth);
    setUser(null);
    setProfile(null);
    setCurrentTenantId(null);
    setCurrentVenueId(null);
    queryClient.clear();
  }, [queryClient, setCurrentTenantId, setCurrentVenueId]);

  const value = React.useMemo(
    () => ({
      user,
      profile,
      isLoading,
      currentTenantId,
      currentVenueId,
      setCurrentTenantId,
      setCurrentVenueId,
      getIdToken,
      sendPhoneOtp,
      verifyPhoneOtp,
      signInWithGoogle,
      signOut,
    }),
    [
      user,
      profile,
      isLoading,
      currentTenantId,
      currentVenueId,
      setCurrentTenantId,
      setCurrentVenueId,
      getIdToken,
      sendPhoneOtp,
      verifyPhoneOtp,
      signInWithGoogle,
      signOut,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = React.useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an <AuthProvider>');
  }
  return context;
}
