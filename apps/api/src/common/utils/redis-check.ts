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
