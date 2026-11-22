import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { Test, TestingModule } from '@nestjs/testing';
import { ConfigModule } from '@nestjs/config';
import { getConnectionToken, getModelToken } from '@nestjs/mongoose';
import { Connection, Model, Types } from 'mongoose';
import { ConflictException, UnprocessableEntityException } from '@nestjs/common';
import { DatabaseModule } from '../../src/database/database.module';
import { IdempotencyModule } from '../../src/modules/idempotency/idempotency.module';
import { IdempotencyService } from '../../src/modules/idempotency/services/idempotency.service';
import {
  IdempotencyKey,
  IdempotencyKeyDocument,
} from '../../src/modules/idempotency/schemas/idempotency-key.schema';

describe('Idempotency Infrastructure Tests', () => {
  let moduleRef: TestingModule;
  let service: IdempotencyService;
  let model: Model<IdempotencyKeyDocument>;
  let connection: Connection;

  beforeEach(async () => {
    moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          isGlobal: true,
          envFilePath: ['.env.test', '.env'],
        }),
        DatabaseModule,
        IdempotencyModule,
      ],
    }).compile();

    service = moduleRef.get<IdempotencyService>(IdempotencyService);
    model = moduleRef.get<Model<IdempotencyKeyDocument>>(getModelToken(IdempotencyKey.name));
    connection = moduleRef.get<Connection>(getConnectionToken());

    await model.deleteMany({});
  });

  afterEach(async () => {
    await model.deleteMany({});
    await moduleRef.close();
  });

  it('creates a new in-flight lock and saves completed response', async () => {
    const userId = new Types.ObjectId().toString();
    const key = `key_${Date.now()}`;
    const payload = { groundId: '123', slotIds: ['s1'] };

    const firstCall = await service.lockOrCheck(userId, key, '/v1/bookings', payload);
    expect(firstCall.isReplay).toBe(false);
    expect(firstCall.saveResponse).toBeDefined();

    // Save response
    await firstCall.saveResponse!(201, { bookingId: 'b_123', status: 'PENDING_PAYMENT' });

    // Same key + same payload -> cache hit replay
    const replayCall = await service.lockOrCheck(userId, key, '/v1/bookings', payload);
    expect(replayCall.isReplay).toBe(true);
    expect(replayCall.statusCode).toBe(201);
    expect(replayCall.responseBody).toEqual({ bookingId: 'b_123', status: 'PENDING_PAYMENT' });
  });

  it('rejects same key with different payload with 422 IDEMPOTENCY_KEY_REUSED', async () => {
    const userId = new Types.ObjectId().toString();
    const key = `key_${Date.now()}`;
    const payloadA = { groundId: '123', slotIds: ['s1'] };
    const payloadB = { groundId: '123', slotIds: ['s2'] };

    const firstCall = await service.lockOrCheck(userId, key, '/v1/bookings', payloadA);
    await firstCall.saveResponse!(201, { success: true });

    await expect(service.lockOrCheck(userId, key, '/v1/bookings', payloadB)).rejects.toThrow(
      UnprocessableEntityException,
    );
  });

  it('rejects concurrent request with same key with 409 IDEMPOTENCY_KEY_LOCKED', async () => {
    const userId = new Types.ObjectId().toString();
    const key = `key_concurrent_${Date.now()}`;
    const payload = { groundId: '123' };

    // Acquire lock
    await service.lockOrCheck(userId, key, '/v1/bookings', payload);

    // Second in-flight request before completion
    await expect(service.lockOrCheck(userId, key, '/v1/bookings', payload)).rejects.toThrow(
      ConflictException,
    );
  });

  it('has a 24-hour TTL index configured on createdAt', async () => {
    const indexes = await model.collection.indexes();
    const ttlIndex = indexes.find(
      idx => idx.key.createdAt === 1 && idx.expireAfterSeconds === 86400,
    );
    expect(ttlIndex).toBeDefined();
  });
});
