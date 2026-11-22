# TurfHub Payments, Route Transfers & Ledger Engine

This document provides a comprehensive operational and architectural reference for TurfHub's payment processing, Route split settlements, double-entry financial ledger, reconciliation engine, and automated invoicing.

---

## 1. System Architecture & Operation Modes

TurfHub separates payment gateway interactions behind modular domain ports (`PaymentGatewayPort`, `RefundPort`, `TransferPort`) with strict configuration controls and automated circuit breaking.

### Environment Flags & Kill Switches

| Environment Variable               | Allowed Values                   | Default | Purpose                                                                                                          |
| :--------------------------------- | :------------------------------- | :------ | :--------------------------------------------------------------------------------------------------------------- |
| `PAYMENTS_ENABLED`                 | `true` \| `false`                | `true`  | **Global kill switch**. When `false`, order checkout throws `503 Service Unavailable` (`PAYMENT_SYSTEM_PAUSED`). |
| `PAYMENTS_MODE`                    | `mock` \| `razorpay`             | `mock`  | Selects the active gateway adapter behind `PaymentGatewayPort`, `RefundPort`, and `TransferPort`.                |
| `RAZORPAY_MODE`                    | `live` \| `test` \| `mock`       | `test`  | Configures the underlying `RazorpayService`. In `mock` mode, requests simulate gateway entities locally.         |
| `RAZORPAY_KEY_ID`                  | `rzp_test_...` \| `rzp_live_...` | -       | Razorpay API key identifier.                                                                                     |
| `RAZORPAY_KEY_SECRET`              | String                           | -       | Razorpay API secret key for Basic Auth and signature verification.                                               |
| `RAZORPAY_WEBHOOK_SECRET`          | String                           | -       | Primary HMAC-SHA256 secret for validating webhook signatures.                                                    |
| `RAZORPAY_WEBHOOK_SECRET_PREVIOUS` | String                           | -       | Secondary secret enabling **zero-downtime secret rotation**.                                                     |

### Circuit Breaker Specification

To protect downstream processing and player experience during upstream Razorpay degradation, `RazorpayService` incorporates an automated circuit breaker:

- **Failure Threshold**: 5 consecutive network or 5xx failures within 60 seconds trips the circuit breaker to `OPEN`.
- **Open Window**: When `OPEN`, outbound calls immediately fail-fast and throw `PaymentProviderUnavailableException` (`PAYMENT_PROVIDER_UNAVAILABLE`), automatically rolling back slot holds.
- **Half-Open Probe**: After 30 seconds in `OPEN`, the circuit enters `HALF_OPEN`. The next outbound call is treated as a probe:
  - If successful, the failure counter resets to 0 and the circuit transitions to `CLOSED`.
  - If unsuccessful, the circuit re-enters `OPEN` for another 30 seconds.
- **Manual Control**: Super-admins can inspect and reset breaker status via `POST /v1/admin/payments/circuit-breaker/reset`.

---

## 2. Sequence Diagrams

### 2.1 Checkout & Order Creation Flow

```mermaid
sequenceDiagram
    autonumber
    actor Player as Player App
    participant API as BookingsController
    participant BS as BookingService
    participant SR as SlotRepository
    participant BQS as BookingQuoteService
    participant RZP as PaymentGatewayPort (Razorpay)

    Player->>API: POST /v1/bookings/checkout (groundId, slotIds)
    API->>SR: holdSlots(slotIds, userId)
    alt Slots Unavailable / Conflict
        SR-->>API: ConflictException (SLOT_ALREADY_HELD)
        API-->>Player: 409 Conflict
    else Slots Held Successfully
        SR-->>BS: slots[]
        BS->>BQS: quote(tenant, slots)
        BQS-->>BS: quote { totalPaise, platformFeePaise }
        BS->>RZP: createOrder(totalPaise, bookingCode)
        alt Razorpay API Down / Breaker Open
            RZP-->>BS: PaymentProviderUnavailableException
            BS->>SR: releaseSlots(slotIds)
            BS-->>Player: 503 Service Unavailable
        else Order Created Successfully
            RZP-->>BS: { orderId: "order_..." }
            BS->>BS: Persist PENDING_PAYMENT Booking
            BS-->>Player: 201 Created { bookingId, gatewayOrderId, totalPaise, keyId }
        end
    end
```

### 2.2 Payment Capture & Route Split Transfer Dispatch

```mermaid
sequenceDiagram
    autonumber
    actor RZP as Razorpay Webhook Engine
    participant WH as WebhooksController
    participant PCS as PaymentCaptureService
    participant BS as BookingService
    participant TS as TransferService
    participant LS as LedgerService
    participant DB as MongoDB / Ledger

    RZP->>WH: POST /v1/webhooks/razorpay (payment.captured)
    WH->>WH: Verify HMAC-SHA256 (Primary / Previous Secret)
    WH->>DB: Check webhook_events for idempotency
    alt Already Processed
        WH-->>RZP: 200 OK (Duplicate Ignored)
    else First Delivery
        WH->>PCS: processPaymentCaptured(paymentId, orderId, fee, tax)
        PCS->>BS: confirmFromPayment(orderId, paymentId)
        BS->>BS: BookingStateMachine: PENDING -> CONFIRMED
        PCS->>LS: postPaymentCaptured(booking, payment, fees)
        LS->>DB: Append balanced double-entry rows (Debit Bank, Credit Payable/Revenue)
        PCS->>TS: createTransferForBooking(booking, payment, tenant)
        alt Tenant Account Activated & Mode != T_PLUS_N
            TS->>RZP: POST /v1/payments/{payId}/transfers (on_hold = true/false)
            TS->>DB: Save Transfer { status: PROCESSED, gatewayTransferId }
        else Account Under Review / Unlinked
            TS->>DB: Save Transfer { status: PENDING, parkingReason }
        end
        WH-->>RZP: 200 OK
    end
```

### 2.3 Hold Release on Booking Completion or No-Show

```mermaid
sequenceDiagram
    autonumber
    participant Job as Lifecycle Job / Check-in API
    participant BS as BookingService
    participant TS as TransferService
    participant RZP as Razorpay Route API
    participant LS as LedgerService

    alt Slot Ends or Staff Marks Check-in
        Job->>BS: completeBooking(bookingId)
    else Player Does Not Attend
        Job->>BS: markNoShow(bookingId)
    end
    BS->>BS: BookingStateMachine -> COMPLETED / NO_SHOW
    BS->>TS: releaseTransferHoldForBooking(bookingId)
    TS->>RZP: PATCH /v1/transfers/{gatewayTransferId} { on_hold: false }
    TS->>TS: transfer.onHold = false
    TS->>LS: postSettlementHoldReleased(transfer)
    LS->>DB: Append Ledger (Debit Settlement Escrow, Credit Tenant Bank / Payable)
```

---

## 3. Net Owner Payout & Fee Formulas

TurfHub strictly adheres to integer paise math across all calculations. Never use floating-point arithmetic for monetary calculations.

### Closed-Form Circularity Resolution

Under `OWNER_BEARS`, the turf owner bears the Razorpay Route transfer processing fee ($F_{\text{route}}$) and applicable 18% GST ($T_{\text{route}}$). Because Route fees depend on the net transferred amount ($T$), an algebraic circular dependency exists:
$$T = \text{totalPaise} - \text{platformFee} - F_{\text{payment}} - T_{\text{payment}} - (F_{\text{route}} + T_{\text{route}})$$
Since Razorpay charges Route fees as a percentage $r$ plus fixed paise $c$ subject to GST rate $g = 0.18$:
$$F_{\text{route}} + T_{\text{route}} = \text{round}\left( (T \cdot r + c) \cdot (1 + g) \right)$$
TurfHub resolves this circularity using the closed-form algebraic derivation:
$$T = \left\lfloor \frac{\text{totalPaise} - \text{platformFee} - \text{gatewayFeeWithTax} - \text{round}(c \cdot (1 + g))}{1 + r \cdot (1 + g)} \right\rfloor$$
This guarantees that the final transfer amount plus all associated gateway fees and platform commissions exactly sum to the player's total payment.

### Worked Numerical Examples (₹1,000 Booking = 100,000 paise)

Assume:

- $\text{totalPaise} = 100,000$ (₹1,000)
- $\text{commissionBps} = 250$ (2.5%) $\implies \text{platformFeePaise} = 2,500$ (₹25)
- Standard Razorpay Payment Gateway Fee: $2\% + 18\% \text{ GST} \implies 2,000 + 360 = 2,360 \text{ paise}$
- Route Transfer Fee: $0.25\% + 18\% \text{ GST} \implies r = 0.0025, c = 0$

#### Policy 1: `OWNER_BEARS` (Default)

1. Base net amount before route fee:
   $$100,000 - 2,500 - 2,360 = 95,140 \text{ paise}$$
2. Route fee denominator with GST:
   $$1 + 0.0025 \times 1.18 = 1.00295$$
3. Exact transfer amount:
   $$T = \lfloor 95,140 / 1.00295 \rfloor = 94,860 \text{ paise (₹948.60)}$$
4. Route fee with tax:
   $$94,860 \times 0.0025 \times 1.18 = 280 \text{ paise (₹2.80)}$$
5. Verification:
   $$94,860 + 2,500 + 2,360 + 280 = 100,000 \text{ paise (Exact 0 variance)}$$

#### Policy 2: `PLATFORM_BEARS`

1. Net transfer amount:
   $$T = \text{totalPaise} - \text{platformFee} = 100,000 - 2,500 = 97,500 \text{ paise (₹975.00)}$$
2. Platform absorbs both:
   - Payment gateway fee: $2,360 \text{ paise}$
   - Route transfer fee: $\text{round}(97,500 \times 0.0025 \times 1.18) = 288 \text{ paise}$
3. Net platform revenue:
   $$2,500 - 2,360 - 288 = -148 \text{ paise (Platform subsidizes short-term promo)}$$

---

## 4. Refund Sagas (Cases A, B, C, D)

```mermaid
flowchart TD
    Start([Cancellation Triggered]) --> CheckTransfer{Associated Transfer Exists?}
    CheckTransfer -- No --> GatewayRefund[Issue Razorpay Gateway Refund]
    CheckTransfer -- Yes --> CheckHold{Transfer On Hold?}

    CheckHold -- Yes: Case A (100% Refund) --> RevFullHold[Reverse 100% Transfer On Hold]
    RevFullHold --> GatewayRefund

    CheckHold -- Yes: Case B (Partial Refund) --> RevPartialHold[Reverse Transfer On Hold]
    RevPartialHold --> CreateRetainedTrf[Dispatch Replacement Transfer for Retained Portion]
    CreateRetainedTrf --> GatewayRefund

    CheckHold -- No: Settled --> RevSettled{Reverse From Linked Account Balance}
    RevSettled -- Success: Case C Settled --> GatewayRefund
    RevSettled -- Failed / Insufficient Balance --> FlagBlocked[Flag REFUND_BLOCKED_REVERSAL]
    FlagBlocked --> AdminFallback[Admin Force Refund from Platform Escrow]
    AdminFallback --> GatewayRefund

    CheckHold -- Owner Cancellation: Case D --> RevOwnerCancel[Reverse 100% Transfer On Hold]
    RevOwnerCancel --> ZeroFee[Zero Platform Fee]
    ZeroFee --> GatewayRefund

    GatewayRefund --> PostLedger[Append Double-Entry Ledger Rows]
    PostLedger --> End([Refund Complete])
```

- **Case A (Player cancel, 100% refund, on-hold)**: Transfer is reversed via `POST /v1/transfers/{id}/reversals` (`reverse_all=true`). Gateway refunds 100% to player. Platform fee becomes 0.
- **Case B (Player cancel, partial refund e.g. 50%, on-hold)**: Original transfer is reversed. A new replacement Route transfer is dispatched for the retained amount. Platform fee recalculated on retained amount only.
- **Case C (Player cancel, transfer already settled)**: Attempt reversal from linked account balance. If the account lacks funds, the saga marks `REFUND_BLOCKED_REVERSAL`. An administrator executes `POST /v1/admin/payments/bookings/:id/force-refund` to refund player from platform reserve and generate a tenant debit receivable.
- **Case D (Owner-initiated cancellation)**: Always 100% refund to player, regardless of hours before slot. Platform fee is 0. Transfer is reversed.

---

## 5. Double-Entry Money Ledger

The `ledger_entries` collection is protected by the database-level `appendOnlyPlugin`. Modifications and deletions throw `LedgerMutationForbiddenError`.

### Ledger Account Directory

| Account Code | Name                          | Classification | Normal Balance |
| :----------- | :---------------------------- | :------------- | :------------- |
| `1010`       | `ASSET_CLEARING_RAZORPAY`     | Asset          | Debit          |
| `1020`       | `ASSET_ESCROW_SETTLEMENT`     | Asset          | Debit          |
| `1030`       | `ASSET_RECEIVABLE_TENANT`     | Asset          | Debit          |
| `2010`       | `LIABILITY_PAYABLE_TENANT`    | Liability      | Credit         |
| `2020`       | `LIABILITY_PLAYER_REFUND`     | Liability      | Credit         |
| `4010`       | `REVENUE_PLATFORM_COMMISSION` | Revenue        | Credit         |
| `5010`       | `EXPENSE_GATEWAY_FEES`        | Expense        | Debit          |

### Invariant Constraint

Every financial operation generates a batch of ledger lines satisfying:
$$\sum \text{Debits} \equiv \sum \text{Credits}$$
Posting an unbalanced transaction throws `LedgerInvariantViolationError` and rolls back the database transaction.

---

## 6. Financial Invoicing & Owner Statements

### Sequential Gap-Free Invoicing

- Invoices are issued for monthly platform commissions under `invoices`.
- Sequence format: `TH/FY{YY}-{YY}/{00001}` (e.g., `TH/FY26-27/00001`).
- Atomic gap-free sequential numbers are guaranteed via transactional counter documents in `invoice_counters`.

### Owner Monthly Statements

- Turf owners can fetch summaries and RFC-4180 CSV statements via `GET /v1/owner/payments/statement?month=YYYY-MM`.
- The CSV statement details every booking: `Booking Code, Date, Total Paid, Platform Commission, Gateway Fee, Net Payout, Status`.

---

## 7. Incident & Operational Runbooks

### Runbook 1: Webhook Outage & Recovery

If Razorpay webhooks stop delivering (e.g. gateway incident, upstream DNS failure):

1. **Automated Recovery**: The hourly missed-webhook recovery job queries bookings in `PENDING_PAYMENT` between 15 and 90 minutes old and calls `RazorpayService.fetchOrderPayments(orderId)`. Captured payments are recovered automatically.
2. **Manual Reconciliation**: An administrator can trigger an on-demand audit:
   ```bash
   curl -X POST http://localhost:4000/v1/admin/payments/reconcile \
     -H "Authorization: Bearer <ADMIN_TOKEN>" \
     -H "Content-Type: application/json" \
     -d '{"date": "2026-11-23"}'
   ```

### Runbook 2: Failed Route Transfer Investigation

If a transfer fails or remains in `PENDING`:

1. Check `transfer.parkingReason`. Common reasons:
   - `ACCOUNT_UNDER_REVIEW`: Owner's linked account is not yet activated.
   - `MISSING_LINKED_ACCOUNT`: Owner has not completed KYC.
2. Once the tenant's account reaches `ACTIVATED` via webhook, the system auto-unparks and executes pending transfers.

### Runbook 3: Handling `REFUND_BLOCKED_REVERSAL`

1. When a player is entitled to a refund but the linked turf account has insufficient balance to reverse the settled transfer, the refund saga flags `REFUND_BLOCKED_REVERSAL`.
2. Inspect the booking via `GET /v1/admin/payments/disputes`.
3. To protect player trust, issue a forced platform refund:
   ```bash
   curl -X POST http://localhost:4000/v1/admin/payments/bookings/<BOOKING_ID>/force-refund \
     -H "Authorization: Bearer <ADMIN_TOKEN>"
   ```
4. This credits the player, debits platform reserve, and posts an entry to `ASSET_RECEIVABLE_TENANT` for clawback against future bookings.

### Runbook 4: Zero-Downtime Webhook Secret Rotation

To rotate `RAZORPAY_WEBHOOK_SECRET` without dropping in-flight webhooks:

1. Generate the new secret in Razorpay Dashboard.
2. Set `RAZORPAY_WEBHOOK_SECRET_PREVIOUS=<OLD_SECRET>` in `apps/api/.env`.
3. Set `RAZORPAY_WEBHOOK_SECRET=<NEW_SECRET>` in `apps/api/.env`.
4. Deploy the API. The receiver verifies signatures against `RAZORPAY_WEBHOOK_SECRET` first, and seamlessly falls back to `RAZORPAY_WEBHOOK_SECRET_PREVIOUS`.
5. Update the webhook secret in Razorpay Dashboard.
6. Once verified, remove `RAZORPAY_WEBHOOK_SECRET_PREVIOUS`.
