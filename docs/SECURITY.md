# TurfHub Security Architecture & OWASP API Top 10 Review

This document details the security posture, controls, and OWASP API Security Top 10 (2023) systematic review for TurfHub (`@turfhub/api`).

---

## 1. Executive Summary & Mandatory Rules

TurfHub enforces ten non-negotiable security and business rules across the platform:
1. **All money is integer paise; never floating point.**
2. **Every tenant-owned collection has `tenantId`; `tenantId` always comes from the authenticated user's context, never from request input.**
3. **All tenant-owned queries must go through a tenant-scoped repository; never query tenant data with raw model calls in controllers or services.**
4. **All payment state changes come from verified, idempotent webhooks, never from client callbacks.**
5. **Booking and payment endpoints accept an idempotency key (`Idempotency-Key`).**
6. **Use DTOs with validation for every endpoint; never trust client input.**
7. **Use MongoDB transactions for multi-document money/booking changes (`withTransaction` / `withTransactionRetry`).**
8. **Write tests for business logic.**
9. **No secrets in code; use env vars and AWS Secrets Manager.**
10. **Commission is stored per tenant in basis points (default 250 = 2.5%).**

---

## 2. OWASP API Security Top 10 (2023) Systematic Review

| OWASP API Category | Vulnerability Description | TurfHub Severity | Implemented Mitigation & Verification |
| :--- | :--- | :--- | :--- |
| **API1:2023 Broken Object Level Authorization (BOLA)** | Attacker accesses or modifies tenant records by replacing IDs in path/body. | **CRITICAL** | • `TenantScopedRepository` enforces `{ tenantId }` filter on every query.<br>• `tenantGuardPlugin` automatically attaches tenant query predicates.<br>• `TenantGuard` verifies authenticated user is authorized for target tenant.<br>• Automated route-policy test (`route-policy.spec.ts`) asserts auth policy on every route. |
| **API2:2023 Broken Authentication** | Compromised credentials, missing token checks, or unvalidated sessions. | **HIGH** | • Firebase Admin SDK validates ID token cryptographically.<br>• `AuthGuard` checks token revocation (`FIREBASE_CHECK_REVOKED=true`).<br>• Session revocation upon account deletion/role change.<br>• Admin routes enforce `ADMIN_REQUIRE_MFA` checking second-factor claims. |
| **API3:2023 Broken Object Property Level Authorization (Mass Assignment)** | Attacker injects privileged fields (`roles`, `tenantId`, `status`, `pricing`) into payload. | **HIGH** | • Global `AppValidationPipe` with `whitelist: true` and `forbidNonWhitelisted: true`.<br>• DTOs define strictly permitted properties.<br>• Automated mass assignment test (`mass-assignment.spec.ts`) verifies rejection of privileged fields on all write routes. |
| **API4:2023 Unrestricted Resource Consumption** | DoS via unbounded requests, oversized payloads, or heavy database scans. | **MEDIUM** | • Distributed Redis throttler (`ThrottlerStorageRedisService`) returning standard `Retry-After`.<br>• Per-endpoint throttlers for auth, quotes, bookings, and webhooks.<br>• Body limits: 1MB JSON, 10MB raw webhook buffer.<br>• Query pagination bounds (`limit <= 100`) and candidate caps. |
| **API5:2023 Broken Function Level Authorization (BFLA)** | Player calls Owner or Admin endpoints by invoking privileged URLs. | **CRITICAL** | • `@Roles()` decorator + `RolesGuard` strictly enforcing role hierarchy (`ADMIN`, `TENANT_OWNER`, `TENANT_STAFF`, `PLAYER`).<br>• Optional IP allowlist (`ADMIN_ALLOWED_IPS`) on `/admin/*`.<br>• Mandatory audit log interceptor on all admin mutations. |
| **API6:2023 Unrestricted Access to Sensitive Business Flows** | Double-booking race conditions, replayed payments, or brute-force hold reservation. | **CRITICAL** | • MongoDB atomic slot hold reservations (`findAndModify` with version/hold check).<br>• Formal `BookingStateMachine` with explicit transition graph.<br>• Double-entry money ledger guarantees debit = credit invariant.<br>• `IdempotencyService` enforces unique keys for booking & payment calls. |
| **API7:2023 Server Side Request Forgery (SSRF)** | API fetching arbitrary attacker-controlled URLs. | **MEDIUM** | • Outbound HTTP calls strictly restricted to known hardcoded vendor hosts (Meta Graph API, Razorpay API, AWS SES, Firebase).<br>• Zero user-supplied URLs fetched by the server. |
| **API8:2023 Security Misconfiguration** | Default credentials, unhardened headers, overly permissive CORS, exposed debug routes. | **HIGH** | • Strict `helmet` configuration (`hidePoweredBy: true`, strict HSTS).<br>• Strict CORS origin allowlist (`CORS_ALLOWED_ORIGINS`); wildcards forbidden in production.<br>• Dev-only controllers (`/dev/*`) excluded when `NODE_ENV=production`.<br>• Boot-time production validator aborts boot if secrets are weak or mocks are enabled. |
| **API9:2023 Improper Inventory Management** | Undocumented endpoints, zombie API versions, or unmonitored shadow routes. | **MEDIUM** | • Single source of truth OpenAPI generation (`SwaggerModule`).<br>• Checked-in `route-policy.json` declaring every endpoint and required permission.<br>• CI test fails if any route lacks declared policy. |
| **API10:2023 Unsafe Consumption of APIs** | Blindly trusting third-party payloads or cascading failures during vendor outages. | **HIGH** | • Webhook HMAC-SHA256 signature verification for Razorpay (`X-Razorpay-Signature`) and Meta WhatsApp (`X-Hub-Signature-256`).<br>• SES SNS notification signature verification.<br>• Circuit breakers and strict outbound timeouts on all third-party integrations.<br>• Webhook deduplication via `webhook_events` collection. |

---

## 3. Detailed Security Controls

### 3.1 Injection Defense (NoSQL Operator Injection)
MongoDB query selectors like `$ne`, `$gt`, `$where`, or `$regex` can be abused if user input is passed directly to queries.
- **Global NoSQL Sanitizer (`NoSqlSanitizerPipe` / `nosql-sanitizer.middleware.ts`)**:
  - Recursively traverses all keys in `req.body`, `req.query`, and `req.params`.
  - Rejects or strips any key starting with `$` or containing `.`.
  - Throws `BadRequestException` with error code `INVALID_INPUT_KEY` if operator keys are detected.
- **Regex Query Sanitization**:
  - All text search queries (e.g. venue search by name, city, locality) escape special regex characters (`[\^$.*+?()[\]{}|\\]`) before constructing RegExp objects.

### 3.2 HTTP Hardening & Network Security
- **Reverse Proxy Trust (`trust proxy`)**:
  - `app.set('trust proxy', 1)` is enabled so Express trusts the AWS ALB as the single upstream proxy.
  - Rate limiting and audit logging extract the true client IP from `X-Forwarded-For` (the first untrusted IP).
- **Security Headers (`helmet`)**:
  - `Strict-Transport-Security`: `max-age=31536000; includeSubDomains; preload`.
  - `X-Content-Type-Options`: `nosniff`.
  - `X-Frame-Options`: `DENY`.
  - `X-XSS-Protection`: `0` (modern standard).
  - `hidePoweredBy`: Removes `X-Powered-By: Express`.
- **CORS Allowlist**:
  - In development: `localhost` origins allowed.
  - In production: Comma-separated list from `CORS_ALLOWED_ORIGINS` (e.g. `https://turfhub.in,https://admin.turfhub.in,https://app.turfhub.in`). Wildcard `*` throws fatal error during boot.

### 3.3 Rate Limiting & Abuse Prevention
- **Distributed Storage**: `@nestjs/throttler` backed by Redis (`ThrottlerStorageRedisService`), ensuring limits apply across all ASG instances.
- **HTTP 429 Responses**: Returns `Retry-After: <seconds>` header.
- **Endpoint Limits**:
  - Auth / Token endpoints: 10 requests / 60s.
  - Slot Quotes / Search: 60 requests / 60s.
  - Booking Creation: 20 requests / 60s.
  - Webhooks: 500 requests / 60s.

### 3.4 Data Protection & PII Minimization
- **Logging Sanitization**:
  - `pino-http` logger configured with redacting serializers.
  - Never logs `Authorization` headers, `Cookie`, Razorpay keys/secrets, Meta tokens, PAN numbers, bank accounts, or FCM tokens.
  - Automated test (`pii-log-scanner.spec.ts`) scans log outputs during test execution to prevent accidental leaks.
- **AWS S3 Storage Security**:
  - `turfhub-kyc`: Private bucket, versioned, server-side encryption (SSE-S3), public access fully blocked, bucket policy enforcing TLS (`aws:SecureTransport`).
  - Presigned URLs for KYC uploads/downloads set to short TTLs (15 minutes maximum).

### 3.5 Admin Hardening & MFA
- **IP Filtering**: If `ADMIN_ALLOWED_IPS` is configured, non-whitelisted IPs receive HTTP 403.
- **Audit Logging**: Every mutation (`POST`, `PUT`, `PATCH`, `DELETE`) under `/admin/*` records:
  - `adminUserId`, `action`, `targetTenantId`, `clientIp`, `userAgent`, `timestamp`, `details`.
- **MFA Enforcement**: When `ADMIN_REQUIRE_MFA=true`, Firebase ID tokens must contain second-factor claims (`sign_in_second_factor`).
