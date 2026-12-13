import { describe, it, expect, vi, afterEach } from 'vitest';
import { ApiClient, AuthError } from '@turfhub/api-client';

describe('ApiClient 401 Token Refresh & Retry', () => {
  const originalFetch = globalThis.fetch;

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it('refreshes token on first 401 and retries request once with updated Bearer token', async () => {
    let token = 'expired-token';
    const onUnauthorized = vi.fn().mockImplementation(async () => {
      token = 'fresh-token';
    });

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ code: 'UNAUTHORIZED', message: 'Token expired' }), {
          status: 401,
          headers: { 'Content-Type': 'application/json' },
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ ok: true, id: 'bk_1' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      );
    globalThis.fetch = fetchMock as typeof fetch;

    const client = new ApiClient({
      baseUrl: 'https://server.turfhub.lfvs.in/v1',
      getToken: async () => token,
      onUnauthorized,
    });

    const result = await client.get('/bookings/bk_1');
    expect(result).toEqual({ ok: true, id: 'bk_1' });
    expect(onUnauthorized).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[1]?.[1]?.headers).toMatchObject({
      Authorization: 'Bearer fresh-token',
    });
  });

  it('throws AuthError without looping if the retried request also returns 401', async () => {
    const onUnauthorized = vi.fn().mockResolvedValue(undefined);
    const fetchMock = vi.fn().mockImplementation(
      async () =>
        new Response(JSON.stringify({ code: 'UNAUTHORIZED', message: 'Still unauthorized' }), {
          status: 401,
          headers: { 'Content-Type': 'application/json' },
        }),
    );
    globalThis.fetch = fetchMock as typeof fetch;

    const client = new ApiClient({
      baseUrl: 'https://server.turfhub.lfvs.in/v1',
      getToken: async () => 'token-v2',
      onUnauthorized,
    });

    await expect(client.get('/bookings/bk_1')).rejects.toBeInstanceOf(AuthError);
    expect(onUnauthorized).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
