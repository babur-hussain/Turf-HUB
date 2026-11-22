# Razorpay Route Linked Accounts & Webhooks Integration

This document details the Razorpay Route integration for TurfHub, using the v2 Accounts API for composite onboarding, automated webhook verification, and the local developer simulator.

---

## 1. Overview & Economics

TurfHub operates a multi-tenant marketplace where:

- Players pay for slots via Razorpay Payment Gateway.
- The platform retains a commission (default `250 bps` = `2.5%`).
- The remaining funds (minus gateway fee according to `gatewayFeePolicy`) settle to the turf owner's linked bank account via **Razorpay Route**.
- All monetary amounts in TurfHub are represented strictly in integer **paise** (1 INR = 100 paise). Commission is expressed in basis points (1% = 100 bps).

---

## 2. Razorpay Route v2 Accounts API

TurfHub utilizes Razorpay's v2 Accounts API for composite onboarding:

- **Endpoint**: `POST https://api.razorpay.com/v2/accounts`
- **Authentication**: HTTP Basic Auth (`RAZORPAY_KEY_ID:RAZORPAY_KEY_SECRET`)
- **Account Type**: `route`

### Request Payload Structure

```json
{
  "email": "contact@turfarena.com",
  "phone": "+919876543210",
  "type": "route",
  "legal_business_name": "Turf Arena Pvt Ltd",
  "business_type": "private_limited",
  "contact_name": "Gaurav Kumar",
  "profile": {
    "category": "sports",
    "subcategory": "sports_club",
    "addresses": {
      "registered": {
        "street1": "12 Brigade Road",
        "city": "Bengaluru",
        "state": "KA",
        "postal_code": "560001",
        "country": "IN"
      }
    }
  },
  "legal_info": {
    "pan": "ABCDE1234F",
    "gst": "29ABCDE1234F1Z5"
  },
  "notes": {
    "tenantId": "65f1234567890abcdef12345"
  },
  "settlements": {
    "account_number": "987654321012345",
    "ifsc_code": "HDFC0000317",
    "beneficiary_name": "Turf Arena Pvt Ltd"
  },
  "stakeholders": [
    {
      "name": "Gaurav Kumar",
      "email": "gaurav@example.com",
      "phone": "+919876543210",
      "kyc": {
        "pan": "ABCDE1234F"
      }
    }
  ]
}
```

### Response Mapping

Razorpay returns:

- `id`: The linked account ID (e.g. `acc_M1234567890abc`).
- `status`: Account status (e.g. `created`, `under_review`, `activated`, `needs_clarification`, `rejected`, `suspended`).

---

## 3. Webhook Receiver & Verification

- **Endpoint**: `POST /v1/webhooks/razorpay`
- **Header**: `X-Razorpay-Signature`
- **Secret**: `RAZORPAY_WEBHOOK_SECRET`

### Security Guarantees:

1. **Raw Body Validation**: NestJS `rawBody: true` is enabled in `main.ts` so the exact unparsed payload buffer is verified.
2. **HMAC-SHA256**: The signature is computed as:
   ```typescript
   const expectedSignature = crypto
     .createHmac('sha256', webhookSecret)
     .update(rawBody)
     .digest('hex');
   ```
3. **Timing-Safe Equality**: Signatures are compared using `crypto.timingSafeEqual` to eliminate timing attacks.
4. **Idempotency & Replay Protection**:
   Every incoming event has a unique event ID or composite hash stored in `webhook_events`. Repeated deliveries are safely discarded with `200 OK`.

### Lifecycle Events Supported

| Event Name                    | Internal Status       | Description                                                                   |
| :---------------------------- | :-------------------- | :---------------------------------------------------------------------------- |
| `account.under_review`        | `UNDER_REVIEW`        | Razorpay operations team is reviewing documents.                              |
| `account.needs_clarification` | `NEEDS_CLARIFICATION` | Additional document or bank information is required.                          |
| `account.activated`           | `ACTIVATED`           | Linked account is live and ready for settlements. Stamped with `activatedAt`. |
| `account.rejected`            | `REJECTED`            | KYC or verification rejected by Razorpay.                                     |
| `account.suspended`           | `SUSPENDED`           | Account suspended due to risk or compliance policy.                           |

---

## 4. Zero-PII & DPDP Compliance

In compliance with India's Digital Personal Data Protection (DPDP) Act:

1. **In-Flight Only**: Sensitive KYC attributes (`pan`, `accountNumber`) exist only in memory during the outbound HTTPS call to Razorpay.
2. **Storage Masking**: MongoDB stores only the non-sensitive trailing characters:
   - `kyc.panLast4`: string (e.g., `"1234"`)
   - `kyc.bankAccountLast4`: string (e.g., `"5678"`)
3. **Audit Redaction**: System audit logs (`AuditLog`) store only boolean flags (`hasGstin: true`) and masked last-4 strings. Full PAN and bank numbers are scrubbed prior to writing.

---

## 5. Development Simulator & Mock Mode

When `RAZORPAY_MODE=mock` is configured in `apps/api/.env`:

- Outbound API calls to `api.razorpay.com` are intercepted by `RazorpayService`.
- A deterministic mock linked account (`acc_mock_<random>`) is generated with status `under_review`.
- Developers can trigger webhook events locally without needing a live Razorpay sandbox tunnel.

### Simulating Webhooks Locally

```bash
curl -X POST http://localhost:4000/v1/dev/razorpay/simulate-webhook \
  -H "Content-Type: application/json" \
  -d '{
    "accountId": "acc_mock_65f12345",
    "event": "account.activated"
  }'
```

This endpoint constructs a compliant Razorpay event envelope, computes the real HMAC-SHA256 signature using `RAZORPAY_WEBHOOK_SECRET`, and forwards it directly to `POST /v1/webhooks/razorpay`.

---

## 6. Razorpay Route Documentation Notes & Ambiguities

During integration with the current Razorpay Route developer documentation, the following details were observed:

1. **v1 vs. v2 Linked Accounts**:
   - Razorpay's older v1 API (`POST /v1/accounts`) required creating accounts and separately attaching stakeholders and bank accounts via sub-resources.
   - The modern v2 API (`POST /v2/accounts`) provides a single composite payload (`type: "route"`), simplifying multi-step onboarding into a single call. TurfHub uses this composite format.
2. **Webhook Envelope Variations**:
   - For linked account lifecycle events, Razorpay delivers payloads under `payload.account.entity` or `payload.account`. The TurfHub webhook processor tolerates both formats:
     ```typescript
     const entity = payload?.account?.entity || payload?.account || payload?.entity;
     ```
3. **State Transitions**:
   - Razorpay accounts may transition from `under_review` -> `needs_clarification` -> `under_review` -> `activated`. TurfHub stores the timestamp `activatedAt` upon receipt of `account.activated`.

---

## 7. Gateway & Route API Endpoints Used

| API Resource              | Endpoint                       | Method  | Purpose in TurfHub                                                           |
| :------------------------ | :----------------------------- | :------ | :--------------------------------------------------------------------------- |
| **Orders**                | `/v1/orders`                   | `POST`  | Create payment order with exact quoted `amount` (paise) and `currency: INR`. |
| **Payments**              | `/v1/payments/{id}`            | `GET`   | Fetch captured payment metadata, fee, and tax fields.                        |
| **Route Transfers**       | `/v1/payments/{id}/transfers`  | `POST`  | Create split transfer to linked account with `on_hold` flag.                 |
| **Transfer Hold Control** | `/v1/transfers/{id}`           | `PATCH` | Release settlement hold (`on_hold: false`) upon slot completion or no-show.  |
| **Transfer Reversals**    | `/v1/transfers/{id}/reversals` | `POST`  | Reverse transfer (`reverse_all=true` or partial amount) during cancellation. |
| **Refunds**               | `/v1/payments/{id}/refunds`    | `POST`  | Issue instant or normal gateway refund to original payment source.           |
| **Settlements**           | `/v1/settlements`              | `GET`   | Audit platform and linked account settlement batches.                        |

---

## 8. Webhook Event Payload Mapping

| Razorpay Webhook Event    | Entity Path               | System Reaction & State Machine Action                                       |
| :------------------------ | :------------------------ | :--------------------------------------------------------------------------- |
| `payment.captured`        | `payload.payment.entity`  | Confirms booking, posts double-entry ledger entries, creates Route transfer. |
| `payment.failed`          | `payload.payment.entity`  | Logs payment failure reason, leaves hold to expire or be retried.            |
| `transfer.processed`      | `payload.transfer.entity` | Updates transfer status to `PROCESSED`, saves settlement timestamps.         |
| `transfer.failed`         | `payload.transfer.entity` | Flags transfer as `FAILED`, alerts admin for settlement intervention.        |
| `refund.processed`        | `payload.refund.entity`   | Advances refund saga step to `COMPLETED`, records bank ARN.                  |
| `refund.failed`           | `payload.refund.entity`   | Marks refund as `FAILED`, triggers operational investigation.                |
| `payment.dispute.created` | `payload.dispute.entity`  | Freezes pending owner payout transfer, notifies turf owner.                  |
| `payment.dispute.won`     | `payload.dispute.entity`  | Unfreezes owner payout transfer, restores normal settlement schedule.        |
| `payment.dispute.lost`    | `payload.dispute.entity`  | Clawback from owner payable, closes dispute liability.                       |

---

## 9. Closed-Form Circular Route Fee Resolution

Under `OWNER_BEARS`, the owner absorbs Razorpay's Route fee ($F_{\text{route}} + T_{\text{route}}$). To prevent infinite loop iterations or floating-point rounding drifts, TurfHub implements the closed-form algebraic solution:

$$T = \left\lfloor \frac{\text{totalPaise} - \text{platformFee} - \text{gatewayFeeWithTax} - \text{round}(c \cdot (1 + g))}{1 + r \cdot (1 + g)} \right\rfloor$$

Where:

- $r$ is the variable Route fee fraction (default 0.0025 = 0.25%).
- $c$ is the fixed Route fee in paise (default 0).
- $g$ is the Goods & Services Tax rate (0.18 = 18%).
- All intermediate fee calculations are rounded to integer paise using `Math.round`.
