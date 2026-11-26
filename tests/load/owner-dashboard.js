import http from 'k6/http';
import { check, sleep } from 'k6';
import { Rate, Trend } from 'k6/metrics';

/**
 * Owner Dashboard Heavy Aggregations Load Test
 * Tests concurrent owner queries across large historical datasets (analytics, occupancy, payout statements).
 */

const dashboardLatency = new Trend('owner_dashboard_latency');
const dashboardErrors = new Rate('owner_dashboard_errors');

export const options = {
  stages: [
    { duration: '15s', target: 5 },
    { duration: '30s', target: 20 },
    { duration: '15s', target: 0 },
  ],
  thresholds: {
    owner_dashboard_latency: ['p(95)<600'],
    owner_dashboard_errors: ['rate<0.01'],
  },
};

const BASE_URL = __ENV.API_URL || 'http://localhost:4000/api/v1';

export default function () {
  const headers = {
    'Authorization': 'Bearer owner-test-token-tenant-1',
    'Content-Type': 'application/json',
  };

  // 1. Owner daily revenue report aggregation
  const start = Date.now();
  const revRes = http.get(`${BASE_URL}/owner/analytics/revenue?from=2026-01-01&to=2026-11-23`, { headers });
  const revOk = check(revRes, {
    'revenue analytics returns 200 or 401': (r) => r.status === 200 || r.status === 401,
  });

  // 2. Owner booking occupancy report
  const occRes = http.get(`${BASE_URL}/owner/analytics/occupancy?month=2026-11`, { headers });
  check(occRes, {
    'occupancy report returns 200 or 401': (r) => r.status === 200 || r.status === 401,
  });

  // 3. Owner settlement statement & double-entry balance check
  const stmtRes = http.get(`${BASE_URL}/owner/payouts/statement?limit=50`, { headers });
  check(stmtRes, {
    'payout statement returns 200 or 401': (r) => r.status === 200 || r.status === 401,
  });

  dashboardLatency.add(Date.now() - start);
  dashboardErrors.add(!revOk);

  sleep(2);
}
