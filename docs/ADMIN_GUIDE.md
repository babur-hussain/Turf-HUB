# TurfHub Admin Operations Console: Operator Guide

This document is the authoritative standard operating manual for administrators, operations personnel, and finance supervisors operating on the TurfHub Marketplace (`admin.turfhub.in` / `/admin/*`).

---

## 1. Safety Architecture & Core Operating Principles

The TurfHub Admin Console is designed for financial correctness, auditability, and defense-in-depth:

1. **Integer Paise Financial Rule**: All monetary values are strictly processed and formatted in integer paise. The server is the sole financial authority; the console never computes or estimates fees or refunds locally.
2. **Dual-Custody (Maker-Checker)**: High-risk operations require two independent administrators. Requesters cannot approve their own requests.
3. **PII Masking by Default**: All sensitive phone numbers, emails, PANs, and bank accounts are masked on load. Revealing PII is rate-limited (30 reveals/hour per admin) and auto re-masks after 30 seconds.
4. **Balanced Ledger Verification**: Every booking case file verifies $\sum \text{Debits} \equiv \sum \text{Credits}$ across double-entry ledger accounts. Discrepancies immediately alert operators.
5. **Session Safety & Timeouts**: Inactivity of 30 minutes triggers a 60-second warning modal followed by automatic signout. Production environment carries an explicit crimson border and danger badge.

---

## 2. Maker-Checker Dual Custody Workflow (`/admin/approvals`)

### High-Risk Actions Requiring Dual Authorization

The following 5 actions cannot be executed unilaterally by a single administrator when `ADMIN_MAKER_CHECKER=true`:

1. **Manual Customer Refund** above `ADMIN_REFUND_APPROVAL_THRESHOLD_PAISE` (Default: ₹1,000.00 / 100,000 paise).
2. **Force Refund**: Immediate booking cancellation and refund override.
3. **Early Transfer Release**: Unlocking funds from owner escrow prior to the daily 04:00 AM IST T+1 payout window.
4. **Commission Rate Override**: Modifying a tenant's contractual fee basis points away from the default 250 bps (2.50%).
5. **Tenant Suspension with Active Bookings**: Suspending a venue operator who has confirmed player slots scheduled.

### Maker-Checker Queue Rules

- **Submission (Maker)**: Administrator initiates the action, inputs mandatory justification note ($\ge 10$ characters), and submits. Request enters `approval_requests` collection in `PENDING` state with a 24-hour expiration timer.
- **Verification (Checker)**: An independent administrator reviews the case under `/admin/approvals`.
- **Self-Approval Prohibition**: If `requestedBy === currentAdminId`, the "Authorize & Execute" button is strictly disabled and rejected with `403 Forbidden (SELF_APPROVAL_FORBIDDEN)` on the API.
- **Single-Admin Fallback**: When `ADMIN_MAKER_CHECKER=false` (e.g. single-admin staging/dev setup), the UI renders an amber warning banner advising that dual custody is bypassed.

---

## 3. PII Masking & Controlled Reveal Policy

- **Default State**:
  - Phone: `+91 98*** **210`
  - Email: `par****@royalarenasports.in`
  - PAN: `ABCDE891FF` (Partially masked)
  - Bank Account: `•••• •••• 4589`
- **Reveal Procedure**:
  - Click the eye icon next to any masked value.
  - Client sends `POST /admin/reveal` with `{ entityType, entityId, field, reason }`.
  - Backend checks Redis hourly reveal quota ($\le 30$ per admin per hour).
  - Unmasked string is stored only in ephemeral React component state (`useState`). It is never persisted to localStorage or sessionStorage.
  - A 30-second countdown timer runs in the UI. At $t=0$, component unmounts the unmasked value and restores the mask.

---

## 4. In-App Ephemeral KYC Document Viewer

- Document preview links use AWS S3 presigned URLs valid for strictly **5 minutes** (300 seconds).
- Document iframe/canvas viewer disables right-click context menus (`onContextMenu={(e) => e.preventDefault()}`) and suppresses browser download toolbars.
- An audit notice banner states: _"Viewing Monitored & Audit-Logged 5m Ephemeral URL"_.
- On tab close or navigation, cached preview references are immediately purged from memory.

---

## 5. Daily Automated Bank Reconciliation (`/admin/finance`)

### Daily 04:00 AM IST Audit Job

Every morning at 04:00 AM IST, an automated background job (`ReconciliationService`) executes:

1. Fetches all payments captured in local MongoDB over the previous 24 hours.
2. Fetches the Razorpay Settlement & Payments Report via the Razorpay API.
3. Cross-compares order IDs, captured amounts in paise, and gateway fee deductions.
4. Categorizes results:
   - `MATCHED`: 100% agreement between local ledger and bank.
   - `DISCREPANCIES_RESOLVED`: Discrepancy detected (e.g. dropped webhook) and auto-recovered via missing webhook poller.
   - `ACTION_REQUIRED`: Discrepancy flagged for human operator review.

### Operator Actions on Discrepancies

- Navigate to `/admin/finance`.
- Inspect the Daily Automated Reconciliation Ledger table.
- Click `Run Recon Now` to trigger a manual on-demand reconciliation run.
- Click `Export CSV` to download financial settlement reports for statutory GST accounting.

---

## 6. Incident Response & Runbook Anchors

| Runbook Anchor        | Incident Scenario                                     | Operator Resolution Procedure                                                                                                                                                                                                                        |
| :-------------------- | :---------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `#webhook-replay`     | Razorpay webhook dropped during network blip          | Navigate to `/admin/payments`, search the `pay_...` ID, and click **Re-sync**. System replays HMAC-SHA256 verification and transitions booking to `CONFIRMED`.                                                                                       |
| `#transfer-retry`     | Route payout to tenant fails due to invalid bank IFSC | Navigate to `/admin/tenants/[id]`, verify corrected bank cheque in KYC viewer, then open `/admin/transfers` and click **Retry Transfer**.                                                                                                            |
| `#slot-unlock`        | Player dispute or emergency venue closure             | Open booking case file `/admin/bookings/[id]`, click **Force Refund (Dual Approval)**, type booking code `#TH-...`, enter reason ($\ge 10$ chars), and have checker authorize in `/admin/approvals`. Slot is unlocked immediately for other players. |
| `#pii-quota-exceeded` | Admin hits 30 reveals/hour rate limit                 | Quota resets automatically at the top of the hour. If emergency access is required, a Super Admin can approve via server console.                                                                                                                    |

---

## 7. Platform Settings & Feature Flags (`/admin/settings`)

- Backed by the unified `admin_settings` collection (`GET /admin/settings`, `PATCH /admin/settings` with `reason`), Redis + in-memory caching, automatic cache invalidation on update, and immutable `AuditLog` entries (`ADMIN_SETTINGS_UPDATED`).
- Configurable keys include `defaultCommissionBps`, `refundThresholdPaise`, `transferHoldHours`, `maintenanceMode`, and `scoring.enabledPacks` (toggles which sport scoring rule packs are available for new match creation; historical/live matches remain operational).
- Saving from `/admin/settings` opens `AdminConfirmDialog` with a Before/After JSON diff preview and mandatory operational reason ($\ge 10$ chars).
