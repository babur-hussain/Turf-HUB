# TurfHub Production Go-Live Checklist

Mandatory verification checklist before opening the TurfHub platform to live public traffic and real financial transactions.

---

## 1. Technical & Architectural Readiness

- [ ] **Security Review & OWASP API Top 10**:
  - [ ] All 126 endpoints have verified auth requirements in `test/security/route-policy.json`.
  - [ ] Dev simulation endpoints (`DevSimulationController`, `DevRazorpaySimulationController`, `DevOutboxController`) are verified absent in production mode.
  - [ ] Global NoSQL injection sanitizer middleware active and tested.
  - [ ] Mass assignment prevention enforced across all write DTOs (`whitelist: true, forbidNonWhitelisted: true`).
  - [ ] PII log scanning test passes with zero plaintext credentials or tokens in logs.
  - [ ] Admin mutation endpoints guarded by IP allowlist, MFA claim check, and write to audit log.
- [ ] **Resilience & Fault Tolerance**:
  - [ ] MongoDB multi-document transactions wrapped in `withTransactionRetry` with exponential backoff and jitter.
  - [ ] Circuit breakers active for Razorpay, Meta WhatsApp, and AWS SES providers.
  - [ ] Graceful shutdown drains in-flight requests and notifies SSE clients with reconnect backoff.
  - [ ] Health check endpoints live: `/health/live` (process), `/health/ready` (dependencies), `/health/deep` (detailed diagnostics).
  - [ ] Background workers and schedulers skip execution when `PROCESS_TYPE === 'api'`.
- [ ] **Data Integrity**:
  - [ ] Baseline database migration `001_initial_schema_indexes` executed and recorded in `migrations` collection.
  - [ ] Core database indexes verified in MongoDB Atlas (`{ groundId: 1, startTime: 1 }` unique, `venues.location: '2dsphere'`).
  - [ ] Automated invariant check (`pnpm invariants:check`) passes with 0 violations across all 6 core business invariants.

---

## 2. Third-Party Integrations & Accounts

- [ ] **Razorpay (Payments & Route Splits)**:
  - [ ] Razorpay production account activated with KYC approved for Route split disbursements.
  - [ ] Production API Key and Secret stored in AWS Secrets Manager.
  - [ ] Webhook registered for endpoint `https://api.turfhub.in/api/v1/webhooks/razorpay` with secret.
  - [ ] Events enabled: `payment.captured`, `payment.failed`, `refund.processed`, `transfer.processed`, `settlement.processed`.
- [ ] **Meta WhatsApp Cloud API**:
  - [ ] Meta Business Manager verified with official Business Phone Number.
  - [ ] Production System User token generated and stored in Secrets Manager.
  - [ ] Booking confirmation and reminder templates approved in WhatsApp Manager (`booking_confirmed_v1`, `booking_reminder_v1`).
  - [ ] Webhook registered and verified for `https://api.turfhub.in/api/v1/webhooks/whatsapp`.
- [ ] **Firebase Authentication & Cloud Messaging**:
  - [ ] Production Firebase project created with production Apple Developer APNs auth key and Android SHA-256 fingerprint.
  - [ ] Service account JSON loaded into AWS Secrets Manager.
- [ ] **AWS SES (Transactional Email)**:
  - [ ] AWS SES moved out of sandbox mode into production tier (request quota increase).
  - [ ] Domain `turfhub.in` verified with Easy DKIM CNAME records, SPF, and DMARC TXT records.
  - [ ] SNS bounce and complaint handling topics wired to alert ops team.

---

## 3. Legal, Tax, and Compliance

- [ ] **Goods & Services Tax (GST)**:
  - [ ] GSTIN registered and configured.
  - [ ] Platform fee receipts include 18% GST (9% CGST + 9% SGST / 18% IGST) breakdown.
- [ ] **Terms & Policies Published**:
  - [ ] Player Terms of Service and Privacy Policy published on website.
  - [ ] Turf Owner Agreement detailing 2.5% platform commission and settlement schedule.
  - [ ] Refund and cancellation policy clearly displayed on checkout screens.

---

## 4. Staged Rollout Schedule

| Phase | Duration | Scope | Gate Criteria |
|---|---|---|---|
| **Phase 0: Staging Rehearsal** | 2 Days | Simulated load tests and chaos drills on staging | `pnpm prod:preflight` 100% green |
| **Phase 1: Internal Alpha** | 3 Days | 1 internal venue, 20 test bookings with real credit cards | 100% successful Razorpay Route transfers & refunds |
| **Phase 2: Closed Beta** | 7 Days | 5 partner turfs in Bengaluru (HSR Layout, Koramangala, Indiranagar) | Zero double-bookings, p95 latency < 400ms |
| **Phase 3: Citywide Rollout** | 14 Days | 50 venues across Bengaluru | Automated daily invariant checker clean |
| **Phase 4: General Availability**| Ongoing | Multi-city expansion (Mumbai, Delhi, Hyderabad) | Auto Scaling Groups active |
