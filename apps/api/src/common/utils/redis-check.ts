import Redis from 'ioredis';

/**
 * Checks if Redis server is reachable within 500ms timeout.
 * Prevents BullMQ from hanging indefinitely when Redis is not running in local dev.
 */
export async function isRedisAvailable(redisUrl?: string): Promise<boolean> {
  if (!redisUrl) return false;
  let client: Redis | undefined;
  try {
    client = new Redis(redisUrl, {
      lazyConnect: true,
      connectTimeout: 500,
      maxRetriesPerRequest: 1,
      retryStrategy: () => null,
    });
    client.on('error', () => {});
    await client.connect();
    await client.ping();
    client.disconnect();
    return true;
  } catch {
    if (client) {
      try {
        client.disconnect();
      } catch {
        // ignore disconnect cleanup errors
      }
    }
    return false;
  }
}

/**
 * Parses a Redis/Rediss URL into a BullMQ-compatible ioredis connection object,
 * preserving TLS (`rediss://`), username, password, and database index.
 */
export function buildBullMqRedisConnection(redisUrl: string): Record<string, unknown> {
  const url = new URL(redisUrl);
  const dbPath = url.pathname ? url.pathname.replace(/^\//, '') : '';
  const db = dbPath && /^\d+$/.test(dbPath) ? parseInt(dbPath, 10) : undefined;

  return {
    host: url.hostname,
    port: parseInt(url.port, 10) || 6379,
    username: url.username ? decodeURIComponent(url.username) : undefined,
    password: url.password ? decodeURIComponent(url.password) : undefined,
    ...(db !== undefined ? { db } : {}),
    ...(url.protocol === 'rediss:' ? { tls: {} } : {}),
    maxRetriesPerRequest: null,
  };
}
