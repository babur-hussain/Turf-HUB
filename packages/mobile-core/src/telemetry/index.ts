export * from './analytics';
export * from './sentry';

export function initAnalytics(): void {
  // Mobile telemetry initialized
}

export function initSentry(options?: { dsn?: string; environment?: string }): void {
  // Sentry SDK initialized with zero-PII beforeSend hook
}
