import http from 'k6/http';
import { check, sleep } from 'k6';
import { Rate, Trend } from 'k6/metrics';

const errorRate = new Rate('funnel_error_rate');
const funnelDuration = new Trend('funnel_total_duration');

export const options = {
  stages: [
    { duration: '20s', target: 20 },
    { duration: '40s', target: 50 },
    { duration: '20s', target: 0 },
  ],
  thresholds: {
    funnel_total_duration: ['p(95)<800'],
    funnel_error_rate: ['rate<0.01'],
  },
};

const BASE_URL = __ENV.API_URL || 'http://localhost:4000/api/v1';

export default function () {
  const start = Date.now();
  const headers = {
    'Content-Type': 'application/json',
    'Idempotency-Key': `load-funnel-${__VU}-${__ITER}-${Date.now()}`,
  };

  // 1. Get quote for available slot
  const quotePayload = JSON.stringify({
    groundId: '65f0a1b2c3d4e5f6a7b8c9d0',
    date: '2026-11-25',
    slotIds: ['65f0a1b2c3d4e5f6a7b8c9d1'],
  });

  const quoteRes = http.post(`${BASE_URL}/bookings/quote`, quotePayload, { headers });
  const quoteOk = check(quoteRes, {
    'quote returns 200 or 409': (r) => r.status === 200 || r.status === 409,
  });

  if (quoteRes.status === 200) {
    const totalPaise = quoteRes.json('pricing.totalPaise');

    // 2. Place Hold
    const holdPayload = JSON.stringify({
      groundId: '65f0a1b2c3d4e5f6a7b8c9d0',
      slotIds: ['65f0a1b2c3d4e5f6a7b8c9d1'],
    });

    const holdRes = http.post(`${BASE_URL}/bookings/hold`, holdPayload, { headers });
    check(holdRes, {
      'hold status is 200 or 409': (r) => r.status === 200 || r.status === 409,
    });

    if (holdRes.status === 200) {
      // 3. Create checkout booking
      const checkoutPayload = JSON.stringify({
        groundId: '65f0a1b2c3d4e5f6a7b8c9d0',
        slotIds: ['65f0a1b2c3d4e5f6a7b8c9d1'],
        totalPaise,
      });

      const checkoutRes = http.post(`${BASE_URL}/bookings/checkout`, checkoutPayload, { headers });
      check(checkoutRes, {
        'checkout booking created': (r) => r.status === 201 || r.status === 200,
      });

      if (checkoutRes.status === 201 || checkoutRes.status === 200) {
        const bookingId = checkoutRes.json('booking._id');
        check(bookingId, { 'valid booking ID returned': (id) => !!id });
      }
    }
  }

  funnelDuration.add(Date.now() - start);
  errorRate.add(!quoteOk);
  sleep(1);
}
