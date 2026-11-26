# TurfHub Web Security & Compliance Architecture

This document describes the security controls, privacy safeguards, and compliance implementations enforced across `apps/web`.

---

## 1. Zero Financial Fee Leakage Policy (Rule 2)

### The Invariant
Players **NEVER** see platform fees, gateway fees, commissions, or owner payout amounts.
- Players only see:
  - `totalPaise` (total amount to pay).
  - Discount lines (e.g. coupon savings).
  - Calculated refund amount from the server.

### Automated Scanner Enforcement
The automated test `apps/web/src/test/no-fee-leak.spec.ts` verifies that:
1. No player route or component renders text patterns matching `platform fee`, `gateway fee`, `convenience fee`, `commission`, or `payout`.
2. All financial amounts on player screens are displayed strictly through `<MoneyText amountPaise={...} />`.

---

## 2. Geolocation Privacy & Zero PII in URLs

### Privacy Implementation
When players click *"Near Me"* for turf search:
1. Latitude and longitude retrieved via `navigator.geolocation` are rounded to **2 decimal places** (~1.1 km precision) before sending to any API query.
2. Coordinates are stored exclusively in temporary browser `sessionStorage` (`turfhub_coords`).
3. The browser URL contains only `near=1`. **Zero exact coordinates or personal location traces appear in browser history, bookmarks, share links, server access logs, or web analytics.**

---

## 3. Content Security Policy (CSP) Matrix

Enforced via `apps/web/src/middleware.ts` with strict HTTP security headers:

| Header | Directives |
| :--- | :--- |
| `Content-Security-Policy` | `default-src 'self'; script-src 'self' 'unsafe-inline' https://checkout.razorpay.com; frame-src 'self' https://api.razorpay.com https://checkout.razorpay.com; connect-src 'self' https://api.razorpay.com https://lumberjack.razorpay.com https://*.firebaseio.com; img-src 'self' data: blob: https:; font-src 'self' data:; style-src 'self' 'unsafe-inline';` |
| `X-Frame-Options` | `DENY` |
| `X-Content-Type-Options` | `nosniff` |
| `Referrer-Policy` | `strict-origin-when-cross-origin` |
| `Permissions-Policy` | `camera=(), microphone=(), geolocation=(self)` |

---

## 4. Digital Personal Data Protection (DPDP) Act 2023 Compliance

Implemented on `/me/settings`:
1. **Right to Portability**:
   - `POST /v1/users/me/export-data` allows players to download their full account history in machine-readable JSON format.
2. **Right to Erasure**:
   - `DELETE /v1/users/me/delete-account` initiates account anonymization.
   - Refusal checks prevent deletion if the player has active, unplayed match bookings or pending refunds.
3. **Session Revocation**:
   - `POST /v1/users/me/revoke-sessions` revokes all active refresh tokens across devices.
4. **Mandatory Communication Safeguard**:
   - The notification preferences matrix forbids disabling all booking communication channels, ensuring players can always receive emergency ground cancellation or match notices.
