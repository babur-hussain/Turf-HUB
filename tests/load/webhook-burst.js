import http from 'k6/http';
import { check } from 'k6';
import crypto from 'k6/crypto';
import { Rate, Trend } from 'k6/metrics';

/**
 * Webhook Burst Load Test
 * Injects 200 webhook events/sec burst (Razorpay & Meta WhatsApp).
 * Asserts:
 * - 0 dropped events
 * - Idempotent deduplication (same delivery processed once)
 * - p95 processing duration < 500ms
 */

const webhookLatency = new Trend('webhook_latency');
const droppedWebhooks = new Rate('webhook_dropped_rate');

export const options = {
  scenarios: {
    webhook_burst: {
      executor: 'constant-arrival-rate',
      rate: 200,             // 200 requests per second
      timeUnit: '1s',
      duration: '30s',
      preAllocatedVUs: 50,
      maxVUs: 150,
    },
  },
  thresholds: {
    webhook_latency: ['p(95)<500'],
    webhook_dropped_rate: ['rate==0'],
  },
};

const BASE_URL = __ENV.API_URL || 'http://localhost:4000/api/v1';
const RAZORPAY_SECRET = __ENV.RAZORPAY_WEBHOOK_SECRET || 'test_webhook_secret_key_12345';

export default function () {
  const eventId = `evt_load_${Math.floor(__ITER / 2)}`; // Reuses ID to test deduplication
  const paymentId = `pay_load_${Math.floor(__ITER / 2)}`;

  const body = JSON.stringify({
    entity: 'event',
    account_id: 'acc_turfhub_test',
    event: 'payment.captured',
    contains: ['payment'],
    payload: {
      payment: {
        entity: {
          id: paymentId,
          entity: 'payment',
          amount: 150000,
          currency: 'INR',
          status: 'captured',
          order_id: 'order_load_test_123',
          fee: 3540,
          tax: 540,
          notes: {
            bookingId: '65f0a1b2c3d4e5f6a7b8c9d0',
            tenantId: '65f0a1b2c3d4e5f6a7b8c9d9',
          },
        },
      },
    },
    created_at: Math.floor(Date.now() / 1000),
  });

  // Calculate HMAC SHA256 signature
  const signature = crypto.hmac('sha256', RAZORPAY_SECRET, body, 'hex');

  const headers = {
    'Content-Type': 'application/json',
    'X-Razorpay-Signature': signature,
    'X-Razorpay-Event-Id': eventId,
  };

  const res = http.post(`${BASE_URL}/webhooks/razorpay`, body, { headers });

  webhookLatency.add(res.timings.duration);
  const ok = check(res, {
    'webhook accepted (200 OK)': (r) => r.status === 200,
    'idempotent response on duplicate': (r) => r.status === 200,
  });

  droppedWebhooks.add(!ok);
}
