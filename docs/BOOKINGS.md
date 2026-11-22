# TurfHub Bookings & Lifecycle Architecture

This document details the architecture, state machine, idempotency system, pricing snapshots, cancellation refund math, QR check-in security, background lifecycle jobs, and API endpoints for the bookings module in TurfHub (`apps/api`).

---

## 1. Overview & Core Principles

The bookings module orchestrates online customer checkouts, walk-in counter bookings, payment capture/failure transitions, cancellation with policy-driven refunds, QR check-ins, no-show marking, and background reconciliation.

### Mandatory Rules Followed:

1. **Integer Paise**: All money is represented in integer paise ($1\text{ INR} = 100\text{ paise}$). No floating-point operations are ever used for money.
2. **Tenant Isolation**: Owner operations require `TenantContext` and use `TenantScopedRepository`. Direct model queries outside tenant context are guarded by `tenantGuardPlugin`.
3. **Player Privacy (Zero Financial Leakage)**: Customer-facing endpoints and DTOs (`PlayerBookingResponseDto`) never expose platform fees, owner net amounts, commission basis points, or gateway fees.
4. **Frozen Pricing & Policy**: At the moment of booking creation, the complete pricing breakdown, applied commission basis points, and venue cancellation policy tiers are frozen on the booking document. Subsequent updates by venue owners never affect existing bookings.
5. **Single Source of Truth for State**: No controller, service, or job may directly mutate `booking.status`. All status changes must pass through `BookingStateMachine.transition()`, which validates allowed state paths, records audit history (`statusHistory`), and emits domain events.
6. **Multi-Document Atomic Transactions**: Multi-document operations (slot hold + booking creation, payment capture + slot confirmation, cancellation + slot release + refund record) execute inside MongoDB transactions via `withTransaction`.
7. **Idempotency Everywhere**: All mutating endpoints accept an `Idempotency-Key` header, preventing duplicate bookings, double refunds, or concurrent charge race conditions.

---

## 2. Booking State Machine

```
                  +--------------------------------------+
                  |           PENDING_PAYMENT            |
                  +--------------------------------------+
                         /           |            \
                        /            |             \
        Payment Capture/       Payment Fail/    Hold Expired
          Confirm Slots        Release Slots    Release Slots
                      v              v              v
               +-----------+  +-------------+  +-----------+
               | CONFIRMED |  |  CANCELLED  |  |  EXPIRED  |
               +-----------+  +-------------+  +-----------+
                 /   |   \      (Terminal)       (Terminal)
                /    |    \
   Slot Ended +/     |     \ Player or Owner
  15m Grace   /      |      \ Cancel + Refund
             /       |       \
            v        |        v
     +-----------+   |   +-------------+
     | COMPLETED |   |   |  CANCELLED  |
     +-----------+   |   +-------------+
      (Terminal)     |     (Terminal)
                     v
                +---------+
                | NO_SHOW |
                +---------+
                (Terminal)
```

### Transition Table

| Current State     | Target State | Allowed Actors              | Trigger / Event                                            | Terminal? |
| ----------------- | ------------ | --------------------------- | ---------------------------------------------------------- | --------- |
| `PENDING_PAYMENT` | `CONFIRMED`  | `SYSTEM`, `ADMIN`           | Verified payment gateway webhook capture / dev simulation  | No        |
| `PENDING_PAYMENT` | `EXPIRED`    | `SYSTEM`                    | 10-minute hold window expired via background job / dev sim | Yes       |
| `PENDING_PAYMENT` | `CANCELLED`  | `SYSTEM`, `PLAYER`, `ADMIN` | Payment failed, user aborted checkout                      | Yes       |
| `CONFIRMED`       | `CANCELLED`  | `PLAYER`, `OWNER`, `ADMIN`  | Customer cancellation or turf owner emergency cancellation | Yes       |
| `CONFIRMED`       | `COMPLETED`  | `SYSTEM`, `OWNER`, `STAFF`  | Match ended (>15 min grace period buffer)                  | Yes       |
| `CONFIRMED`       | `NO_SHOW`    | `OWNER`, `STAFF`            | Customer did not arrive (>15 min after slot end)           | Yes       |

Every transition records an audit entry in `booking.statusHistory`:

```typescript
{
  from: BookingStatus,
  to: BookingStatus,
  at: Date,
  actor: { userId?: string, role: string, name?: string },
  reason?: string
}
```

---

## 3. Financial Model & Cancellation Math

### 3.1 Normal Online Booking

- `subtotalPaise`: Sum of individual slot prices resolved from active pricing rules.
- `discountPaise`: Coupon or promotional discount (default 0).
- `totalPaise = subtotalPaise - discountPaise`.
- `platformFeePaise = calcPlatformFee(totalPaise, commissionBps)` (e.g. 250 bps = 2.5%, integer math `Math.round(total * bps / 10000)`).
- `ownerAmountPaise = totalPaise - platformFeePaise`.

### 3.2 Walk-In Bookings (Counter Bookings)

- Created by turf staff/owners at reception.
- Directly confirmed without online payment.
- **0% Platform Fee**: `platformFeePaise = 0`, `commissionBpsApplied = 0`.
- `ownerAmountPaise = totalPaise` (full amount collected offline).
- Tracks `offlinePayment: { mode: 'CASH' | 'UPI_QR' | 'CARD' | 'OTHER', collectedByUserId, collectedAt, reference }`.

### 3.3 Cancellation & Fee Recalculation on Retained Money

When a confirmed online booking is cancelled by a player, refund tiers are evaluated:

1. $T \ge 24\text{ hours before start}$: 100% refund.
2. $6\text{ hours} \le T < 24\text{ hours}$: 50% refund.
3. $T < 6\text{ hours}$: 0% refund.

$$\text{refundPaise} = \left\lfloor \frac{\text{totalPaise} \times \text{refundPercent}}{100} \right\rfloor$$
$$\text{retainedPaise} = \text{totalPaise} - \text{refundPaise}$$

**CRITICAL PLATFORM FEE RULE**:
The platform fee is recalculated **strictly on the retained portion**! The refunded portion carries zero fee.
$$\text{newPlatformFeePaise} = \text{calcPlatformFee}(\text{retainedPaise}, \text{commissionBps})$$
$$\text{newOwnerAmountPaise} = \text{retainedPaise} - \text{newPlatformFeePaise}$$

_Example_:

- ₹2,000 total booking (200,000 paise), 250 bps commission. Original fee: 5,000 paise (₹50), owner: 195,000 paise (₹1,950).
- Player cancels at 12 hours (50% tier).
- `refundPaise` = 100,000 paise (₹1,000).
- `retainedPaise` = 100,000 paise (₹1,000).
- Recalculated platform fee = 2,500 paise (₹25).
- Recalculated owner amount = 97,500 paise (₹975).

### 3.4 Owner-Initiated Cancellation

If a turf owner cancels a confirmed booking (e.g., floodlight failure, heavy rain):

- Customer receives a **100% refund** (`refundPaise = totalPaise`).
- Platform fee is set to 0 (`platformFeePaise = 0`).
- Owner amount is set to 0 (`ownerAmountPaise = 0`).
- Cancellation record is marked `by: 'TURF_OWNER'`.

### 3.5 Cancellation Time-Boundary Race Condition Guard

To prevent disputes where a customer clicks "Cancel" when eligible for 100% refund but the server processes the request 1 second past the 24-hour mark (50% tier):

- The client sends `expectedRefundPaise`.
- If server-computed refund differs from `expectedRefundPaise`, the request is rejected with HTTP `409 Conflict` (`REFUND_CHANGED`), returning the updated preview so the customer can explicitly re-confirm.

---

## 4. QR Code Check-In & Security

Players receive a cryptographically signed QR code token upon confirmation.

### 4.1 Check-In Payload & HMAC-SHA256 Token

```typescript
payload = {
  bookingId: string,
  bookingCode: string,
  venueId: string,
  groundId: string,
  date: string,
  validUntil: number, // timestamp
};
token = HMAC_SHA256(JSON.stringify(payload), QR_SECRET);
```

### 4.2 Constant-Time Signature Verification

To prevent timing attacks, the signature verification uses Node.js `crypto.timingSafeEqual`:

```typescript
const isValid = crypto.timingSafeEqual(
  Buffer.from(signature, 'hex'),
  Buffer.from(expectedSignature, 'hex'),
);
```

### 4.3 Check-In Time Window & State Guards

- Check-in is permitted starting **30 minutes before** slot start time until the slot end time.
- Attempting check-in >30 minutes early throws `400 CHECKIN_TOO_EARLY`.
- Checking in an already checked-in booking throws `400 ALREADY_CHECKED_IN`.
- Successfully checking in sets `checkedInAt: Date` and `checkedInBy: { userId, name, role }`.

---

## 5. Idempotency Infrastructure

Implemented via `@Idempotent()` decorator and `IdempotencyInterceptor` utilizing the `idempotency_keys` collection:

1. **Header Requirement**: Mutating endpoints enforce `Idempotency-Key: <UUID|string>`.
2. **Atomic In-Flight Locking**: Inserts an initial document with `status: 'IN_FLIGHT'` and request body SHA-256 checksum.
3. **Payload Reuse Detection (422)**: If an existing key is presented with a different request payload, it is rejected with HTTP `422 IDEMPOTENCY_KEY_REUSED`.
4. **Concurrent Request Protection (409)**: If another request with the identical key is currently in-flight, it returns HTTP `409 IDEMPOTENCY_KEY_LOCKED`.
5. **Cached Response Replay**: Once the operation completes, `responseCode` and `responseBody` are saved. Subsequent requests with the same key replay the exact response without re-executing logic.
6. **24-Hour TTL**: MongoDB TTL index on `createdAt` automatically cleans up keys after 24 hours.

---

## 6. Background Lifecycle Jobs (`BookingJobsService`)

Orchestrated using BullMQ (with automatic fallback to in-memory/direct execution in test environments):

| Job Name                 | Schedule    | Purpose                                                                            |
| ------------------------ | ----------- | ---------------------------------------------------------------------------------- |
| `expire-stale-holds`     | Every 1 min | Finds bookings in `PENDING_PAYMENT` with `holdExpiresAt <= now` and releases slots |
| `auto-complete-bookings` | Every 5 min | Transitions `CONFIRMED` bookings to `COMPLETED` 15 minutes after slot `endTime`    |
| `booking-reminders`      | Every 5 min | Emits `booking.reminder` events at 120 minutes and 30 minutes before slot start    |

---

## 7. API Endpoints Reference

### 7.1 Player Endpoints

#### 1. Initiate Online Booking Checkout

```bash
curl -X POST http://localhost:3000/v1/bookings \
  -H "Authorization: Bearer <PLAYER_TOKEN>" \
  -H "Idempotency-Key: chk_001" \
  -H "Content-Type: application/json" \
  -d '{
    "groundId": "65b8f1a23c4d5e6f7a8b9c0d",
    "slotIds": ["65b8f1a23c4d5e6f7a8b9c10", "65b8f1a23c4d5e6f7a8b9c11"]
  }'
```

**Response (201 Created)**:

```json
{
  "bookingId": "65b90a1b2c3d4e5f6a7b8c9d",
  "bookingCode": "TH-K7P92M",
  "totalPaise": 200000,
  "gatewayOrderId": "order_mock_123456",
  "holdExpiresAt": "2026-11-23T02:40:00.000Z",
  "razorpayKeyId": "rzp_test_key"
}
```

#### 2. Get Player Bookings

```bash
curl -X GET "http://localhost:3000/v1/bookings?status=upcoming&page=1&limit=10" \
  -H "Authorization: Bearer <PLAYER_TOKEN>"
```

#### 3. Preview Player Cancellation Refund

```bash
curl -X GET "http://localhost:3000/v1/bookings/65b90a1b2c3d4e5f6a7b8c9d/cancel/preview" \
  -H "Authorization: Bearer <PLAYER_TOKEN>"
```

**Response (200 OK)**:

```json
{
  "bookingId": "65b90a1b2c3d4e5f6a7b8c9d",
  "bookingCode": "TH-K7P92M",
  "totalPaidPaise": 200000,
  "refundPercent": 50,
  "refundPaise": 100000,
  "hoursBeforeStart": 14.5,
  "cancellationPolicy": {
    "tiers": [
      { "hoursBeforeStart": 6, "refundPercent": 50 },
      { "hoursBeforeStart": 24, "refundPercent": 100 }
    ]
  }
}
```

#### 4. Cancel Player Booking

```bash
curl -X POST "http://localhost:3000/v1/bookings/65b90a1b2c3d4e5f6a7b8c9d/cancel" \
  -H "Authorization: Bearer <PLAYER_TOKEN>" \
  -H "Idempotency-Key: can_001" \
  -H "Content-Type: application/json" \
  -d '{
    "expectedRefundPaise": 100000,
    "reason": "Teammate injury"
  }'
```

#### 5. Get QR Code Check-In Token

```bash
curl -X GET "http://localhost:3000/v1/bookings/65b90a1b2c3d4e5f6a7b8c9d/qr" \
  -H "Authorization: Bearer <PLAYER_TOKEN>"
```

---

### 7.2 Owner & Staff Endpoints

#### 1. Create Walk-In Counter Booking

```bash
curl -X POST http://localhost:3000/v1/owner/bookings/walk-in \
  -H "Authorization: Bearer <OWNER_TOKEN>" \
  -H "Idempotency-Key: walk_001" \
  -H "Content-Type: application/json" \
  -d '{
    "groundId": "65b8f1a23c4d5e6f7a8b9c0d",
    "slotIds": ["65b8f1a23c4d5e6f7a8b9c20"],
    "customer": {
      "name": "Rahul Dravid",
      "phone": "+919876543210"
    },
    "paymentMode": "CASH",
    "notes": "Collected cash at desk"
  }'
```

#### 2. Verify and Check-In Player via QR

```bash
curl -X POST "http://localhost:3000/v1/owner/bookings/check-in" \
  -H "Authorization: Bearer <STAFF_TOKEN>" \
  -H "Content-Type: application/json" \
  -d '{
    "qrToken": "eyJib29raW5nSWQiOi...hmac_hex"
  }'
```

#### 3. Owner Emergency Cancellation

```bash
curl -X POST "http://localhost:3000/v1/owner/bookings/65b90a1b2c3d4e5f6a7b8c9d/cancel" \
  -H "Authorization: Bearer <OWNER_TOKEN>" \
  -H "Idempotency-Key: owncan_001" \
  -H "Content-Type: application/json" \
  -d '{
    "reason": "Pitch maintenance floodlight replacement"
  }'
```

#### 4. Mark Customer No-Show

```bash
curl -X POST "http://localhost:3000/v1/owner/bookings/65b90a1b2c3d4e5f6a7b8c9d/no-show" \
  -H "Authorization: Bearer <OWNER_TOKEN>" \
  -H "Content-Type: application/json" \
  -d '{
    "notes": "Player did not arrive within 15 minutes after scheduled slot"
  }'
```

#### 5. List Owner Bookings with Filters & Pagination

```bash
curl -X GET "http://localhost:3000/v1/owner/bookings?status=CONFIRMED&from=2026-12-01&to=2026-12-07&search=Rahul&page=1&limit=20" \
  -H "Authorization: Bearer <OWNER_TOKEN>"
```

#### 6. Owner Booking Summary & Revenue Metrics

```bash
curl -X GET "http://localhost:3000/v1/owner/bookings/summary" \
  -H "Authorization: Bearer <OWNER_TOKEN>"
```

---

### 7.3 Dev Simulation Endpoints (`/v1/dev/bookings/*`)

_(Available in non-production environments to test webhooks and timeouts without real gateway calls)_:

```bash
# Simulate successful online payment capture
curl -X POST http://localhost:3000/v1/dev/bookings/65b90a1b2c3d4e5f6a7b8c9d/simulate-payment \
  -H "Content-Type: application/json" \
  -d '{"gatewayPaymentId": "pay_test_12345"}'

# Simulate payment failure
curl -X POST http://localhost:3000/v1/dev/bookings/65b90a1b2c3d4e5f6a7b8c9d/simulate-payment-failure \
  -H "Content-Type: application/json" \
  -d '{"reason": "Card declined by issuing bank"}'

# Simulate hold timeout expiry
curl -X POST http://localhost:3000/v1/dev/bookings/65b90a1b2c3d4e5f6a7b8c9d/simulate-expiry
```
