# TurfHub Admin Design Language Addendum

## 1. Overview & Philosophy
TurfHub Admin is a dense, high-throughput internal operations console for managing a real-time payments marketplace.
- **Priority**: Correctness, safety, auditability, and cognitive scanability supersede decorative flourishes.
- **Visual Harmony**: Built using the same design tokens, color palette (Forest Green `#15803d` / Warm Amber `#d97706` / Crimson `#dc2626`), and Radix UI primitives as TurfHub's player and owner apps, but in a dedicated **Compact Ops Mode**.

---

## 2. Density & Typography Rules

### 2.1 Information Density
- **Table Rows**: Target height of **40px to 44px** (`h-10` to `h-11`).
- **Padding**: Compact cell padding (`px-3 py-2`).
- **Tabular Lining Figures**: All financial numbers, timestamps, booking codes, and counters enforce `font-variant-numeric: tabular-nums` to ensure exact column alignment across hundreds of rows.
- **Monospace Identifiers**: UUIDs, booking codes (`#TH-XXXXXX`), transaction IDs (`pay_...`, `order_...`), PAN numbers, and audit hashes render in `font-mono text-xs`.
- **Currency & Numerics**: Right-aligned across all table columns with sticky column totals at the foot.

### 2.2 Risk Signalling Color Hierarchy
Every action, badge, and modal conforms to a strict three-tier color hierarchy:

| Risk Tier | Visual Token | Context & Usage | Example Admin Actions |
| :--- | :--- | :--- | :--- |
| **Tier 1: Neutral / Read-Only** | Slate / Gray (`text-muted-foreground`, `border-border`) | Data inspection, filtering, pagination, search, audit exploration. | Filter tenant list, export CSV, search by code. |
| **Tier 2: Amber / Reversible Writes** | Warm Amber (`bg-amber-500/15 text-amber-600 border-amber-500/30`) | Reversible write operations, warning banners, unhiding reviews, notification retry. | Administratively pause a venue, unhide review, maker-checker disabled notice. |
| **Tier 3: Red / Critical & Financial** | Crimson / Rose (`bg-rose-500/15 text-rose-600 border-rose-500/30`) | Irreversible operations, money movements, account suspensions, forced refunds. | Manual refund, force refund, release transfer hold, suspend tenant, block user. |

---

## 3. Component & Layout Patterns

### 3.1 Side-by-Side Review Layout (Tenants & KYC)
For reviewing sensitive KYC onboarding documents:
- Left pane (45% width): Sandboxed in-app KYC document viewer (no download button, right-click disabled, monitored audit watermark).
- Right pane (55% width): Checklist of verified legal data (business type, GSTIN, PAN match, bank account verification, agreement timestamp).
- Admin never loses context by switching tabs or downloading local files.

### 3.2 Case-File Pattern (Bookings & Payments)
Single-page comprehensive dossier for incident investigation:
- **Header**: Status badge, customer summary with 1-click reveal, venue and ground snapshot.
- **Timeline**: Chronological event trace combining booking state machine, Razorpay webhook events, and notification deliveries.
- **Balanced Ledger Card**: Double-entry ledger table displaying debits, credits, and verification check (`sum(Debits) === sum(Credits)`).
- **Action Bar**: Contextual action buttons with explicit tooltips explaining why unavailable actions are disabled.

### 3.3 Confirmation Hierarchy
- **Standard Action**: `ConfirmDialog` stating entity affected, requiring $\ge 10$ character reason.
- **Money / Critical Action**: High-contrast dialog displaying amount in integer paise via `<MoneyText />`, target booking code, and requiring typing the booking code (e.g. `#TH-827163`) to unlock the confirm button.

---

## 4. Screen Wireframes

### 4.1 Tenant Review Screen (`/admin/tenants/[id]`)
```
+----------------------------------------------------------------------------------------------------+
|  < Back to Tenants  |  Tenant: Royal Arena Sports LLP  [STATUS: PENDING REVIEW]  [KYC: SUBMITTED]   |
+---------------------------------------------------+------------------------------------------------+
|  KYC DOCUMENT VIEWER (Sandboxed Preview)          |  VERIFICATION CHECKLIST & ACTIONS              |
|                                                   |                                                |
|  +---------------------------------------------+  |  [v] PAN Card: ABCDE****F (Match: 100%)       |
|  |                                             |  |      [Reveal PAN]                              |
|  |  [Certificate of Incorporation (PDF)]       |  |  [v] Business Registration: LLP-982183        |
|  |                                             |  |  [v] Bank Account: •••• •••• 4589              |
|  |  Viewing monitored & audit-logged           |  |  [v] Platform Agreement: v2.1 (Signed Nov 24)  |
|  |  5-minute ephemeral presigned URL           |  |  [ ] Razorpay Route Linkage: Linked (acc_123)  |
|  |                                             |  |                                                |
|  +---------------------------------------------+  |  COMMISSION & SETTLEMENT SETTINGS              |
|  Doc Selector: [Certificate] [PAN] [Passbook]     |  Platform Fee: 2.50% (250 bps)                 |
|                                                   |  Settlement Mode: T+1 Razorpay Route           |
|                                                   |                                                |
|                                                   |  ACTIONS:                                      |
|                                                   |  [ Reject with Reason ]   [ APPROVE TENANT ]   |
+---------------------------------------------------+------------------------------------------------+
```

### 4.2 Booking Case File Screen (`/admin/bookings/[id]`)
```
+----------------------------------------------------------------------------------------------------+
|  Booking #TH-492018  [STATUS: CONFIRMED]  [FLAG: PAYMENT_MISMATCH (Resolved)]                      |
+---------------------------------------+------------------------------------------------------------+
|  CUSTOMER & PITCH SUMMARY             |  BALANCED DOUBLE-ENTRY LEDGER TABLE                        |
|  Customer: Rahul Sharma               |  +-------------------------------------------------------+ |
|  Phone: +91 98*** **321 [Reveal]      |  | Account                | Direction | Amount (INR)     | |
|  Email: r***@gmail.com   [Reveal]     |  +------------------------+-----------+------------------+ |
|  Venue: HSR Turf Park (Pitch 1)       |  | PLAYER_RECEIVABLE      | DEBIT     | ₹2,000.00        | |
|  Slot: 24 Nov 2026, 19:00 - 20:00     |  | ESCROW_HOLD            | CREDIT    | ₹2,000.00        | |
|  Total Paid: ₹2,000.00                |  | ESCROW_HOLD            | DEBIT     | ₹2,000.00        | |
|                                       |  | PLATFORM_REVENUE       | CREDIT    |   ₹50.00         | |
|  PAYMENT & TRANSFER SUMMARY           |  | OWNER_PAYABLE          | CREDIT    | ₹1,950.00        | |
|  Payment: pay_89123891 (Captured)     |  +------------------------+-----------+------------------+ |
|  Transfer: trf_912831 (On Hold, T+1)  |  Status: BALANCED (Total Debits: ₹4,000 = Credits: ₹4,000) |
|                                       |                                                            |
|  EVENT TIMELINE (Trace)               |  AVAILABLE ACTIONS:                                        |
|  19:02 - Payment Captured via Webhook |  [ Force Refund (Maker-Checker) ]   [ Early Release ]      |
|  19:02 - Booking Confirmed            |  * Requires typing #TH-492018 to confirm refund            |
+---------------------------------------+------------------------------------------------------------+
```

### 4.3 Finance & Reconciliation Dashboard (`/admin/finance`)
```
+----------------------------------------------------------------------------------------------------+
|  FINANCE & RECONCILIATION CONSOLE                                 Period: [Last 30 Days v] [Export] |
+----------------------------------------------------------------------------------------------------+
|  Gross Booking Volume | Platform Fee Revenue | Gateway Fees Paid | Net Platform Revenue | Discrepancies |
|  ₹48,50,000.00        | ₹1,21,250.00         | ₹97,000.00        | ₹24,250.00           | 1 (Action Req)|
+----------------------------------------------------------------------------------------------------+
|  RECONCILIATION AUDIT RUNS                                                                          |
|  Run ID        | Occurred At    | Local Records | Gateway Records | Status     | Discrepancy Action |
|  #REC-20261124 | 04:00 AM (IST) | 1,420         | 1,421           | RESOLVED   | Webhook Recovered  |
|  #REC-20261123 | 04:00 AM (IST) | 1,380         | 1,380           | MATCHED    | None               |
|                                                                                [ Run Recon Now ]   |
+----------------------------------------------------------------------------------------------------+
|  PER-TENANT SETTLEMENT LEDGER                                                                       |
|  Tenant Business Name      | Gross GMV     | Platform Fee (2.5%) | Settled Net    | On Hold        |
|  Royal Arena Sports LLP    | ₹12,40,000.00 | ₹31,000.00          | ₹12,09,000.00  | ₹0.00          |
|  HSR Turf Park Private Ltd |  ₹9,80,000.00 | ₹24,500.00          |  ₹9,55,500.00  | ₹45,000.00     |
+----------------------------------------------------------------------------------------------------+
```
