import { describe, it, expect } from 'vitest';
import { CircuitBreaker } from '../../src/common/resilience/circuit-breaker';
import { ServiceUnavailableException } from '@nestjs/common';

describe('Resilience: Circuit Breaker State Machine & Outbound Fault Isolation', () => {
  it('1. Starts in CLOSED state and passes normal executions through', async () => {
    const cb = new CircuitBreaker({
      name: 'test_service',
      failureThreshold: 3,
      resetTimeoutMs: 100,
    });

    expect(cb.getState()).toBe('CLOSED');

    const result = await cb.execute(async () => 'hello_world');
    expect(result).toBe('hello_world');
    expect(cb.getState()).toBe('CLOSED');
  });

  it('2. Trips to OPEN state after reaching the consecutive failure threshold', async () => {
    const cb = new CircuitBreaker({
      name: 'flaky_service',
      failureThreshold: 3,
      resetTimeoutMs: 200,
    });

    for (let i = 0; i < 3; i++) {
      await expect(
        cb.execute(async () => {
          throw new Error('Upstream timeout');
        }),
      ).rejects.toThrow('Upstream timeout');
    }

    expect(cb.getState()).toBe('OPEN');

    // Subsequent calls while OPEN must fail fast with ServiceUnavailableException
    await expect(cb.execute(async () => 'should_not_run')).rejects.toThrow(
      ServiceUnavailableException,
    );
  });

  it('3. Transitions to HALF_OPEN after reset timeout and recovers to CLOSED on success', async () => {
    const cb = new CircuitBreaker({
      name: 'recovery_service',
      failureThreshold: 2,
      resetTimeoutMs: 50,
    });

    // Trip the circuit
    cb.trip();
    expect(cb.getState()).toBe('OPEN');

    // Wait for reset timeout
    await new Promise(r => setTimeout(r, 60));
    expect(cb.getState()).toBe('HALF_OPEN');

    // Next successful execution closes the circuit
    const res = await cb.execute(async () => 'healthy_again');
    expect(res).toBe('healthy_again');
    expect(cb.getState()).toBe('CLOSED');
  });
});
