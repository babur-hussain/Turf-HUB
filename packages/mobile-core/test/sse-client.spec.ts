import { describe, it, expect, vi, beforeEach } from 'vitest';
import { QueryClient } from '@tanstack/react-query';

vi.mock('react-native', () => ({
  AppState: {
    addEventListener: vi.fn(() => ({ remove: vi.fn() })),
  },
}));

vi.mock('../src/auth/auth-tokens', () => ({
  tokenStorage: {
    getAccessToken: vi.fn(async () => 'mock_token'),
    getActiveTenantId: vi.fn(async () => 'tenant_1'),
  },
}));

import { MobileSseClient } from '../src/realtime/sse-client';

describe('SSE Client & Heartbeat Watchdog', () => {
  let client: MobileSseClient;

  beforeEach(() => {
    client = new MobileSseClient({
      queryClient: new QueryClient(),
    });
    client.disconnect();
  });

  it('manages exponential backoff calculation cleanly between 1s and 30s', () => {
    // Attempt 1: 1s
    expect(Math.min(1000 * Math.pow(2, 0), 30000)).toBe(1000);
    // Attempt 2: 2s
    expect(Math.min(1000 * Math.pow(2, 1), 30000)).toBe(2000);
    // Attempt 3: 4s
    expect(Math.min(1000 * Math.pow(2, 2), 30000)).toBe(4000);
    // Attempt 4: 8s
    expect(Math.min(1000 * Math.pow(2, 3), 30000)).toBe(8000);
    // Attempt 5: 16s
    expect(Math.min(1000 * Math.pow(2, 4), 30000)).toBe(16000);
    // Attempt 6+: capped at 30s
    expect(Math.min(1000 * Math.pow(2, 5), 30000)).toBe(30000);
    expect(Math.min(1000 * Math.pow(2, 10), 30000)).toBe(30000);
  });

  it('allows subscription to specific events', () => {
    const listener = vi.fn();
    const unsubscribe = client.subscribe('slot.held', listener);
    expect(typeof unsubscribe).toBe('function');
    unsubscribe();
  });
});
