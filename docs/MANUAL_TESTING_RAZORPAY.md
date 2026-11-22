# Razorpay TEST Mode Manual Verification Guide

This guide walks through step-by-step end-to-end verification of TurfHub's payment processing, Route split settlements, and ledger engine in **Razorpay TEST mode**.

---

## Prerequisites & Environment Configuration

Ensure your `apps/api/.env` contains valid Razorpay test keys from the [Razorpay Dashboard](https://dashboard.razorpay.com/#/access/api-keys):

```env
# Payments Engine Mode
PAYMENTS_ENABLED=true
PAYMENTS_MODE=razorpay
RAZORPAY_MODE=test

# Razorpay Test Credentials
RAZORPAY_KEY_ID=rzp_test_YourKeyIdHere
RAZORPAY_KEY_SECRET=YourKeySecretHere
RAZORPAY_WEBHOOK_SECRET=YourWebhookSecretHere

# Port and Base URL
PORT=4000
API_BASE_URL=http://localhost:4000
```

Start the API service:

```bash
pnpm --filter api start:dev
```

---

## Step 1: Owner Onboarding & Linked Account Creation

Create an onboarding submission for a turf owner. This invokes Razorpay's v2 Accounts API (`POST /v2/accounts`) to create a linked route account:

```bash
curl -X POST http://localhost:4000/v1/owner/onboarding/composite \
  -H "Authorization: Bearer <OWNER_FIREBASE_JWT>" \
  -H "Content-Type: application/json" \
  -d '{
    "businessName": "Apex Arena Bangalore",
    "contactEmail": "billing@apexarena.in",
    "contactPhone": "+919876543210",
    "pan": "ABCDE1234F",
    "businessType": "private_limited",
    "bankAccount": {
      "accountNumber": "987654321012345",
      "ifscCode": "HDFC0000317",
      "beneficiaryName": "Apex Arena Bangalore Pvt Ltd"
    },
    "address": {
      "street": "100ft Road, Indiranagar",
      "city": "Bengaluru",
      "state": "KA",
      "pincode": "560038"
    }
  }'
```

**Expected Response**:

```json
{
  "status": "UNDER_REVIEW",
  "linkedAccountId": "acc_P1234567890abc",
  "panLast4": "1234",
  "bankAccountLast4": "2345"
}
```

---

## Step 2: Simulate Linked Account Activation

In test mode, simulate Razorpay's webhook indicating KYC approval:

```bash
curl -X POST http://localhost:4000/v1/dev/razorpay/simulate-webhook \
  -H "Content-Type: application/json" \
  -d '{
    "accountId": "acc_P1234567890abc",
    "event": "account.activated"
  }'
```

Verify that the tenant status transitioned to `ACTIVATED`:

```bash
curl -X GET http://localhost:4000/v1/owner/profile \
  -H "Authorization: Bearer <OWNER_FIREBASE_JWT>"
```

---

## Step 3: Player Checkout & Order Creation

A player initiates checkout for one or more slots. The server freezes the price quote and creates an order on Razorpay (`POST /v1/orders`):

```bash
curl -X POST http://localhost:4000/v1/bookings/checkout \
  -H "Authorization: Bearer <PLAYER_FIREBASE_JWT>" \
  -H "Idempotency-Key: idemp_chk_$(date +%s)" \
  -H "Content-Type: application/json" \
  -d '{
    "groundId": "<GROUND_ID>",
    "slotIds": ["<AVAILABLE_SLOT_ID>"]
  }'
```

**Expected Response (201 Created)**:

```json
{
  "bookingId": "65f...",
  "bookingCode": "TH-261123-ABCD",
  "status": "PENDING_PAYMENT",
  "totalPaise": 100000,
  "gatewayOrderId": "order_Qr567890abcdef",
  "keyId": "rzp_test_YourKeyIdHere"
}
```

Notice: **Zero internal financial leakage**. The response never contains platform commission, gateway fee, or tenant payout.

---

## Step 4: Complete Payment in Razorpay Checkout

Using the Razorpay Standard Checkout frontend modal (or Razorpay test payment script), execute the payment using Razorpay's test card:

- **Card Number**: `4000 0000 0000 0002`
- **Expiry**: `12/28`
- **CVV**: `123`
- **OTP**: Any 6 digits (e.g. `123456`)

Alternatively, in local environments, simulate payment capture via the dev endpoint:

```bash
curl -X POST http://localhost:4000/v1/dev/razorpay/simulate-webhook \
  -H "Content-Type: application/json" \
  -d '{
    "event": "payment.captured",
    "paymentId": "pay_test_$(date +%s)",
    "orderId": "order_Qr567890abcdef",
    "amountPaise": 100000
  }'
```

---

## Step 5: Client Payment Sync (Fallback)

If the player returns to the app before the webhook fires, the client calls the sync endpoint:

```bash
curl -X POST http://localhost:4000/v1/bookings/<BOOKING_ID>/payment/sync \
  -H "Authorization: Bearer <PLAYER_FIREBASE_JWT>" \
  -H "Content-Type: application/json" \
  -d '{
    "gatewayPaymentId": "pay_test_12345678",
    "gatewaySignature": "<SIGNATURE_FROM_RAZORPAY_CHECKOUT>"
  }'
```

**Expected Response**:

```json
{
  "bookingId": "65f...",
  "status": "CONFIRMED",
  "bookingCode": "TH-261123-ABCD"
}
```

---

## Step 6: Verify Ledger Invariants & Route Transfer Hold

Query the booking's financial ledger breakdown as an administrator or owner:

```bash
# Check owner transfer status
curl -X GET http://localhost:4000/v1/owner/payments/transfers \
  -H "Authorization: Bearer <OWNER_FIREBASE_JWT>"
```

**Expected Status**:

- `status`: `PROCESSED`
- `onHold`: `true` (held in escrow until slot completion under `AFTER_SLOT`)
- `amountPaise`: `94860` (₹948.60 after 2.5% platform fee and gateway fees)

Verify double-entry ledger balance:

```bash
curl -X GET http://localhost:4000/v1/admin/payments/ledger/booking/<BOOKING_ID> \
  -H "Authorization: Bearer <ADMIN_JWT>"
```

**Verification Check**:
`balanced: true` with total debits == total credits.

---

## Step 7: Booking Completion & Hold Release

When staff checks in the player or the slot end time passes:

```bash
curl -X POST http://localhost:4000/v1/owner/bookings/<BOOKING_ID>/check-in \
  -H "Authorization: Bearer <OWNER_FIREBASE_JWT>"
```

The system transitions booking status to `COMPLETED` and automatically issues `PATCH /v1/transfers/{id}` (`on_hold: false`) to Razorpay Route.

Verify transfer is released:

```bash
curl -X GET http://localhost:4000/v1/owner/payments/transfers \
  -H "Authorization: Bearer <OWNER_FIREBASE_JWT>"
```

`onHold`: `false` (funds ready for settlement to turf owner's bank account).

---

## Step 8: Monthly Statement & GST Tax Invoice

Fetch the turf owner's monthly CSV statement:

```bash
curl -X GET "http://localhost:4000/v1/owner/payments/statement?month=2026-11" \
  -H "Authorization: Bearer <OWNER_FIREBASE_JWT>" \
  -o november_statement.csv
```

View the generated statement CSV:

```bash
cat november_statement.csv
```

Download the sequential platform tax invoice:

```bash
curl -X GET "http://localhost:4000/v1/owner/payments/invoices" \
  -H "Authorization: Bearer <OWNER_FIREBASE_JWT>"
```

Invoices follow strict sequential numbering: `TH/FY26-27/00001`.
