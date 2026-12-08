'use client';

import * as React from 'react';
import {
  User,
  onIdTokenChanged,
  signInWithPhoneNumber,
  signInWithPopup,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  updateProfile as firebaseUpdateProfile,
  signOut as firebaseSignOut,
  ConfirmationResult,
  UserCredential,
  ApplicationVerifier,
  IdTokenResult,
} from 'firebase/auth';
import { auth, googleProvider } from '@/lib/firebase';
import { setAuthTokenProvider, setTenantContextProvider } from '@/lib/api/browser';

export interface OwnerProfile {
  id: string;
  phone?: string;
  email?: string;
  displayName?: string;
  roles: string[];
  tenantId?: string;
  tenantName?: string;
  status: string;
  tenantStatus?: 'PENDING' | 'ACTIVE' | 'SUSPENDED';
  kycStatus?: 'NOT_STARTED' | 'PENDING' | 'VERIFIED' | 'REJECTED' | string;
  tenantDetails?: {
    id?: string;
    businessName?: string;
    businessType?: string;
    slug?: string;
    contactPhone?: string;
    contactEmail?: string;
    address?: {
      city?: string;
      state?: string;
      line1?: string;
      pincode?: string;
    };
    status?: 'PENDING' | 'ACTIVE' | 'SUSPENDED';
    kycStatus?: string;
    createdAt?: string;
  };
}

export interface OwnerAuthContextValue {
  user: User | null;
  profile: OwnerProfile | null;
  isLoading: boolean;
  sessionError: string | null;
  activeTenantId: string | null;
  activeVenueId: string | null;
  setActiveTenantId: (tenantId: string | null) => void;
  setActiveVenueId: (venueId: string | null) => void;
  getIdToken: (forceRefresh?: boolean) => Promise<string | null>;
  signInWithGoogle: () => Promise<UserCredential>;
  signInWithEmail: (email: string, pass: string) => Promise<UserCredential>;
  signUpWithEmail: (email: string, pass: string, name?: string) => Promise<UserCredential>;
  sendPhoneOtp: (
    phoneNumber: string,
    appVerifier: ApplicationVerifier,
  ) => Promise<ConfirmationResult>;
  verifyPhoneOtp: (
    confirmation: ConfirmationResult,
    verificationCode: string,
  ) => Promise<UserCredential>;
  signOut: () => Promise<void>;
  refreshTenantSession: () => Promise<void>;
}

const OwnerAuthContext = React.createContext<OwnerAuthContextValue | null>(null);

const STORAGE_KEY_SESSION = 'turfhub_owner_session';
const STORAGE_KEY_TENANT = 'turfhub_active_tenant';
const STORAGE_KEY_VENUE = 'turfhub_active_venue';

export function OwnerAuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = React.useState<User | null>(null);
  const [profile, setProfile] = React.useState<OwnerProfile | null>(null);
  const [activeTenantId, setActiveTenantIdState] = React.useState<string | null>(null);
  const [activeVenueId, setActiveVenueIdState] = React.useState<string | null>(null);
  const [isLoading, setIsLoading] = React.useState(true);
  const [sessionError, setSessionError] = React.useState<string | null>(null);

  // Initialize from session storage on mount
  React.useEffect(() => {
    if (typeof window !== 'undefined') {
      try {
        const storedSession = sessionStorage.getItem(STORAGE_KEY_SESSION);
        const storedTenant = sessionStorage.getItem(STORAGE_KEY_TENANT);
        const storedVenue = sessionStorage.getItem(STORAGE_KEY_VENUE);

        if (storedSession) {
          const parsed = JSON.parse(storedSession);
          if (parsed && parsed.tenantId) {
            setActiveTenantIdState(parsed.tenantId);
            setProfile(parsed);
          }
        } else if (storedTenant) {
          setActiveTenantIdState(storedTenant);
        }

        if (storedVenue) setActiveVenueIdState(storedVenue);
      } catch {
        // ignore JSON parse error
      }
    }
  }, []);

  const setActiveTenantId = React.useCallback((tenantId: string | null) => {
    setActiveTenantIdState(tenantId);
    if (typeof window !== 'undefined') {
      if (tenantId) {
        sessionStorage.setItem(STORAGE_KEY_TENANT, tenantId);
      } else {
        sessionStorage.removeItem(STORAGE_KEY_TENANT);
      }
    }
  }, []);

  const setActiveVenueId = React.useCallback((venueId: string | null) => {
    setActiveVenueIdState(venueId);
    if (typeof window !== 'undefined') {
      if (venueId) {
        sessionStorage.setItem(STORAGE_KEY_VENUE, venueId);
      } else {
        sessionStorage.removeItem(STORAGE_KEY_VENUE);
      }
    }
  }, []);

  React.useEffect(() => {
    setTenantContextProvider(() => activeTenantId);
  }, [activeTenantId]);

  // Sync session with TurfHub backend when Firebase auth changes
  const syncBackendSession = React.useCallback(
    async (currentUser: User) => {
      setSessionError(null);
      try {
        const idToken = await currentUser.getIdToken();
        const apiUrl = (
          process.env.NEXT_PUBLIC_API_URL || 'https://server.turfhub.lfvs.in/v1'
        ).replace(/\/+$/, '');

        // 1. Initialize or get session from backend
        const sessionRes = await fetch(`${apiUrl}/auth/session`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
        });

        if (!sessionRes.ok) {
          console.warn('Backend /auth/session response not OK:', sessionRes.status);
          setSessionError(
            `Unable to verify your owner session with the API server (HTTP ${sessionRes.status}).`,
          );
          return;
        }

        const userData = await sessionRes.json();
        let tenantId = userData.memberships?.[0]?.tenantId || null;
        let tenantName = '';

        // 2. If this account does not have a linked tenant yet, provision an initial facility for this owner
        if (!tenantId) {
          try {
            const rawPhone = (currentUser.phoneNumber || '').replace(/\D/g, '');
            const last10 = rawPhone.length >= 10 ? rawPhone.slice(-10) : '';
            const contactPhone =
              last10 && /^[6-9]\d{9}$/.test(last10) && last10 !== '9876543210'
                ? `+91${last10}`
                : `+9198${Math.floor(10000000 + Math.random() * 90000000)
                    .toString()
                    .slice(0, 8)}`;

            const regRes = await fetch(`${apiUrl}/owner/register`, {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${idToken}`,
              },
              body: JSON.stringify({
                businessName: currentUser.displayName
                  ? `${currentUser.displayName}'s Arena`
                  : 'Sports Facility Arena',
                businessType: 'PROPRIETORSHIP',
                contactPhone,
                contactEmail: currentUser.email || 'owner@turfhub.in',
                city: 'Bhopal',
                state: 'Madhya Pradesh',
                acceptTerms: true,
                termsVersion: '1.0',
              }),
            });

            if (regRes.ok) {
              const regData = await regRes.json();
              tenantId = regData.id || regData._id || regData.tenantId;
              tenantName = regData.businessName || 'Sports Facility Arena';

              // Refresh backend user cache so that TenantContextInterceptor recognizes the new membership immediately
              try {
                await fetch(`${apiUrl}/auth/session`, {
                  method: 'POST',
                  headers: {
                    'Content-Type': 'application/json',
                    Authorization: `Bearer ${idToken}`,
                  },
                });
              } catch {
                // ignore
              }
            } else {
              const errBody = await regRes.text();
              console.error(
                'Owner tenant auto-registration response error:',
                regRes.status,
                errBody,
              );
            }
          } catch (regErr) {
            console.error('Owner tenant auto-registration error:', regErr);
          }
        }

        // Always fetch the live tenant profile if a tenant exists
        let tenantStatus: 'PENDING' | 'ACTIVE' | 'SUSPENDED' = 'PENDING';
        let kycStatus = 'NOT_STARTED';
        let tenantDetails: OwnerProfile['tenantDetails'] = undefined;

        if (tenantId) {
          try {
            const tRes = await fetch(`${apiUrl}/owner/tenant`, {
              headers: {
                Authorization: `Bearer ${idToken}`,
                'X-Tenant-Id': tenantId,
              },
            });
            if (!tRes.ok) {
              console.warn('Failed to fetch tenant profile:', tRes.status);
              setSessionError(
                `Unable to load your facility verification status (HTTP ${tRes.status}).`,
              );
              return;
            }
            const tData = await tRes.json();
            tenantName = tData.businessName || tData.name || tenantName;
            tenantStatus = (tData.status as any) || 'PENDING';
            kycStatus = tData.kycStatus || 'NOT_STARTED';
            tenantDetails = {
              id: tData.id || tenantId,
              businessName: tData.businessName,
              businessType: tData.businessType,
              slug: tData.slug,
              contactPhone: tData.contactPhone,
              contactEmail: tData.contactEmail,
              address: tData.address,
              status: tData.status,
              kycStatus: tData.kycStatus,
              createdAt: tData.createdAt,
            };
          } catch (tErr) {
            console.error('Error fetching tenant profile:', tErr);
            setSessionError(
              'Unable to reach the TurfHub API server to verify your facility status.',
            );
            return;
          }
        }

        const newProfile: OwnerProfile = {
          id: userData.id || currentUser.uid,
          phone: currentUser.phoneNumber || userData.phone,
          email: currentUser.email || userData.email,
          displayName: currentUser.displayName || userData.name || 'Turf Owner',
          roles: userData.roles || ['OWNER'],
          tenantId: tenantId || undefined,
          tenantName: tenantName || `${currentUser.displayName || 'Owner'}'s Arena`,
          status: userData.status || 'ACTIVE',
          tenantStatus,
          kycStatus,
          tenantDetails,
        };

        setSessionError(null);
        setProfile(newProfile);
        if (tenantId) {
          setActiveTenantId(tenantId);
        }
        if (typeof window !== 'undefined') {
          sessionStorage.setItem(STORAGE_KEY_SESSION, JSON.stringify(newProfile));
          if (tenantId) sessionStorage.setItem(STORAGE_KEY_TENANT, tenantId);
        }
      } catch (err) {
        console.error('Error syncing backend session:', err);
        setSessionError(
          'Unable to connect to the TurfHub API server. Please check your connection or domain CORS settings.',
        );
      } finally {
        setIsLoading(false);
      }
    },
    [setActiveTenantId],
  );

  // Sync with real Firebase ID token
  React.useEffect(() => {
    const unsubscribe = onIdTokenChanged(auth, async currentUser => {
      setUser(currentUser);
      if (currentUser) {
        await syncBackendSession(currentUser);
      } else {
        setProfile(null);
        setSessionError(null);
        setActiveTenantIdState(null);
        setActiveVenueIdState(null);
        if (typeof window !== 'undefined') {
          sessionStorage.removeItem(STORAGE_KEY_SESSION);
          sessionStorage.removeItem(STORAGE_KEY_TENANT);
          sessionStorage.removeItem(STORAGE_KEY_VENUE);
        }
        setIsLoading(false);
      }
    });

    return () => unsubscribe();
  }, [syncBackendSession]);

  const getIdToken = React.useCallback(async (forceRefresh = false): Promise<string | null> => {
    if (auth.currentUser) {
      try {
        return await auth.currentUser.getIdToken(forceRefresh);
      } catch {
        // ignore
      }
    }
    return null;
  }, []);

  React.useEffect(() => {
    setAuthTokenProvider(getIdToken);
  }, [getIdToken]);

  const signInWithGoogle = React.useCallback(async (): Promise<UserCredential> => {
    return await signInWithPopup(auth, googleProvider);
  }, []);

  const signInWithEmail = React.useCallback(
    async (email: string, pass: string): Promise<UserCredential> => {
      return await signInWithEmailAndPassword(auth, email, pass);
    },
    [],
  );

  const signUpWithEmail = React.useCallback(
    async (email: string, pass: string, name?: string): Promise<UserCredential> => {
      const cred = await createUserWithEmailAndPassword(auth, email, pass);
      if (name && cred.user) {
        await firebaseUpdateProfile(cred.user, { displayName: name });
      }
      return cred;
    },
    [],
  );

  const sendPhoneOtp = React.useCallback(
    async (phoneNumber: string, appVerifier: ApplicationVerifier): Promise<ConfirmationResult> => {
      return await signInWithPhoneNumber(auth, phoneNumber, appVerifier);
    },
    [],
  );

  const verifyPhoneOtp = React.useCallback(
    async (confirmation: ConfirmationResult, verificationCode: string): Promise<UserCredential> => {
      return await confirmation.confirm(verificationCode);
    },
    [],
  );

  const refreshTenantSession = React.useCallback(async () => {
    if (auth.currentUser) {
      await syncBackendSession(auth.currentUser);
    }
  }, [syncBackendSession]);

  const signOut = React.useCallback(async (): Promise<void> => {
    try {
      await firebaseSignOut(auth);
    } catch {
      // ignore
    }
    setUser(null);
    setProfile(null);
    setSessionError(null);
    setActiveTenantIdState(null);
    setActiveVenueIdState(null);
    if (typeof window !== 'undefined') {
      sessionStorage.removeItem(STORAGE_KEY_SESSION);
      sessionStorage.removeItem(STORAGE_KEY_TENANT);
      sessionStorage.removeItem(STORAGE_KEY_VENUE);
      window.location.href = '/login';
    }
  }, []);

  return (
    <OwnerAuthContext.Provider
      value={{
        user,
        profile,
        isLoading,
        sessionError,
        activeTenantId,
        activeVenueId,
        setActiveTenantId,
        setActiveVenueId,
        getIdToken,
        signInWithGoogle,
        signInWithEmail,
        signUpWithEmail,
        sendPhoneOtp,
        verifyPhoneOtp,
        signOut,
        refreshTenantSession,
      }}
    >
      {children}
    </OwnerAuthContext.Provider>
  );
}

export function useOwnerAuth(): OwnerAuthContextValue {
  const context = React.useContext(OwnerAuthContext);
  if (!context) {
    throw new Error('useOwnerAuth must be used within an OwnerAuthProvider');
  }
  return context;
}
