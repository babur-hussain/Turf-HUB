# Operational Chaos & Resilience Drills

This document provides step-by-step procedures for conducting chaos engineering and operational resilience drills on TurfHub. Run these drills quarterly in staging to verify failover automation and alerting.

---

## Drill 1: API Container Crash Mid-Checkout

### Objective
Verify that a sudden container crash (OOM, SIGKILL, EC2 termination) during booking checkout does not cause orphaned holds or corrupt booking states.

### Execution Steps
1. Initiate a booking checkout hold for slot `SLOT_ID` via `/api/v1/bookings/hold`.
2. Immediately kill the active API container while the client is on the payment screen:
   ```bash
   docker kill turfhub-api-1
   # Or on AWS:
   aws ec2 terminate-instances --instance-ids <INSTANCE_ID>
   ```
3. Auto Scaling Group or Docker Compose restarts a fresh container.
4. Wait 10 minutes (hold TTL expiration).
5. Inspect slot status in MongoDB:
   ```bash
   pnpm invariants:check
   ```
6. **Pass Criteria**:
   - The hold expiration BullMQ job or TTL index releases the slot back to `AVAILABLE`.
   - The slot is bookable by another player.
   - Zero corrupted records in `bookings` or `ledger_entries`.

---

## Drill 2: Redis Cluster Step-Down / Outage

### Objective
Verify system behavior when Redis becomes completely unavailable or fails over to a replica.

### Execution Steps
1. Stop Redis:
   ```bash
   docker stop turfhub-redis
   # Or on AWS ElastiCache:
   aws elasticache test-failover --replication-group-id turfhub-redis
   ```
2. Send public browse requests (`GET /api/v1/public/venues`).
3. Send booking hold requests (`POST /api/v1/bookings/hold`).
4. **Pass Criteria**:
   - Public browse succeeds in degraded mode (bypasses Redis cache with direct MongoDB read).
   - `/health/ready` reports HTTP 503 while `/health/live` remains HTTP 200.
   - Circuit breakers trip to prevent queue pileups.
   - Upon Redis recovery, ioredis automatically reconnects without API restart.

---

## Drill 3: MongoDB Primary Step-Down

### Objective
Verify automatic replica set failover with `withTransactionRetry` during active write workloads.

### Execution Steps
1. Run active load scenario:
   ```bash
   k6 run tests/load/booking-funnel.js
   ```
2. Trigger MongoDB primary step-down in `mongosh`:
   ```javascript
   rs.stepDown(60);
   ```
3. **Pass Criteria**:
   - Secondary node is elected primary within 5 seconds.
   - In-flight transactions encounter `TransientTransactionError` and automatically retry via `withTransactionRetry`.
   - Zero double-bookings or 500 errors returned to clients.

---

## Drill 4: Delayed Payment Gateway Webhook

### Objective
Verify late-payment handling when Razorpay webhook arrives 2 hours after slot hold expiration.

### Execution Steps
1. Create a booking that expires (`EXPIRED` status).
2. Manually trigger a late payment webhook using `tests/load/webhook-burst.js` with the expired booking ID.
3. **Pass Criteria**:
   - Webhook processor detects booking is in terminal `EXPIRED` state.
   - Emits `booking.latePaymentRefunded` domain event.
   - Initiates an immediate 100% refund via `RazorpayService.refund()`.
   - Notifies player via WhatsApp/SMS that the slot expired and funds were returned.
   - Zero slots double-booked.

---

## Drill 5: Dropped Webhook Reconciliation

### Objective
Verify that missed webhook events are automatically detected and rectified by the hourly reconciliation job.

### Execution Steps
1. Create a booking in `PENDING_PAYMENT` state.
2. In Razorpay mock mode, mark payment captured without sending webhook to `/api/v1/webhooks/razorpay`.
3. Trigger the payment reconciliation worker:
   ```bash
   # Or wait for hourly BullMQ cron
   pnpm --filter @turfhub/api dev:token
   ```
4. **Pass Criteria**:
   - Reconciliation job queries Razorpay Payments API for captured orders.
   - Identifies the orphaned `PENDING_PAYMENT` booking.
   - Transition state to `CONFIRMED`, confirms slots, writes double-entry ledger entries.
   - Dispatches confirmation notification to player.
