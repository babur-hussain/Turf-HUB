import http from 'k6/http';
import { check } from 'k6';
import { Counter } from 'k6/metrics';

/**
 * Hot Slot Contention Test
 * 500 Virtual Users simultaneously race to acquire holds and book the same 20 slots.
 * INVARIANT:
 * - Exactly 20 hold requests succeed (200 OK).
 * - Exactly 480 hold requests receive 409 Conflict.
 * - Exactly 0 double-bookings or unhandled 500 server errors.
 */

const successfulHolds = new Counter('contention_successful_holds');
const conflictHolds = new Counter('contention_conflict_holds');
const serverErrors = new Counter('contention_server_errors');

export const options = {
  scenarios: {
    hot_slot_race: {
      executor: 'shared-iterations',
      vus: 500,
      iterations: 500,
      maxDuration: '30s',
    },
  },
  thresholds: {
    contention_successful_holds: ['count==20'], // Exactly 20 holds succeed
    contention_conflict_holds: ['count==480'],   // Exactly 480 receive 409 Conflict
    contention_server_errors: ['count==0'],     // Zero 500 errors allowed
  },
};

const BASE_URL = __ENV.API_URL || 'http://localhost:4000/api/v1';

export default function () {
  // Target 1 of 20 hot slots in the test pool
  const slotIndex = __ITER % 20;
  const targetSlotId = `65f0a1b2c3d4e5f6a7b800${slotIndex.toString(16).padStart(2, '0')}`;
  const groundId = '65f0a1b2c3d4e5f6a7b8c9d0';

  const payload = JSON.stringify({
    groundId,
    slotIds: [targetSlotId],
  });

  const headers = {
    'Content-Type': 'application/json',
    'Idempotency-Key': `race-${__VU}-${__ITER}-${Date.now()}`,
    'Authorization': `Bearer player-token-${__VU}`,
  };

  const res = http.post(`${BASE_URL}/bookings/hold`, payload, { headers });

  if (res.status === 200 || res.status === 201) {
    successfulHolds.add(1);
  } else if (res.status === 409) {
    conflictHolds.add(1);
  } else {
    serverErrors.add(1);
  }

  check(res, {
    'response status is either 200/201 or 409 Conflict': (r) =>
      r.status === 200 || r.status === 201 || r.status === 409,
    'never returns 500 internal error': (r) => r.status < 500,
  });
}
