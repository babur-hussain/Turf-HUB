import { ApiClient } from '@turfhub/api-client';

/**
 * Server-side API Client for React Server Components (RSC) and server actions.
 * Fetches public catalog and venue data during server rendering.
 */
export function getServerApiClient(): ApiClient {
  const baseUrl =
    process.env.INTERNAL_API_URL ||
    process.env.NEXT_PUBLIC_API_URL ||
    'https://server.turfhub.lfvs.in/v1';

  return new ApiClient({
    baseUrl,
  });
}
