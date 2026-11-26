import { describe, it, expect, beforeAll } from 'vitest';
import { HealthService } from '../../src/health/health.service';
import { HealthController } from '../../src/health/health.controller';
import { ConfigService } from '@nestjs/config';
import { setupTestDb } from '../test-db.helper';

describe('Resilience: Health Endpoints (/health/live, /health/ready, /health/deep)', () => {
  let healthService: HealthService;
  let healthController: HealthController;

  beforeAll(async () => {
    const connection = (await setupTestDb()) as any;
    const config = new ConfigService({
      MONGO_URI: 'mongodb://localhost:27017/turfhub_test?replicaSet=rs0',
      REDIS_URL: 'redis://localhost:6379',
      PROCESS_TYPE: 'all',
    });

    healthService = new HealthService(connection, config);
    // Mock checkRedis for testing without external redis dependency
    vi.spyOn(healthService as any, 'checkRedis').mockResolvedValue({
      status: 'up',
      latencyMs: 1,
    });
    healthController = new HealthController(healthService);
  });

  it('1. GET /health/live returns HTTP 200 process status without database dependencies', () => {
    const live = healthController.getLive();
    expect(live.status).toBe('ok');
    expect(live.uptimeSeconds).toBeGreaterThanOrEqual(0);
    expect(live.timestamp).toBeDefined();
  });

  it('2. GET /health/ready checks MongoDB and Redis connectivity', async () => {
    const ready = await healthController.getReady();
    expect(ready).toBeDefined();
    expect(ready.timestamp).toBeDefined();
    expect(ready.services.mongodb).toBeDefined();
    expect(ready.services.redis).toBeDefined();
  });

  it('3. GET /health/deep reports processType, circuits, and migrations info', async () => {
    const deep = await healthController.getDeep();
    expect(deep).toBeDefined();
    expect(deep.processType).toBe('all');
    expect(deep.circuits.razorpay).toBe('CLOSED');
    expect(deep.migrations).toBeDefined();
    expect(typeof deep.migrations.appliedCount).toBe('number');
  });
});
