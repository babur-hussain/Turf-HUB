# Venues, Grounds, Pricing & Public Discovery

This document details the architecture, workflows, pricing resolution hierarchy, overnight operating hours logic, and caching strategies implemented in TurfHub.

---

## 1. Venue Lifecycle & Go-Live Flow

Venues transition through five explicit states: `DRAFT`, `PENDING_REVIEW`, `LIVE`, `PAUSED`, and `REJECTED`.
A venue can only be submitted for review and published when all readiness and data integrity checks are satisfied.

```mermaid
flowchart TD
    DRAFT["DRAFT<br/>(Created by Owner)"]
    PR["PENDING_REVIEW<br/>(Submitted by Owner)"]
    LIVE["LIVE<br/>(Approved by Admin)"]
    REJ["REJECTED<br/>(Rejected by Admin)"]
    PAUSED["PAUSED<br/>(Owner or Admin Suspended)"]

    DRAFT -->|"Submit for Review<br/>(8 Preconditions Checked)"| PR
    PR -->|"Admin Approve"| LIVE
    PR -->|"Admin Reject (with Reason)"| REJ
    REJ -->|"Fix issues & resubmit"| PR
    LIVE -->|"Owner Pause / Admin Tenant Suspension"| PAUSED
    PAUSED -->|"Owner Resume / Tenant Unsuspended"| LIVE
```

### 8 Preconditions Checked on Submission

1. **Tenant Readiness**: Tenant status is `ACTIVE` and Razorpay onboarding status is `ACTIVATED`.
2. **Ground Existence**: Venue has at least one `ACTIVE` ground.
3. **Photos**: Venue has at least one photo (`photos.length >= 1`).
4. **Description & Details**: Minimum 20 characters description, valid contact phone and address.
5. **Operating Hours**: Every ground has valid operating hours (open < close or valid overnight window, interval divisible by slot duration).
6. **Pricing Rules Coverage**: `PricingCoverageService` verifies that 100% of generated slots for the next 60 days resolve to a price (zero uncovered slot gaps).
7. **Cancellation Policy**: Verified tiered cancellation policy with non-decreasing refund percentages.
8. **Slots Generated**: Slots generated for the configured rolling window (`advanceBookingDays` or 60 days).

---

## 2. Overnight Operating Hours & Timezone Engine

Turfs in India commonly operate across midnight (e.g. `06:00` to `02:00` next morning).

### Overnight Rule

When `close <= open` in `"HH:mm"`, the operating window extends into the next calendar day:

- **Calculation**: $\text{endMinute} = \text{closeMinute} + 1440$
- **Association**: All slots starting at or after minute 1440 belong to the opening day's ground schedule. For example, a slot from `01:00` to `02:00` on Tuesday morning belongs to Monday's schedule if the facility opened Monday `06:00`.
- **UTC Conversion**: Stored timestamps are strictly UTC. Conversion uses `date-fns-tz` with the venue's explicit IANA timezone (default: `"Asia/Kolkata"`).
- **DST Safety**: Verified with both DST-free (`Asia/Kolkata`) and DST-observing (`Europe/London`) timezones, ensuring consistent slot boundaries without artificial hour shifts.

---

## 3. Pricing Resolution Hierarchy & Coverage

### Resolution Precedence Order

When calculating the price for a bookable slot at a specific date and time:

1. **SPECIFIC_DATES**: Highest precedence. Matches exact calendar dates specified in the rule.
2. **WEEKDAY / WEEKEND**: Second precedence. Evaluated based on the venue local day-of-week (Saturday/Sunday = Weekend, Monday–Friday = Weekday).
3. **ALL**: Catch-all default rate.
4. **Tie Breaking**:
   - `priority` descending (higher integer wins)
   - `createdAt` descending (newest rule wins)

```
+-------------------------------------------------------+
| 1. SPECIFIC_DATES (Dates list match)                  |
+-------------------------------------------------------+
                           |
                           v
+-------------------------------------------------------+
| 2. WEEKDAY / WEEKEND (Day of week match)              |
+-------------------------------------------------------+
                           |
                           v
+-------------------------------------------------------+
| 3. ALL (Global day match)                             |
+-------------------------------------------------------+
                           |
                           v
+-------------------------------------------------------+
| Tie-breakers: Priority (Desc) -> CreatedAt (Desc)     |
+-------------------------------------------------------+
```

### Circular 24-Hour Overlap Detection

Rules cannot overlap if they share the same ground, day type, and priority level. The overlap detector accounts for overnight and midnight-wrapping time windows.

### Zero-Gap Coverage Protection (`PricingCoverageService`)

- On venue go-live submission: every slot for the next 60 days must resolve to a valid price.
- On live venues: Any rule update or deletion that would introduce an unpriced slot gap is rejected with `409 ConflictException`.

---

## 4. Slot Blocking & Atomic Conflicts

Owners can block slots for maintenance or private events:

- **Transaction Safety**: Slot blocking evaluates the entire range inside a MongoDB transaction (`withTransaction`).
- **Zero Partial Updates**: If ANY slot in the requested window is currently `BOOKED` or `HELD`, the transaction aborts with `409 ConflictException`, leaving zero partial modifications.
- **Selective Unblocking**: Unblocking releases only slots stamped with the specified `blockId`, preserving overlapping blocks or unrelated maintenance schedules.

---

## 5. Background Jobs (BullMQ)

Two automated jobs run via BullMQ:

1. **Rolling Slot Window Extension**:
   - Schedule: Nightly at `02:30 IST` (`21:00 UTC` cron: `0 21 * * *`).
   - Operation: Finds all `LIVE` venues and their `ACTIVE` grounds; idempotently generates future slots up to 60 days ahead.
   - Retention Pruning: Prunes `AVAILABLE` and `BLOCKED` slots older than 90 days. **NEVER deletes `BOOKED` slots**.
2. **Hold Expiry Releaser**:
   - Schedule: Runs every minute (`* * * * *`).
   - Operation: Releases expired `HELD` slots back to `AVAILABLE`.

---

## 6. Public Search & Cache Invalidation Strategy

### Privacy & Lean DTO

Public discovery (`GET /v1/venues`) strictly filters to `LIVE` venues of `ACTIVE` tenants. All internal tenant PII (`tenantId`, `bankAccount`, `kyc`, `commissionBps`, `razorpay`) is stripped.

### Redis Caching

- **TTL**: 60 seconds.
- **Cache Keys**:
  - `public:venues:search:<hash>` for search query combinations.
  - `public:venues:slug:<slug>` for venue detail pages.
- **Invalidation Triggers**:
  - Venue status changed (`LIVE` <-> `PAUSED`, etc.)
  - Ground updated or deleted
  - Pricing rules created, modified, or deleted
  - Tenant suspended or unsuspended (clears all public venue caches for that tenant)
