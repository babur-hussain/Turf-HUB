'use client';

import * as React from 'react';
import { useRouter, usePathname } from 'next/navigation';
import { useOwnerAuth } from '@/lib/auth/auth-context';
import { Spinner } from '@/components/ui/Spinner';

interface RequireOwnerAuthProps {
  children: React.ReactNode;
}

export function RequireOwnerAuth({ children }: RequireOwnerAuthProps) {
  const { user, isLoading } = useOwnerAuth();
  const router = useRouter();
  const pathname = usePathname();

  React.useEffect(() => {
    // Strictly require authentication - if no user session exists, redirect to /login
    if (!isLoading && !user) {
      router.replace(`/login?next=${encodeURIComponent(pathname)}`);
    }
  }, [isLoading, user, router, pathname]);

  if (isLoading) {
    return (
      <div className="flex h-screen w-full items-center justify-center bg-background">
        <Spinner size="lg" label="Authenticating Owner Portal..." />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="flex h-screen w-full items-center justify-center bg-background">
        <Spinner size="lg" label="Redirecting to Sign In..." />
      </div>
    );
  }

  return <>{children}</>;
}
