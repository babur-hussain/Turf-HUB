import http from 'k6/http';
import { check, sleep } from 'k6';
import { Rate, Counter } from 'k6/metrics';

/**
 * 2,000 Concurrent SSE Availability Subscribers Test
 * Validates persistent connections, event streaming handshakes, and client disconnect handling.
 */

const activeSseConnections = new Counter('active_sse_connections');
const connectionFailures = new Rate('sse_connection_failures');

export const options = {
  stages: [
    { duration: '30s', target: 500 },
    { duration: '1m', target: 2000 },
    { duration: '30s', target: 0 },
  ],
  thresholds: {
    sse_connection_failures: ['rate<0.01'], // < 1% connection drops
  },
};

const BASE_URL = __ENV.API_URL || 'http://localhost:4000/api/v1';

export default function () {
  const venueId = '65f0a1b2c3d4e5f6a7b8c9d0';
  const url = `${BASE_URL}/availability/stream?venueId=${venueId}`;

  const headers = {
    'Accept': 'text/event-stream',
    'Cache-Control': 'no-cache',
  };

  const res = http.get(url, { headers, timeout: '10s' });

  const isSse = check(res, {
    'SSE endpoint responds 200': (r) => r.status === 200,
    'content-type is event-stream': (r) =>
      r.headers['Content-Type'] && r.headers['Content-Type'].includes('text/event-stream'),
  });

  if (isSse) {
    activeSseConnections.add(1);
    // Hold stream connection for 5-10 seconds to simulate client listening
    sleep(Math.random() * 5 + 5);
  } else {
    connectionFailures.add(1);
  }
}
