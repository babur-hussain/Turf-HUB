import React, { useMemo } from 'react';
import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client';
import { createMobileQueryClient, createMobilePersister, shouldDehydrateQuery } from './query-client';

export interface MobileQueryProviderProps {
  children: React.ReactNode;
}

export function MobileQueryProvider({ children }: MobileQueryProviderProps) {
  const queryClient = useMemo(() => createMobileQueryClient(), []);
  const persister = useMemo(() => createMobilePersister(), []);

  return (
    <PersistQueryClientProvider
      client={queryClient}
      persistOptions={{
        persister,
        dehydrateOptions: {
          shouldDehydrateQuery,
        },
      }}
    >
      {children}
    </PersistQueryClientProvider>
  );
}
