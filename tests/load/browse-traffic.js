import http from 'k6/http';
import { check, sleep } from 'k6';
import { Rate, Trend } from 'k6/metrics';

const errorRate = new Rate('browse_error_rate');
const browseDuration = new Trend('browse_duration');

export const options = {
  stages: [
    { duration: '30s', target: 50 },  // Ramp-up
    { duration: '1m', target: 200 },  // Peak browse traffic
    { duration: '30s', target: 0 },   // Ramp-down
  ],
  thresholds: {
    browse_duration: ['p(95)<300'],   // p95 latency under 300ms
    browse_error_rate: ['rate<0.001'], // error rate under 0.1%
  },
};

const BASE_URL = __ENV.API_URL || 'http://localhost:4000/api/v1';

export default function () {
  const cities = ['Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad', 'Chennai', 'Pune'];
  const city = cities[Math.floor(Math.random() * cities.length)];

  // 1. Search venues in city with pagination & sport filter
  const searchRes = http.get(`${BASE_URL}/public/venues?city=${city}&sport=CRICKET&limit=10`);
  check(searchRes, {
    'venues search status is 200': (r) => r.status === 200,
    'venues payload returned': (r) => r.json('data') !== undefined,
  });
  errorRate.add(searchRes.status !== 200);
  browseDuration.add(searchRes.timings.duration);

  const venues = searchRes.json('data') || [];
  if (venues.length > 0) {
    const venue = venues[0];
    const slug = venue.slug;

    // 2. Fetch full venue details by slug
    const detailRes = http.get(`${BASE_URL}/public/venues/${slug}`);
    check(detailRes, {
      'venue detail status is 200': (r) => r.status === 200,
      'venue has sports array': (r) => Array.isArray(r.json('sports')),
    });
    errorRate.add(detailRes.status !== 200);
    browseDuration.add(detailRes.timings.duration);

    // 3. Query availability slots for tomorrow
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    const dateStr = tomorrow.toISOString().split('T')[0];

    const availRes = http.get(`${BASE_URL}/public/venues/${venue._id}/availability?date=${dateStr}`);
    check(availRes, {
      'availability status is 200': (r) => r.status === 200,
      'slots array returned': (r) => Array.isArray(r.json('slots')),
    });
    errorRate.add(availRes.status !== 200);
    browseDuration.add(availRes.timings.duration);
  }

  sleep(Math.random() * 2 + 1); // User think time: 1-3s
}
