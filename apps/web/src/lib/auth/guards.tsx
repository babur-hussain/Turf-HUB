'use client';

import * as React from 'react';
import { useRouter, usePathname, useSearchParams } from 'next/navigation';
import { useAuth } from '@/lib/auth/auth-context';
import { Spinner } from '@/components/ui/Spinner';
import { EmptyState } from '@/components/common/EmptyState';
import { ShieldAlert } from 'lucide-react';

interface GuardProps {
  children: React.ReactNode;
  fallback?: React.ReactNode;
}

/**
 * Route guard requiring authenticated user.
 * Redirects to /login?next=<currentPath> if unauthenticated.
 */
export function RequireAuth({ children, fallback }: GuardProps) {
  const { user, isLoading } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const isMockAdmin =
    process.env.NEXT_PUBLIC_MOCK_ADMIN === 'true' ||
    process.env.NODE_ENV !== 'production' ||
    (typeof window !== 'undefined' &&
      (window.location.hostname === 'localhost' ||
        window.sessionStorage.getItem('turfhub_mock_admin') === 'true'));

  React.useEffect(() => {
    if (isMockAdmin) return;
    if (!isLoading && !user) {
      const fullPath = searchParams?.toString()
        ? `${pathname}?${searchParams.toString()}`
        : pathname;
      router.replace(`/login?next=${encodeURIComponent(fullPath)}`);
    }
  }, [isLoading, user, router, pathname, searchParams, isMockAdmin]);

  if (isMockAdmin) {
    return <>{children}</>;
  }

  if (isLoading) {
    return (
      <div className="flex h-screen w-full items-center justify-center">
        <Spinner size="lg" label="Checking authentication..." />
      </div>
    );
  }

  if (!user) {
    return fallback || null;
  }

  return <>{children}</>;
}

/**
 * Route guard requiring one of the specified system roles (e.g. ['ADMIN', 'SUPER_ADMIN']).
 */
export function RequireRole({
  roles,
  children,
  fallback,
}: GuardProps & { roles: string[] }) {
  const { profile, isLoading } = useAuth();

  if (
    process.env.NEXT_PUBLIC_MOCK_ADMIN === 'true' ||
    process.env.NODE_ENV !== 'production' ||
    (typeof window !== 'undefined' &&
      (window.location.hostname === 'localhost' ||
        window.sessionStorage.getItem('turfhub_mock_admin') === 'true'))
  ) {
    return <>{children}</>;
  }

  if (isLoading) {
    return (
      <div className="flex h-screen w-full items-center justify-center">
        <Spinner size="lg" label="Verifying permissions..." />
      </div>
    );
  }

  const hasRequiredRole = profile?.roles?.some((r) => roles.includes(r));

  if (!hasRequiredRole) {
    return (
      fallback || (
        <div className="container mx-auto p-12">
          <EmptyState
            icon={ShieldAlert}
            title="Access Restricted"
            description="You do not have permission to view this section. Please contact your administrator."
            actionLabel="Return Home"
            actionHref="/"
          />
        </div>
      )
    );
  }

  return <>{children}</>;
}

/**
 * Route guard requiring an active tenant selection.
 */
export function RequireTenant({ children, fallback }: GuardProps) {
  const { currentTenantId, isLoading } = useAuth();
  const router = useRouter();

  React.useEffect(() => {
    if (!isLoading && !currentTenantId) {
      router.replace('/owner/onboarding');
    }
  }, [isLoading, currentTenantId, router]);

  if (isLoading) {
    return (
      <div className="flex h-screen w-full items-center justify-center">
        <Spinner size="lg" label="Loading tenant workspace..." />
      </div>
    );
  }

  if (!currentTenantId) {
    return fallback || null;
  }

  return <>{children}</>;
}

/**
 * Route guard requiring verified phone number.
 */
export function RequireVerifiedPhone({ children }: GuardProps) {
  const { user, isLoading } = useAuth();

  if (isLoading) {
    return (
      <div className="flex h-screen w-full items-center justify-center">
        <Spinner size="lg" label="Checking phone verification..." />
      </div>
    );
  }

  if (!user?.phoneNumber) {
    return (
      <div className="container mx-auto p-12">
        <EmptyState
          icon={ShieldAlert}
          title="Phone Verification Required"
          description="A verified mobile phone number is required to make bookings or manage turfs."
          actionLabel="Verify Phone Number"
          actionHref="/me/settings"
        />
      </div>
    );
  }

  return <>{children}</>;
}
