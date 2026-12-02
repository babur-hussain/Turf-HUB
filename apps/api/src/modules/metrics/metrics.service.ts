import { Injectable, OnModuleInit } from '@nestjs/common';
import { Registry, collectDefaultMetrics, Counter, Histogram, Gauge } from 'prom-client';

@Injectable()
export class MetricsService implements OnModuleInit {
  private readonly registry: Registry;

  // HTTP Metrics
  public readonly httpRequestsTotal: Counter<string>;
  public readonly httpRequestDurationSeconds: Histogram<string>;

  // Business Counters
  public readonly bookingEventsTotal: Counter<string>;
  public readonly paymentOutcomesTotal: Counter<string>;
  public readonly slotHoldsTotal: Counter<string>;
  public readonly notificationDispatchesTotal: Counter<string>;

  // Resilience & Database Gauges / Counters
  public readonly mongoTransactionRetriesTotal: Counter<string>;
  public readonly circuitBreakerState: Gauge<string>;

  // Live Scoring Metrics
  public readonly scoringEventsAppendedTotal: Counter<string>;
  public readonly scoringValidationFailuresTotal: Counter<string>;
  public readonly scoringActiveSseConnections: Gauge<string>;
  public readonly scoringEventDeliveryLagSeconds: Histogram<string>;

  constructor() {
    this.registry = new Registry();

    // Default Node.js runtime metrics (CPU, Memory, Event Loop Lag)
    collectDefaultMetrics({ register: this.registry, prefix: 'turfhub_' });

    this.httpRequestsTotal = new Counter({
      name: 'turfhub_http_requests_total',
      help: 'Total number of HTTP requests processed by route and status code',
      labelNames: ['method', 'route', 'status_code'],
      registers: [this.registry],
    });

    this.httpRequestDurationSeconds = new Histogram({
      name: 'turfhub_http_request_duration_seconds',
      help: 'HTTP request duration histogram in seconds',
      labelNames: ['method', 'route', 'status_code'],
      buckets: [0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10],
      registers: [this.registry],
    });

    this.bookingEventsTotal = new Counter({
      name: 'turfhub_booking_events_total',
      help: 'Booking state transitions count by status',
      labelNames: ['status'],
      registers: [this.registry],
    });

    this.paymentOutcomesTotal = new Counter({
      name: 'turfhub_payment_outcomes_total',
      help: 'Payment gateway transaction outcomes',
      labelNames: ['status', 'mode'],
      registers: [this.registry],
    });

    this.slotHoldsTotal = new Counter({
      name: 'turfhub_slot_holds_total',
      help: 'Slot hold attempts by outcome (HELD, COLLISION, EXPIRED)',
      labelNames: ['outcome'],
      registers: [this.registry],
    });

    this.notificationDispatchesTotal = new Counter({
      name: 'turfhub_notification_dispatches_total',
      help: 'Notification dispatches by channel and delivery status',
      labelNames: ['channel', 'status'],
      registers: [this.registry],
    });

    this.mongoTransactionRetriesTotal = new Counter({
      name: 'turfhub_mongo_transaction_retries_total',
      help: 'Count of transient MongoDB transaction retries triggered',
      registers: [this.registry],
    });

    this.circuitBreakerState = new Gauge({
      name: 'turfhub_circuit_breaker_state',
      help: 'Circuit breaker state: 0 = CLOSED (healthy), 1 = HALF_OPEN, 2 = OPEN (tripped)',
      labelNames: ['vendor'],
      registers: [this.registry],
    });

    // Initialize default circuit states
    this.circuitBreakerState.set({ vendor: 'razorpay' }, 0);
    this.circuitBreakerState.set({ vendor: 'meta_whatsapp' }, 0);
    this.circuitBreakerState.set({ vendor: 'aws_ses' }, 0);

    this.scoringEventsAppendedTotal = new Counter({
      name: 'turfhub_scoring_events_appended_total',
      help: 'Total scoring events appended by sport and event type',
      labelNames: ['sport', 'type'],
      registers: [this.registry],
    });

    this.scoringValidationFailuresTotal = new Counter({
      name: 'turfhub_scoring_validation_failures_total',
      help: 'Total scoring validation failures by sport and error code',
      labelNames: ['sport', 'code'],
      registers: [this.registry],
    });

    this.scoringActiveSseConnections = new Gauge({
      name: 'turfhub_scoring_sse_connections',
      help: 'Current active scoring SSE connections on this instance',
      registers: [this.registry],
    });

    this.scoringEventDeliveryLagSeconds = new Histogram({
      name: 'turfhub_scoring_event_delivery_lag_seconds',
      help: 'Latency between event recordedAt and SSE subscriber delivery in seconds',
      buckets: [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2],
      registers: [this.registry],
    });
  }

  onModuleInit() {
    // Ready
  }

  getContentType(): string {
    return this.registry.contentType;
  }

  async getMetrics(): Promise<string> {
    return this.registry.metrics();
  }
}
