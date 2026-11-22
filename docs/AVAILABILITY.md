# TurfHub Availability & Slot Engine Architecture

This document details the availability engine, price quotes, date/time search, SSE live updates, and owner calendar analytics implemented in TurfHub (`apps/api`).

---

## 1. Public Slot Reader & Cross-Tenant Isolation

### 1.1 The Tenant Boundary

TurfHub enforces strict tenant isolation through Mongoose's `tenantGuardPlugin`. All raw database operations require `tenantId` in queries to prevent cross-tenant data leakage.

However, public players searching for turfs across India must view available slots without knowing or providing a `tenantId`.

### 1.2 `PublicSlotReader`

To uphold our security architecture without compromising isolation, all public availability queries must pass through `PublicSlotReader`.

- Runs queries with `{ bypassTenantGuard: true }`.
- **Strict Projection**: Projects _only_ non-sensitive operational fields (`_id`, `venueId`, `groundId`, `startTime`, `endTime`, `status`, `heldUntil`, `heldByUserId`).
- **Forbidden Fields**: Under no circumstances does `PublicSlotReader` return or expose:
  - `tenantId`
  - `bookingId`
  - `blockId`
  - `blockReason`
  - `commissionBps`

---

## 2. Slot State Mapping Table

Database slots store internal states (`AVAILABLE`, `HELD`, `BOOKED`, `BLOCKED`). Public availability endpoints translate these internal states into secure, privacy-preserving states based on time and the request context.

| Database Status | Context / Condition                                      | Public API State | Leaked Metadata                        |
| --------------- | -------------------------------------------------------- | ---------------- | -------------------------------------- |
| `AVAILABLE`     | Starts in future (after `now + cutoff`)                  | `AVAILABLE`      | None                                   |
| `AVAILABLE`     | Starts in past (`startTime < now`)                       | `PAST`           | None                                   |
| `AVAILABLE`     | Starts within cutoff (`now <= startTime < now + cutoff`) | `TOO_SOON`       | None                                   |
| `HELD`          | `heldUntil < now` (expired hold)                         | `AVAILABLE`      | None                                   |
| `HELD`          | `heldByUserId === currentUserId` & unexpired             | `HELD_BY_YOU`    | `secondsLeft` until hold expires       |
| `HELD`          | `heldByUserId !== currentUserId` & unexpired             | `UNAVAILABLE`    | User ID is masked completely           |
| `BOOKED`        | Any                                                      | `UNAVAILABLE`    | Booking reference is masked completely |
| `BLOCKED`       | Any                                                      | `UNAVAILABLE`    | Block reason & internal notes masked   |

---

## 3. Booking Quotes (`BookingQuoteService`)

`BookingQuoteService` is a pure domain service that calculates immutable quotes for both players and owners. It produces zero database mutations.

### 3.1 Pricing Calculation & Policy

- **Integer Paise**: All money is represented in integer paise ($1\text{ INR} = 100\text{ paise}$).
- **Fee Policy (`OWNER_BEARS`)**: By default, the platform fee is borne by the turf owner.
  - `totalPaise = subtotalPaise` (the player pays the exact slot total).
  - `platformFeePaise = calcPlatformFee(totalPaise, commissionBps)` (calculated in basis points, default $250 = 2.5\%$).
  - `ownerAmountPaise = totalPaise - platformFeePaise` (net payout settled to owner).

### 3.2 Typed Quote Exception Codes (`BookingQuoteException`)

| Error Code           | HTTP Status | Trigger Condition                                                                 |
| -------------------- | ----------- | --------------------------------------------------------------------------------- |
| `SLOT_UNAVAILABLE`   | `400`       | One or more requested slots are `BOOKED`, `BLOCKED`, or `HELD` by another player. |
| `NOT_CONTIGUOUS`     | `400`       | Requested multiple slots contain gaps or are non-consecutive.                     |
| `BELOW_MIN_SLOTS`    | `400`       | Requested slot count is less than `ground.minBookingSlots`.                       |
| `ABOVE_MAX_SLOTS`    | `400`       | Requested slot count exceeds `ground.maxBookingSlots`.                            |
| `TOO_SOON`           | `400`       | First requested slot begins within `ground.bookingCutoffMinutes`.                 |
| `OUTSIDE_WINDOW`     | `400`       | Slot falls beyond `ground.advanceBookingDays` (default 14 days).                  |
| `VENUE_NOT_BOOKABLE` | `400`       | Tenant is suspended or has incomplete KYC / inactive Razorpay Route onboarding.   |

---

## 4. Date and Time Search Modes

`GET /v1/venues` extends discovery with date and time matching:

### 4.1 Exact Mode (`mode=exact`)

- Requires `date`, `startTime` (HH:mm), and `durationMinutes`.
- Finds venues having **consecutive, contiguous available slots** starting at `startTime` for the full `durationMinutes`.
- Venues with any broken slot or gap in the requested duration are excluded.

### 4.2 Window Mode (`mode=window`)

- Requires `date`, `windowFrom` (HH:mm), `windowTo` (HH:mm), and `durationMinutes`.
- Finds venues containing at least one contiguous available block matching `durationMinutes` inside the operating window.
- In the response DTO, returns:
  - `availableStartTimes`: All valid start times where a player could start their session.
  - `nextAvailableStart`: The earliest matching start time.
  - `availableFromPaise`: The lowest starting price for a session in this window.

---

## 5. Live Updates via Server-Sent Events (SSE)

### 5.1 Real-Time Pub/Sub Architecture

```
Client (Browser/App)
       │ (SSE: GET /venues/:id/availability/stream?date=YYYY-MM-DD)
       ▼
   NestJS API (AvailabilityStreamService)
       ▲
       │ Redis Pub/Sub: venue:availability:<venueId>
┌──────┴─────────────────────────────────┐
│ SlotRepository: holdSlots / blockSlots │
└────────────────────────────────────────┘
```

### 5.2 Stream Protocol

- **Endpoint**: `GET /v1/venues/:venueId/availability/stream?date=YYYY-MM-DD`
- **Events**:
  - `event: slot_update`: Emitted when a slot state transitions.
    ```json
    {
      "venueId": "6b033f3f...",
      "groundId": "6b033f3a...",
      "slotId": "6b033f3c...",
      "state": "UNAVAILABLE"
    }
    ```
  - `event: heartbeat`: Emitted every 25 seconds to prevent client/gateway timeouts:
    ```
    event: heartbeat
    data: ""
    ```
- **Connection Guard**: Maximum 10 concurrent SSE connections per client IP (`TOO_MANY_SSE_CONNECTIONS`).
- **Idle Timeout**: Automatically closes after 15 minutes of inactivity.

---

## 6. Cache Stampede Protection

1. **Stampede Shield**: Public day availability responses are cached in Redis with a 10-second TTL.
2. **Version Counter**: A Redis key `public:avail:ver:<venueId>:<date>` is maintained.
3. **Invalidation**: Whenever `SlotRepository` holds, confirms, blocks, or releases slots, it increments the version counter. Cache misses/lookups combine the version counter in the cache key, guaranteeing instant invalidation upon state transitions while shielding MongoDB from stampedes during viral traffic spikes.

---

## 7. Nginx Reverse Proxy Configuration

When serving SSE streams in production, Nginx buffering must be disabled and keepalive timeouts tuned:

```nginx
location ~ ^/v1/venues/.*/availability/stream$ {
    proxy_pass http://turfhub_api;
    proxy_http_version 1.1;
    proxy_set_header Connection "";

    # Disable proxy buffering for instant SSE event delivery
    proxy_buffering off;
    proxy_cache off;

    # Headers for SSE
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;

    # Extended timeout for long-lived streams (15 min)
    proxy_read_timeout 900s;
    proxy_send_timeout 900s;
}
```

---

## 8. Owner Calendar & Analytics

Owner endpoints require an authenticated tenant context:

1. `GET /v1/owner/venues/:venueId/calendar?date=YYYY-MM-DD`
   - Scoped strictly via `TenantScopedRepository`.
   - Returns full operational slot data across all grounds: `AVAILABLE`, `HELD`, `BOOKED`, `BLOCKED`, `blockReason`, `bookingId`, and `heldUntil`.
2. `GET /v1/owner/grounds/:groundId/calendar/range?from=YYYY-MM-DD&to=YYYY-MM-DD`
   - Max 31 days range.
   - Returns daily occupancy percentages:
     $$\text{occupancyPct} = \text{round}\left(\frac{\text{bookedCount}}{\text{totalBookableCount}} \times 100\right)$$
3. `GET /v1/owner/venues/:venueId/occupancy?from=YYYY-MM-DD&to=YYYY-MM-DD`
   - Aggregates overall venue occupancy %, total bookable slots, booked slots, and blocked slots.
   - Provides a $7 \times 24$ hourly occupancy heatmap matrix (`[dayOfWeek 0..6][hourOfDay 0..23]`).
