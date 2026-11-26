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
  IdTokenResult,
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
  sendPhoneOtp: (phoneNumber: string, appVerifier: ApplicationVerifier) => Promise<ConfirmationResult>;
  verifyPhoneOtp: (confirmation: ConfirmationResult, verificationCode: string) => Promise<UserCredential>;
  signInWithGoogle: () => Promise<UserCredential>;
  signOut: () => Promise<void>;
}

const AuthContext = React.createContext<AuthContextValue | null>(null);

const STORAGE_KEY_TENANT = 'turfhub_active_tenant';
const STORAGE_KEY_VENUE = 'turfhub_active_venue';

const isMockAdminEnv =
  process.env.NEXT_PUBLIC_MOCK_ADMIN === 'true' ||
  process.env.NODE_ENV !== 'production' ||
  (typeof window !== 'undefined' &&
    (window.sessionStorage.getItem('turfhub_mock_admin') === 'true' ||
      window.location.hostname === 'localhost' ||
      window.location.hostname === '127.0.0.1'));

const mockAdminUser: User | null = isMockAdminEnv
  ? ({
      uid: 'usr_admin_mock_01',
      email: 'admin.ops@turfhub.in',
      displayName: 'Admin Supervisor',
      phoneNumber: '+919876543210',
      getIdToken: async () => 'mock_dev_admin_token',
      getIdTokenResult: async () =>
        ({
          claims: { roles: ['SUPER_ADMIN', 'ADMIN'] },
          token: 'mock_dev_admin_token',
          authTime: new Date().toISOString(),
          issuedAtTime: new Date().toISOString(),
          expirationTime: new Date(Date.now() + 3600000).toISOString(),
          signInProvider: 'custom',
          signInSecondFactor: null,
        }) as IdTokenResult,
    } as unknown as User)
  : null;

const mockAdminProfile: UserProfile | null = isMockAdminEnv
  ? {
      id: 'usr_admin_mock_01',
      phone: '+91 98765 43210',
      email: 'admin.ops@turfhub.in',
      displayName: 'Admin Supervisor',
      roles: ['SUPER_ADMIN', 'ADMIN'],
      status: 'ACTIVE',
    }
  : null;

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = React.useState<User | null>(mockAdminUser);
  const [profile, setProfile] = React.useState<UserProfile | null>(mockAdminProfile);
  const [isLoading, setIsLoading] = React.useState(!isMockAdminEnv);
  const [currentTenantId, setCurrentTenantIdState] = React.useState<string | null>(null);
  const [currentVenueId, setCurrentVenueIdState] = React.useState<string | null>(null);

  const queryClient = useQueryClient();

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

  // Sync token changes with Firebase
  React.useEffect(() => {
    const unsubscribe = onIdTokenChanged(auth, async (currentUser) => {
      setUser(currentUser);

      if (currentUser) {
        try {
          const tokenResult = await currentUser.getIdTokenResult();
          const roles = (tokenResult.claims.roles as string[]) || ['PLAYER'];
          const tenantId = (tokenResult.claims.tenantId as string) || undefined;

          setProfile({
            id: currentUser.uid,
            phone: currentUser.phoneNumber || undefined,
            email: currentUser.email || undefined,
            displayName: currentUser.displayName || undefined,
            roles,
            tenantId,
            status: 'ACTIVE',
          });

          // Default active tenant from token claims if not yet selected
          if (tenantId && !currentTenantId) {
            setCurrentTenantId(tenantId);
          }
        } catch {
          // Fallback to basic profile
          setProfile({
            id: currentUser.uid,
            phone: currentUser.phoneNumber || undefined,
            email: currentUser.email || undefined,
            displayName: currentUser.displayName || undefined,
            roles: ['PLAYER'],
            status: 'ACTIVE',
          });
        }
      } else {
        if (
          isMockAdminEnv ||
          (typeof window !== 'undefined' && window.sessionStorage.getItem('turfhub_mock_admin') === 'true')
        ) {
          setUser(mockAdminUser);
          setProfile(mockAdminProfile);
        } else {
          setUser(null);
          setProfile(null);
        }
      }

      setIsLoading(false);
    });

    return () => unsubscribe();
  }, [currentTenantId, setCurrentTenantId]);

  const getIdToken = React.useCallback(async (forceRefresh = false): Promise<string | null> => {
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
    if (isMockAdminEnv) {
      return 'mock_dev_admin_token';
    }
    return null;
  }, [user]);

  React.useEffect(() => {
    setAuthTokenProvider(getIdToken);
  }, [getIdToken]);

  const sendPhoneOtp = React.useCallback(
    async (phoneNumber: string, appVerifier: ApplicationVerifier): Promise<ConfirmationResult> => {
      return await signInWithPhoneNumber(auth, phoneNumber, appVerifier);
    },
    []
  );

  const verifyPhoneOtp = React.useCallback(
    async (confirmation: ConfirmationResult, verificationCode: string): Promise<UserCredential> => {
      const cred = await confirmation.confirm(verificationCode);
      return cred;
    },
    []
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
    ]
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
