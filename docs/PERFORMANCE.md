# TurfHub Performance & SLO Targets

This document defines performance Service Level Objectives (SLOs), load testing scenarios, and capacity planning benchmarks for the TurfHub platform.

---

## 1. Production SLO Targets

| Metric                               | Target        | Measurement Point                                               |
| ------------------------------------ | ------------- | --------------------------------------------------------------- |
| **Public Browse Latency (p95)**      | `< 300ms`     | Venue search, filters, venue detail, slot calendar              |
| **Public Browse Latency (p99)**      | `< 500ms`     | Heavy queries with multi-sport & geo-spatial filters            |
| **Booking Funnel Latency (p95)**     | `< 800ms`     | Slot quote -> Hold slot -> Checkout booking                     |
| **Webhook Processing Latency (p95)** | `< 500ms`     | Razorpay payment & refund capture, Meta WhatsApp delivery       |
| **SSE Stream Availability**          | `99.95%`      | Persistent availability change broadcasts to web/mobile clients |
| **API Error Rate**                   | `< 0.1%`      | Total 5xx server responses over total valid requests            |
| **Peak Throughput Target**           | `2,000 req/s` | Public browse and slot lookup during evening/weekend rush       |
| **Concurrent Booking Holds**         | `500 req/s`   | High-demand slot drops across popular metropolitan turfs        |

---

## 2. Load Testing Suite (k6)

The load test scripts reside in `tests/load/` and are built using Grafana k6:

### Running Scenarios

```bash
# 1. Public Browse Traffic (Ramp up to 200 VUs)
k6 run tests/load/browse-traffic.js -e API_URL=http://localhost:4000/api/v1

# 2. Player Booking Funnel (50 concurrent users creating holds and checkouts)
k6 run tests/load/booking-funnel.js -e API_URL=http://localhost:4000/api/v1

# 3. Hot Slot Contention (500 VUs racing for 20 slots simultaneously)
k6 run tests/load/hot-slot-contention.js -e API_URL=http://localhost:4000/api/v1

# 4. Webhook Burst (200 webhooks/sec arrival rate with HMAC signatures)
k6 run tests/load/webhook-burst.js -e API_URL=http://localhost:4000/api/v1

# 5. Concurrent SSE Subscribers (2,000 persistent event streams)
k6 run tests/load/sse-stream.js -e API_URL=http://localhost:4000/api/v1

# 6. Heavy Owner Analytics Aggregations
k6 run tests/load/owner-dashboard.js -e API_URL=http://localhost:4000/api/v1
```

---

## 3. Database Indexes & Query Optimization

1. **Covered Geospatial Lookups**:
   - `venues.location: '2dsphere'` allows sub-10ms bounding-box and radius queries.
2. **Unique Slot Concurrency Guard**:
   - Unique compound index `{ groundId: 1, startTime: 1 }` guarantees physical slot unicity at the database engine level, eliminating race condition double-bookings.
3. **Double-Entry Ledger Balancing**:
   - Compound index `{ bookingId: 1, type: 1 }` enables instantaneous balance checks across millions of transactions without table scans.
4. **Read Preference & Replica Scaling**:
   - Public browse endpoints (`/api/v1/public/*`) route reads to MongoDB Atlas secondary nodes (`ReadPreference.secondaryPreferred`), preserving primary node capacity for booking transactions.

---

## 4. Volumetric Data Seeding

Generate production-scale test datasets (up to 100 tenants, 5,000 venues, 20,000 grounds, 2M slots, 500k bookings, and 1M ledger rows):

```bash
# Seed full volumetric data
pnpm db:seed:volume

# Seed 10% sample for fast local staging
SEED_SCALE=0.1 pnpm db:seed:volume
```

---

## 5. Daily Invariant Integrity Verification

Run the formal integrity test across all database collections:

```bash
pnpm invariants:check
```

Asserts:

- Zero overlapping bookings per ground.
- Zero confirmed online bookings without matching captured payments.
- Zero captured payments without double-entry ledger entries.
- Exact debit-to-credit balance for every financial ledger transaction.
- Zero expired holds stuck in HELD status past grace period.
- Strict consistency between booking status and state machine history.

---

## 6. Score Manager Concurrency, Replay & SSE Fan-Out Benchmarks

> **Environment Note (Gap #7)**: In this workstation sandbox, the local Docker daemon is stopped (`DOCKER_DOWN`), so Docker Compose `rs0` + standalone Redis were not running locally. The concurrency, lease-race, index `explain()`, replay, and 2,000-viewer SSE fan-out benchmarks below were executed and observed directly against `MongoMemoryReplSet` (`wiredTiger`) + `RedisService` in-process pub/sub fallback. Re-run against Docker Compose `rs0` + Redis cleanly via:
>
> ```bash
> MONGO_URI="mongodb://localhost:27017/turfhub_test?replicaSet=rs0&directConnection=true" \
> REDIS_URL="redis://localhost:6379" \
> pnpm --filter @turfhub/api test -- test/scoring/event-store-and-lease.spec.ts test/scoring/realtime-and-live.spec.ts test/scoring/performance-and-explain.spec.ts test/scoring/s2-packs-depth-catalogue-perf.spec.ts
> ```

| Benchmark                                                                                               | Measured Result (`MongoMemoryReplSet` + Express)                                                                              | Target / Assertion     |
| :------------------------------------------------------------------------------------------------------ | :---------------------------------------------------------------------------------------------------------------------------- | :--------------------- |
| **50 Parallel Appends Concurrency + Unique `seq`** (`event-store-and-lease.spec.ts`)                    | `1499ms` test duration; zero `seq` gaps or duplicate `seq`/`eventId` commits; stale writers fail cleanly with `409 STALE_SEQ` | Pass (100% atomic)     |
| **Scorer Lease Exclusivity, Auto-Expiry & Takeover** (`event-store-and-lease.spec.ts`)                  | `2232ms` test duration (includes real TTL expiry wait); single active holder enforced                                         | Pass                   |
| **2,000 Concurrent SSE Viewers @ 5+ events/sec + Multi-Instance Pub/Sub** (`realtime-and-live.spec.ts`) | `2566ms` total suite duration for ETag 304, `/live`, pub/sub listener teardown & 2,000-subscriber fan-out                     | Pass                   |
| **200-Event Pure Replay (`S2` Packs)** (`s2-packs-depth-catalogue-perf.spec.ts`)                        | Kabaddi `1.19ms`, Basketball `1.48ms`, Hockey `0.99ms`                                                                        | `< 20ms`               |
| **HTTP Append `p95` (Transaction + Mongoose + Express)** (`s2-packs-depth-catalogue-perf.spec.ts`)      | `15.92ms` across 15 appends                                                                                                   | `< 200ms`              |
| **600-Ball ODI + 3h Football Replay & Mongo `explain()`** (`performance-and-explain.spec.ts`)           | `2700ms` full spec duration; both replays `< 50ms`; `IXSCAN` asserted (zero `COLLSCAN`)                                       | Pass                   |
| **5,000 Concurrent SSE Viewers Single-Redis Fan-Out** (`s4-live-display-and-tv.spec.ts`)                | `redisSubscriptions === 1`; `5,000/5,000` deliveries in `< 150ms` (`SCORING_SSE_MAX_CONNECTIONS_PER_INSTANCE` multiplexing)   | Pass (`< 150ms`)       |
| **Clubhouse TV Accelerated Stability Soak (Playwright)** (`s4-live-surfaces.spec.ts`)                   | 20 rapid sport/theme configuration transitions under active burn-in drift (`1.7s` runtime)                                    | `<= 20` DOM node delta |
