# TurfHub Tenant Onboarding & KYC Architecture

This document outlines the end-to-end owner onboarding, KYC verification, Razorpay Route linked-account setup, and platform administration workflow for TurfHub.

---

## 1. Onboarding State Model & Lifecycle

Tenant onboarding involves three interlocking state machines:

1. **Platform Status** (`tenant.status`): `PENDING` -> `ACTIVE` | `SUSPENDED` (Admin controlled).
2. **KYC Status** (`tenant.kyc.status`): `NOT_STARTED` -> `PENDING` -> `VERIFIED` | `REJECTED`.
3. **Razorpay Linked Account Status** (`tenant.razorpay.onboardingStatus`): `NOT_STARTED` -> `CREATED` -> `UNDER_REVIEW` -> `ACTIVATED` | `NEEDS_CLARIFICATION` | `REJECTED` | `SUSPENDED`.

A tenant can only accept bookings and go live when **both**:

- `tenant.status === ACTIVE` (Admin approved)
- `tenant.razorpay.onboardingStatus === ACTIVATED` (Razorpay verified & activated bank settlement)

### Mermaid State Lifecycle Diagram

```mermaid
stateDiagram-v2
    [*] --> Unregistered

    state "Owner Registration (POST /v1/owner/register)" as Register {
        Unregistered --> TenantPending: Accept Terms & Input Business Details
    }

    state TenantPending {
        [*] --> KycNotStarted
        KycNotStarted --> KycPending: S3 Uploads (PAN, Cheque, ID) & KYC Submit
        KycPending --> RazorpayUnderReview: In-Flight v2 Account Creation
    }

    state "Razorpay Account Webhooks" as RzpEvents {
        RazorpayUnderReview --> RazorpayNeedsClarification: account.needs_clarification
        RazorpayNeedsClarification --> RazorpayUnderReview: Re-submit KYC
        RazorpayUnderReview --> RazorpayActivated: account.activated
        RazorpayUnderReview --> RazorpayRejected: account.rejected
    }

    state "Admin Review (POST /v1/admin/tenants/:id/approve)" as AdminFlow {
        TenantPending --> TenantActive: Admin Verifies KYC & Approves
        TenantPending --> TenantRejected: Admin Rejects with Reason
    }

    state "Operational State" as LiveState {
        TenantActive --> ReadyToAcceptBookings: Razorpay ACTIVATED + Status ACTIVE
        ReadyToAcceptBookings --> TenantSuspended: Admin Suspends (Fraud/Violation)
        TenantSuspended --> TenantActive: Admin Unsuspends
    }
```

---

## 2. Onboarding Lifecycle Steps

### Step 1: Owner Registration (`POST /v1/owner/register`)

- **Precondition**: The user must be authenticated via Firebase and have a verified phone number.
- **Payload**:
  - `businessName`: string (3-100 chars)
  - `businessType`: `INDIVIDUAL` | `PROPRIETORSHIP` | `PARTNERSHIP` | `PRIVATE_LIMITED` | `LLP` | `OTHER`
  - `contactPhone`: string (E.164 format, e.g., `+919876543210`)
  - `contactEmail`: string (valid email format)
  - `city`: string
  - `state`: string
  - `acceptTerms`: `true` (mandatory)
  - `termsVersion`: string (must match `CURRENT_TERMS_VERSION`, default `"1.0"`)
- **Atomic Operations** (Single MongoDB Transaction):
  1. Verifies that the user has fewer than `MAX_TENANTS_PER_USER` (default 3).
  2. Generates a slug from the business name with collision disambiguation.
  3. Inserts new `Tenant` with `PENDING` status, `commissionBps` (default 250 bps = 2.5%), `gatewayFeePolicy: OWNER_BEARS`, and `agreement` details (`acceptedAt`, `ip`, `userAgent`).
  4. Appends `{ tenantId, role: OWNER }` to `user.memberships`.
  5. Adds `OWNER` to `user.roles` if not present.
  6. Emits `TenantRegisteredEvent` and invalidates the user's Redis cache entry.

### Step 2: KYC Document Upload (`POST /v1/owner/kyc/upload-url`)

- **Upload Flow**: Direct client-to-S3/MinIO presigned PUT URLs (valid for 5 minutes).
- **Validation**:
  - `docType`: `PAN_CARD`, `CANCELLED_CHEQUE`, `ID_PROOF`, `ADDRESS_PROOF`, `GST_CERT`, `VENUE_PROOF`
  - `contentType`: `application/pdf`, `image/jpeg`, `image/png`
  - `sizeBytes`: <= 5,242,880 bytes (5MB)
- **Path Isolation**: S3 keys strictly scoped to `tenants/{tenantId}/kyc/{docType}/{randomUUID}.{ext}`.

### Step 3: Document Confirmation (`POST /v1/owner/kyc/documents`)

- **Validation**: Executes `HEAD` request to S3/MinIO bucket to verify:
  1. File actually exists in the bucket.
  2. File size and Content-Type match expected parameters.
  3. S3 key starts strictly with `tenants/{tenantId}/kyc/`.
- **Database Stamping**: Updates `tenant.kyc.documents` metadata (`s3Key`, `type`, `contentType`, `sizeBytes`, `uploadedAt`).

### Step 4: In-Flight KYC & Razorpay Submission (`POST /v1/owner/kyc/submit`)

- **Mandatory Requirements**:
  - Uploaded documents: `PAN_CARD`, `CANCELLED_CHEQUE`, and `ID_PROOF` (or `ADDRESS_PROOF`).
  - Form data: PAN, legal name, registered address, settlement bank details (account number, IFSC, beneficiary name), stakeholder info (name, email, phone).
- **Zero-PII Storage & DPDP Compliance**:
  - Full PAN and bank account numbers are transmitted directly in-flight to Razorpay Route v2 accounts API over TLS.
  - **NEVER** persisted to MongoDB collections (`users`, `tenants`, `audit_logs`).
  - **NEVER** logged in application logs or exception traces.
  - Only masked `panLast4` and `bankAccountLast4` are stored in MongoDB.
- **Razorpay Dispatch**:
  - Calls `POST https://api.razorpay.com/v2/accounts` with `type: "route"`.
  - Stamped `tenant.razorpay.linkedAccountId` and `razorpay.onboardingStatus = UNDER_REVIEW`.

### Step 5: Webhook Processing (`POST /v1/webhooks/razorpay`)

- **Security**: Verifies raw request body HMAC-SHA256 signature using `RAZORPAY_WEBHOOK_SECRET` and timing-safe comparison (`crypto.timingSafeEqual`).
- **Idempotency**: Webhook events logged in `webhook_events` collection; duplicates immediately ignored with `200 OK`.
- **Lifecycle Updates**: Handled transitions for `account.under_review`, `account.needs_clarification`, `account.activated`, `account.rejected`, `account.suspended`.

### Step 6: Admin Review (`/v1/admin/tenants/*`)

- **Presigned Review URLs**: Admin fetching tenant detail gets fresh 5-minute presigned GET URLs to view uploaded KYC documents securely.
- **Approval (`POST /v1/admin/tenants/:id/approve`)**:
  - Verifies presence of mandatory KYC documents before approving.
  - Atomically updates `tenant.status = ACTIVE` and `tenant.kyc.status = VERIFIED`.
  - Records an immutable audit log.
- **Rejection (`POST /v1/admin/tenants/:id/reject`)**:
  - Requires rejection reason string.
  - Updates `tenant.kyc.status = REJECTED` and records reason.
- **Suspension (`POST /v1/admin/tenants/:id/suspend`)**:
  - Updates `tenant.status = SUSPENDED`.
  - Emits `tenant.suspended` event (pauses venues and slot availability).
- **Commission Override (`PATCH /v1/admin/tenants/:id/commission`)**:
  - Governed by environment flag `ALLOW_COMMISSION_OVERRIDE=true`.
  - Bounded strictly between `0` and `1000` basis points (0% - 10%). Default is 250 bps (2.5%).

---

## 3. Tenant Readiness Rules (`TenantReadinessService`)

The `TenantReadinessService` provides two critical methods used by current and future modules:

### 1. `canAcceptBookings(tenantId: string): Promise<boolean>`

Returns `true` if and only if:

```typescript
tenant.status === TenantStatus.ACTIVE &&
  tenant.razorpay?.onboardingStatus === RazorpayOnboardingStatus.ACTIVATED;
```

### 2. `getOnboardingChecklist(tenantId: string): Promise<OnboardingChecklist>`

Returns step-by-step onboarding completion indicators:

- `business_profile`: `done` when business name, contact phone, contact email, and address are present.
- `kyc_documents`: `done` when PAN card, cancelled cheque, and ID proof are uploaded.
- `kyc_submission`: `done` when KYC details and last-4 have been submitted.
- `razorpay_linked_account`: `done` when Razorpay Route `linkedAccountId` exists.
- `razorpay_activation`: `done` when `razorpay.onboardingStatus === ACTIVATED`.
- `admin_approval`: `done` when `tenant.status === ACTIVE`.
- `canGoLive`: overall readiness boolean.
