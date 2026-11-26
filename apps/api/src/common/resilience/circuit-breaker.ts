import { ServiceUnavailableException, Logger } from '@nestjs/common';

export interface CircuitBreakerOptions {
  name: string;
  failureThreshold?: number; // Consecutive failures before opening circuit (default: 5)
  resetTimeoutMs?: number;   // Time in open state before half-open attempt (default: 30000)
  callTimeoutMs?: number;    // Execution timeout for outbound calls (default: 10000)
}

export type CircuitState = 'CLOSED' | 'OPEN' | 'HALF_OPEN';

export class CircuitBreaker {
  private readonly logger: Logger;
  private state: CircuitState = 'CLOSED';
  private failureCount = 0;
  private lastFailureTime = 0;

  private readonly failureThreshold: number;
  private readonly resetTimeoutMs: number;
  private readonly callTimeoutMs: number;

  constructor(private readonly options: CircuitBreakerOptions) {
    this.logger = new Logger(`CircuitBreaker:${options.name}`);
    this.failureThreshold = options.failureThreshold || 5;
    this.resetTimeoutMs = options.resetTimeoutMs || 30000;
    this.callTimeoutMs = options.callTimeoutMs || 10000;
  }

  getState(): CircuitState {
    if (this.state === 'OPEN') {
      if (Date.now() - this.lastFailureTime > this.resetTimeoutMs) {
        this.state = 'HALF_OPEN';
      }
    }
    return this.state;
  }

  check(): void {
    const currentState = this.getState();
    if (currentState === 'OPEN') {
      throw new ServiceUnavailableException({
        code: `${this.options.name.toUpperCase()}_CIRCUIT_OPEN`,
        message: `Outbound service "${this.options.name}" is temporarily unavailable (circuit breaker open).`,
      });
    }
  }

  recordSuccess(): void {
    if (this.state === 'HALF_OPEN' || this.failureCount > 0) {
      this.logger.log(`Circuit for "${this.options.name}" closed after successful recovery.`);
    }
    this.state = 'CLOSED';
    this.failureCount = 0;
    this.lastFailureTime = 0;
  }

  recordFailure(error?: unknown): void {
    this.failureCount++;
    this.lastFailureTime = Date.now();

    if (this.state === 'HALF_OPEN' || this.failureCount >= this.failureThreshold) {
      this.state = 'OPEN';
      this.logger.error(
        `Circuit for "${this.options.name}" TRIPPED OPEN (${this.failureCount} consecutive failures). Error: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }

  trip(): void {
    this.state = 'OPEN';
    this.failureCount = this.failureThreshold;
    this.lastFailureTime = Date.now();
  }

  reset(): void {
    this.recordSuccess();
  }

  /**
   * Executes an asynchronous outbound action with circuit-breaker protection and timeout.
   */
  async execute<T>(fn: () => Promise<T>): Promise<T> {
    this.check();

    const timeoutPromise = new Promise<never>((_, reject) => {
      const timer = setTimeout(() => {
        reject(
          new Error(
            `Outbound call to "${this.options.name}" timed out after ${this.callTimeoutMs}ms`,
          ),
        );
      }, this.callTimeoutMs);
      timer.unref?.();
    });

    try {
      const result = await Promise.race([fn(), timeoutPromise]);
      this.recordSuccess();
      return result;
    } catch (err) {
      this.recordFailure(err);
      throw err;
    }
  }
}
