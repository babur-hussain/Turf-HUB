# TurfHub Database Architecture & Data Model

TurfHub uses MongoDB 7.0 (single-node replica set in local development, MongoDB Atlas cluster in production) as the single source of truth for all operational and transactional data.

---

## 1. Core Principles

- **Integer Paise Representation**: All monetary values are strictly positive integers in paise (e.g. `pricePaise`, `totalPaise`, `platformFeePaise`).
- **UTC Timestamps**: All timestamps (`createdAt`, `updatedAt`, `startTime`, `endTime`, `validFrom`, etc.) are stored in UTC. Local time is derived at IO boundaries using the venue's `timezone` (default `"Asia/Kolkata"`).
- **Mandatory Multi-Tenant Partitioning**: Every tenant-owned document includes `tenantId: ObjectId`. Queries on tenant collections without `tenantId` are rejected by the `tenantGuard` plugin.
- **Soft Deletion**: `deletedAt?: Date | null` is implemented on `users`, `tenants`, `venues`, and `grounds`.
- **Frozen Pricing Snapshot**: All pricing calculations on bookings are frozen at creation time and never recalculated.

---

## 2. Collections & Indexes Specification Table

| # | Collection Name | Module Path | Purpose | Key Fields | Defined Indexes |
|---|---|---|---|---|---|
| **1** | `users` | `src/modules/users/schemas/user.schema.ts` | Global user profiles (players, owners, staff, admins) | `firebaseUid`, `phone`, `email`, `name`, `roles[]`, `memberships[]`, `status`, `fcmTokens[]`, `lastLoginAt`, `deletedAt` | • `{ firebaseUid: 1 }` (unique)<br>• `{ phone: 1 }` (unique, sparse)<br>• `{ 'memberships.tenantId': 1 }`<br>• `{ status: 1 }` |
| **2** | `tenants` | `src/modules/tenants/schemas/tenant.schema.ts` | Turf facility business entities | `ownerUserId`, `businessName`, `slug`, `contactPhone`, `contactEmail`, `kyc`, `razorpay`, `commissionBps`, `gatewayFeePolicy`, `settlementMode`, `status`, `deletedAt` | • `{ slug: 1 }` (unique)<br>• `{ ownerUserId: 1 }`<br>• `{ status: 1 }`<br>• `{ 'razorpay.linkedAccountId': 1 }` (sparse) |
| **3** | `venues` | `src/modules/venues/schemas/venue.schema.ts` | Physical turf locations | `tenantId`, `name`, `slug`, `description`, `sports[]`, `amenities[]`, `photos[]`, `address`, `location` (GeoJSON Point), `timezone`, `contact`, `cancellationPolicy`, `rating`, `status`, `deletedAt` | • `location: '2dsphere'`<br>• `{ status: 1, 'address.city': 1 }`<br>• `{ name: 'text', description: 'text' }`<br>• `{ tenantId: 1, slug: 1 }` (unique)<br>• `{ tenantId: 1, status: 1 }` |
| **4** | `grounds` | `src/modules/venues/schemas/ground.schema.ts` | Individual pitches, courts, and playing surfaces | `tenantId`, `venueId`, `name`, `sport`, `sizeLabel`, `surface`, `capacity`, `slotDurationMinutes`, `operatingHours[]`, `minBookingSlots`, `maxBookingSlots`, `advanceBookingDays`, `bufferMinutes`, `status`, `deletedAt` | • `{ tenantId: 1, venueId: 1 }`<br>• `{ venueId: 1, sport: 1, status: 1 }` |
| **5** | `pricing_rules` | `src/modules/pricing/schemas/pricing-rule.schema.ts` | Time-based, day-based, and holiday pricing rules | `tenantId`, `groundId`, `name`, `priority`, `dayType`, `dates[]`, `startTime`, `endTime`, `pricePaise`, `validFrom`, `validTo`, `active` | • `{ tenantId: 1, groundId: 1, active: 1 }`<br>• `{ groundId: 1, dayType: 1, priority: -1 }` |
| **6** | `slots` | `src/modules/availability/schemas/slot.schema.ts` | Discrete bookable time slots | `tenantId`, `venueId`, `groundId`, `startTime` (UTC), `endTime` (UTC), `status`, `heldByUserId`, `heldUntil`, `bookingId`, `blockReason` | • `{ groundId: 1, startTime: 1 }` (**UNIQUE**)<br>• `{ groundId: 1, startTime: 1, status: 1 }`<br>• `{ status: 1, heldUntil: 1 }` (expiry worker)<br>• `{ tenantId: 1, venueId: 1, startTime: 1 }` |
| **7** | `bookings` | `src/modules/bookings/schemas/booking.schema.ts` | Booking orders and reservation records | `tenantId`, `venueId`, `groundId`, `userId`, `slotIds[]`, `startTime`, `endTime`, `source`, `status`, `bookingCode`, `pricing` (frozen), `customer`, `idempotencyKey`, `cancellation`, `checkedInAt`, `notes` | • `{ tenantId: 1, startTime: 1 }`<br>• `{ userId: 1, createdAt: -1 }`<br>• `{ groundId: 1, startTime: 1 }`<br>• `{ bookingCode: 1 }` (unique)<br>• `{ userId: 1, idempotencyKey: 1 }` (unique)<br>• `{ tenantId: 1, status: 1 }` |
| **8** | `payments` | `src/modules/payments/schemas/payment.schema.ts` | Payment gateway transaction orders and logs | `tenantId`, `bookingId`, `userId`, `gateway`, `gatewayOrderId`, `gatewayPaymentId`, `amountPaise`, `status`, `method`, `rawEvents[]`, `capturedAt` | • `{ gatewayOrderId: 1 }` (unique)<br>• `{ gatewayPaymentId: 1 }` (unique, sparse)<br>• `{ tenantId: 1, bookingId: 1 }`<br>• `{ tenantId: 1, status: 1 }` |
| **9** | `transfers` | `src/modules/payouts/schemas/transfer.schema.ts` | Razorpay Route split transfers to turf owners | `tenantId`, `bookingId`, `paymentId`, `gatewayTransferId`, `amountPaise`, `status`, `holdUntil`, `settledAt` | • `{ gatewayTransferId: 1 }` (unique, sparse)<br>• `{ tenantId: 1, status: 1 }` |
| **10** | `refunds` | `src/modules/payments/schemas/refund.schema.ts` | Gateway refunds for cancelled bookings | `tenantId`, `bookingId`, `paymentId`, `gatewayRefundId`, `amountPaise`, `status`, `reason` | • `{ gatewayRefundId: 1 }` (unique, sparse)<br>• `{ tenantId: 1, bookingId: 1 }` |
| **11** | `coupons` | `src/modules/pricing/schemas/coupon.schema.ts` | Discount codes and promotional vouchers | `tenantId`, `code`, `discountType`, `discountValue`, `minOrderPaise`, `maxDiscountPaise`, `validFrom`, `validTo`, `usageLimit`, `usedCount`, `active` | • `{ tenantId: 1, code: 1 }` (unique) |
| **12** | `reviews` | `src/modules/venues/schemas/review.schema.ts` | Verified customer reviews per completed booking | `tenantId`, `venueId`, `bookingId`, `userId`, `rating` (1-5), `comment`, `reply` | • `{ bookingId: 1 }` (unique)<br>• `{ tenantId: 1, venueId: 1, rating: -1 }` |
| **13** | `notifications` | `src/modules/notifications/schemas/notification.schema.ts` | Push, SMS, and WhatsApp alerts | `userId`, `channel`, `template`, `status`, `data`, `sentAt` | • `{ userId: 1, createdAt: -1 }`<br>• `{ status: 1, createdAt: 1 }` |
| **14** | `audit_logs` | `src/modules/admin/schemas/audit-log.schema.ts` | Immutable trail of administrative and security actions | `actorId`, `tenantId`, `action`, `entity`, `entityId`, `before`, `after`, `ip`, `userAgent` | • `{ tenantId: 1, createdAt: -1 }`<br>• `{ entity: 1, entityId: 1 }`<br>• `{ actorId: 1, createdAt: -1 }` |
| **15** | `idempotency_keys` | `src/common/schemas/idempotency-key.schema.ts` | Prevents duplicate requests and double charges | `key`, `scope`, `responseSnapshot`, `expiresAt` | • `{ key: 1, scope: 1 }` (unique)<br>• `{ expiresAt: 1 }` (TTL: `expireAfterSeconds: 0`) |
| **16** | `webhook_events` | `src/modules/payments/schemas/webhook-event.schema.ts` | Incoming gateway webhook payload log for deduplication | `gateway`, `gatewayEventId`, `eventType`, `payload`, `processedAt` | • `{ gatewayEventId: 1 }` (unique)<br>• `{ gateway: 1, eventType: 1, processedAt: -1 }` |

---

## 3. Entity-Relationship Diagram

```mermaid
erDiagram
    TENANT ||--o{ VENUE : owns
    VENUE ||--|{ GROUND : contains
    GROUND ||--o{ PRICING_RULE : configures
    GROUND ||--|{ SLOT : generates
    TENANT ||--o{ BOOKING : receives
    USER ||--o{ BOOKING : places
    BOOKING ||--|{ SLOT : reserves
    BOOKING ||--|| PAYMENT : settles_via
    PAYMENT ||--o| TRANSFER : routes_to_owner
    PAYMENT ||--o{ REFUND : credits_back
    BOOKING ||--o| REVIEW : rated_by
    TENANT ||--o{ COUPON : offers
```
