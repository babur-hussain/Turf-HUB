import { describe, it, expect, vi } from 'vitest';
import mongoose from 'mongoose';
import { setupTestDb } from '../test-db.helper';
import { withTransactionRetry } from '../../src/database/database.module';

describe('Resilience: MongoDB Transaction Retries & Transient Error Handling', () => {
  let connection: mongoose.Connection;

  it('1. Executes successful transaction on first attempt', async () => {
    connection = (await setupTestDb()) as any;
    let executionCount = 0;

    const result = await withTransactionRetry(
      connection,
      async (session) => {
        executionCount++;
        expect(session).toBeDefined();
        return 'success_val';
      },
      { maxRetries: 3, initialDelayMs: 10 },
    );

    expect(result).toBe('success_val');
    expect(executionCount).toBe(1);
  });

  it('2. Transparently retries and recovers from simulated TransientTransactionError', async () => {
    let attempts = 0;

    // Simulate transient error on first 2 attempts, then succeed on 3rd attempt
    const mockConnection: any = {
      startSession: vi.fn().mockImplementation(async () => {
        return {
          withTransaction: async (fn: () => Promise<void>) => {
            attempts++;
            if (attempts < 3) {
              const transientErr: any = new Error('WriteConflict in transaction');
              transientErr.code = 112; // MongoDB WriteConflict code
              transientErr.hasErrorLabel = (label: string) =>
                label === 'TransientTransactionError';
              throw transientErr;
            }
            await fn();
          },
          endSession: vi.fn(),
        };
      }),
    };

    const result = await withTransactionRetry(
      mockConnection,
      async () => {
        return 'recovered_after_retry';
      },
      { maxRetries: 4, initialDelayMs: 10, maxDelayMs: 50 },
    );

    expect(result).toBe('recovered_after_retry');
    expect(attempts).toBe(3);
  });

  it('3. Throws immediately on permanent, non-transient error without unnecessary retries', async () => {
    let attempts = 0;

    const mockConnection: any = {
      startSession: vi.fn().mockImplementation(async () => {
        return {
          withTransaction: async () => {
            attempts++;
            throw new Error('CastError: Permanent schema validation error');
          },
          endSession: vi.fn(),
        };
      }),
    };

    await expect(
      withTransactionRetry(
        mockConnection,
        async () => {
          return 'should_not_reach';
        },
        { maxRetries: 3, initialDelayMs: 10 },
      ),
    ).rejects.toThrow('CastError: Permanent schema validation error');

    expect(attempts).toBe(1);
  });
});
