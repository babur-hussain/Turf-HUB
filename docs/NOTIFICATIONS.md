# TurfHub Enterprise Notification Engine (`docs/NOTIFICATIONS.md`)

This document details the architecture, configuration, routing policies, Meta WhatsApp Cloud API direct integration, template catalogs, delivery tracking, and operational runbooks for the TurfHub Notification Engine.

---

## 1. Architectural Overview

```
                      +---------------------------------------+
                      |             Domain Events             |
                      | (booking.*, tenant.*, venue.*, etc.)  |
                      +-------------------+-------------------+
                                          |
                                          v
                              +-----------------------+
                              |    Domain Listeners   |
                              +-----------+-----------+
                                          | NotificationIntent
                                          v
                              +-----------------------+
                              |  NotificationService  | <---+ AlertService (Admin dedupe)
                              +-----------+-----------+
                                          |
                      +-------------------+-------------------+
                      |                                       |
                      v                                       v
         +-------------------------+             +-------------------------+
         | NotificationRouting     |             | Delivery Collection     |
         | - Default Channel Matrix|             | - Compound Unique Index |
         | - User Preferences      |             |   {dedupeKey, channel,  |
         | - Quiet Hours Guard     |             |    recipient}           |
         | - WhatsApp Consent Guard|             +------------+------------+
         +------------+------------+                          |
                      |                                       |
                      +-------------------+-------------------+
                                          |
                                          v
                              +-----------------------+
                              | NotificationQueue     |
                              | (BullMQ Redis Queues) |
                              +-----------+-----------+
                                          |
                                          v
                              +-----------------------+
                              | NotificationConsumer  |
                              +-----------+-----------+
                                          |
        +---------------+-----------------+---------------+---------------+
        |               |                 |               |               |
        v               v                 v               v               v
    +-------+     +------------+      +-------+       +-------+       +-------+
    | INBOX |     |  FCM PUSH  |      |  SES  |       |  SMS  |       | META  |
    | (SSE) |     | (Multicast)|      | EMAIL |       | (DLT) |       |  WA   |
    +-------+     +------------+      +-------+       +-------+       +---+---+
                                                                          |
                                                        Permanent Failure | (code 131026)
                                                        or 10m Timeout    v
                                                                      +-------+
                                                                      |  SMS  |
                                                                      | Ladder|
                                                                      +-------+
```

### Core Invariants & Privacy Rules

1. **Financial Privacy Guard**: Player-facing templates and rendered notifications must **NEVER** expose platform fee, gateway fee, owner amount, or commission basis points. The player only ever sees the booking total amount.
2. **Customer Contact Masking**: Owner-facing notifications mask player phone numbers (`+91 98765 ****1`) to prevent external tenant poaching and comply with data privacy policies.
3. **Integer Paise**: All money amounts throughout data structures and schemas are integer paise. Display amounts are formatted in INR Rupees (`₹`).
4. **Direct Meta Graph API Integration**: Strictly direct integration with Meta WhatsApp Cloud API via `graph.facebook.com`. No third-party WhatsApp BSPs (Twilio, Gupshup, etc.) are used.
5. **Strict Webhook Security**:
   - Meta WhatsApp webhook: Validates `GET` verification challenge (`hub.challenge`) and verifies `POST` payload using HMAC SHA-256 (`X-Hub-Signature-256`) against raw unparsed request body.
   - Amazon SES webhook: Validates SNS subscription confirmations and processes bounce/complaint envelopes.

---

## 2. Default Channel Matrix

| Event Key                            | Priority | Default Channels             | WhatsApp Template                      | Meta Category | Fallback Allowed |
| :----------------------------------- | :------- | :--------------------------- | :------------------------------------- | :------------ | :--------------- |
| `booking.confirmed.player`           | CRITICAL | INBOX, PUSH, WHATSAPP, EMAIL | `th_booking_confirmed_player_v1`       | UTILITY       | Yes (SMS)        |
| `booking.confirmed.owner`            | CRITICAL | INBOX, PUSH, WHATSAPP, EMAIL | `th_booking_confirmed_owner_v1`        | UTILITY       | Yes (SMS)        |
| `booking.reminder.120`               | NORMAL   | INBOX, PUSH                  | `th_booking_reminder_120_v1`           | UTILITY       | No               |
| `booking.reminder.30`                | NORMAL   | INBOX, PUSH                  | `th_booking_reminder_30_v1`            | UTILITY       | No               |
| `booking.cancelled.by_owner.player`  | CRITICAL | INBOX, PUSH, WHATSAPP, SMS   | `th_booking_cancelled_owner_v1`        | UTILITY       | Yes (SMS)        |
| `booking.cancelled.by_player.player` | NORMAL   | INBOX, PUSH                  | `th_booking_cancelled_player_v1`       | UTILITY       | No               |
| `booking.cancelled.by_player.owner`  | NORMAL   | INBOX, PUSH, WHATSAPP        | `th_booking_cancelled_owner_notify_v1` | UTILITY       | No               |
| `booking.refund_processed`           | NORMAL   | INBOX, PUSH, WHATSAPP        | `th_refund_processed_v1`               | UTILITY       | No               |
| `booking.expired`                    | LOW      | INBOX, PUSH                  | `th_booking_expired_v1`                | UTILITY       | No               |
| `booking.late_payment_refunded`      | NORMAL   | INBOX, PUSH, WHATSAPP, EMAIL | `th_late_payment_refund_v1`            | UTILITY       | No               |
| `booking.completed.review`           | LOW      | INBOX, PUSH                  | `th_review_request_v1`                 | MARKETING     | No               |
| `tenant.approved`                    | NORMAL   | INBOX, PUSH, WHATSAPP, EMAIL | `th_tenant_approved_v1`                | UTILITY       | No               |
| `tenant.rejected`                    | NORMAL   | INBOX, PUSH, WHATSAPP, EMAIL | `th_tenant_rejected_v1`                | UTILITY       | No               |
| `tenant.suspended`                   | NORMAL   | INBOX, PUSH, WHATSAPP, EMAIL | `th_tenant_suspended_v1`               | UTILITY       | No               |
| `venue.approved`                     | NORMAL   | INBOX, PUSH, WHATSAPP, EMAIL | `th_venue_approved_v1`                 | UTILITY       | No               |
| `venue.rejected`                     | NORMAL   | INBOX, PUSH, EMAIL           | `th_venue_rejected_v1`                 | UTILITY       | No               |
| `payout.released`                    | NORMAL   | INBOX, PUSH, EMAIL           | `th_payout_released_v1`                | UTILITY       | No               |
| `payout.failed`                      | CRITICAL | INBOX, PUSH, EMAIL           | `th_payout_failed_v1`                  | UTILITY       | No               |
| `owner.dailyDigest`                  | LOW      | INBOX, PUSH, EMAIL           | `th_owner_daily_digest_v1`             | UTILITY       | No               |
| `admin.systemAlert`                  | CRITICAL | EMAIL                        | `th_admin_alert_v1`                    | UTILITY       | No               |

---

## 3. Template Catalog & WhatsApp Specifications

All templates are registered in `apps/api/src/modules/notifications/templates/template-registry.ts`.

### 3.1 Player Templates

1. **`booking_confirmed_player`** (`th_booking_confirmed_player_v1` - UTILITY)
   - _Parameters_: `{{1}}` = Booking Code, `{{2}}` = Venue Name, `{{3}}` = Ground Name, `{{4}}` = Date, `{{5}}` = Time, `{{6}}` = Amount in ₹.
   - _Supported Languages_: `en_US`, `hi` (Devanagari).
   - _Buttons_: Quick Reply: "Directions", URL: "View Booking" (`https://turfhub.in/bookings/{{1}}`).
2. **`booking_reminder_120` & `booking_reminder_30`** (`th_booking_reminder_120_v1` & `th_booking_reminder_30_v1` - UTILITY)
   - _Parameters_: `{{1}}` = Booking Code, `{{2}}` = Venue Name, `{{3}}` = Ground Name, `{{4}}` = Match Time.
   - _Supported Languages_: `en_US`, `hi`.
3. **`booking_cancelled_by_owner_player`** (`th_booking_cancelled_owner_v1` - UTILITY)
   - _Parameters_: `{{1}}` = Booking Code, `{{2}}` = Venue Name, `{{3}}` = Refund Amount ₹, `{{4}}` = Cancellation Reason.
   - _Supported Languages_: `en_US`, `hi`.
4. **`booking_refund_processed`** (`th_refund_processed_v1` - UTILITY)
   - _Parameters_: `{{1}}` = Booking Code, `{{2}}` = Refund Amount ₹, `{{3}}` = ARN / Reference ID.
5. **`booking_completed_review`** (`th_review_request_v1` - MARKETING)
   - _Parameters_: `{{1}}` = Venue Name.
   - _Button_: Quick Reply "Rate Venue" (`turfhub://bookings/{{1}}/review`).

### 3.2 Owner Templates

1. **`booking_confirmed_owner`** (`th_booking_confirmed_owner_v1` - UTILITY)
   - _Parameters_: `{{1}}` = Booking Code, `{{2}}` = Ground Name, `{{3}}` = Date, `{{4}}` = Time, `{{5}}` = Customer Name, `{{6}}` = Masked Phone (`+91 98765 ****1`), `{{7}}` = Total ₹.
2. **`booking_cancelled_by_player_owner`** (`th_booking_cancelled_owner_notify_v1` - UTILITY)
   - _Parameters_: `{{1}}` = Booking Code, `{{2}}` = Ground Name, `{{3}}` = Date, `{{4}}` = Time, `{{5}}` = Customer Name.
3. **`owner_daily_digest`** (`th_owner_daily_digest_v1` - UTILITY)
   - _Parameters_: `{{1}}` = Date, `{{2}}` = Number of Bookings, `{{3}}` = First Match Time.

---

## 4. WhatsApp Consent & Opt-Out Policy

1. **Explicit Opt-in Rule**: WhatsApp notifications are dispatched **only** to users with `whatsappConsent.granted: true`.
2. **E.164 Normalization Standard**:
   - Database and system standard: `+919876543210`.
   - Meta Cloud API requirement: Strip `+` (`919876543210`).
3. **Automated STOP / START Inbound Keywords**:
   - The webhook processor parses incoming messages.
   - **Opt-Out Keywords**: `STOP`, `STOPP`, `ROKO`, `ROKE`, `रोकें`, `रोको`, `रूकें`, `रुको`, `बंद`, `बंद करें`, `रद्द करें`, `अनसब्सक्राइब`, `UNSUBSCRIBE`.
     - Automatically sets `whatsappConsent.granted = false` and records timestamp and reason `USER_OPT_OUT`.
   - **Opt-In Keywords**: `START`, `STARTT`, `SHURU`, `शुरू करें`, `सहमति`, `YES`, `हाँ`, `HA`.
     - Automatically sets `whatsappConsent.granted = true` and records source `INBOUND_MESSAGE`.

---

## 5. Meta WhatsApp Cloud API Setup Guide

### 5.1 Prerequisites

1. Meta Business Manager account.
2. WhatsApp Business Account (WABA) registered under the business.
3. Phone number verified with Meta (SMS/voice OTP) and associated with the WABA.
4. Permanent System User token generated with permissions:
   - `whatsapp_business_messaging`
   - `whatsapp_business_management`

### 5.2 Environment Variables

```env
WA_PHONE_NUMBER_ID=109283746501928
WA_ACCESS_TOKEN=EAAG...
WA_APP_SECRET=a8f9c0b1e2...
WA_VERIFY_TOKEN=your_secure_verify_token_here
WA_API_VERSION=v21.0
```

### 5.3 Webhook Verification & Configuration

1. In Meta App Dashboard, navigate to **WhatsApp > Configuration**.
2. Set Callback URL: `https://api.turfhub.in/v1/webhooks/whatsapp`.
3. Set Verify Token: value of `WA_VERIFY_TOKEN`.
4. Click **Verify and Save**. TurfHub's `GET /v1/webhooks/whatsapp` responds with the challenge.
5. In **Webhook fields**, subscribe to:
   - `messages` (delivers status updates and inbound customer messages)
   - `message_template_status_update` (tracks template review approvals/rejections)
   - `phone_number_quality_update` (alerts on phone number quality degradation)

### 5.4 Template Management CLI

Sync templates to Meta:

```bash
pnpm --filter api wa:templates:sync
```

Check status of submitted templates:

```bash
pnpm --filter api wa:templates:status
```

---

## 6. Email (Amazon SES) & SMS Setup

### 6.1 Amazon SES Configuration

1. Verify domain `turfhub.in` in Amazon SES console.
2. Setup DKIM, SPF, and DMARC records.
3. In SES console, create an SNS topic for `Bounce` and `Complaint` events.
4. Configure HTTPS subscription on the SNS topic pointing to:
   `https://api.turfhub.in/v1/webhooks/ses`
5. TurfHub's webhook handles `SubscriptionConfirmation` automatically.
6. When an email bounces or files a spam complaint, it is inserted into the `email_suppressions` collection. Subsequent dispatches to that email are skipped.

### 6.2 SMS (MSG91) Configuration

1. Register Entity and Headers (Sender IDs: `TRFHUB`) on DLT (TRAI).
2. Register approved DLT message templates matching the `dltTemplateId`s in `template-registry.ts`.
3. Set `SMS_ENABLED=true` and `MSG91_AUTH_KEY=...`.

---

## 7. Reliability, Fallback & Housekeeping

### 7.1 Fallback Ladder

- When `SMS_FALLBACK_ENABLED=true` and an alert has `fallbackAllowed: true`:
  1. If Meta WhatsApp returns a permanent delivery error (`131026` recipient not on WhatsApp, `131051`, `132000`, `132001`):
     - An SMS delivery is queued immediately via `triggerSmsFallback`.
  2. If a WhatsApp message remains in `SENT` or `QUEUED` without reaching `DELIVERED` after 10 minutes:
     - `handleFallbackCheck` triggers the SMS fallback ladder.

### 7.2 Scheduled Housekeeping Pipelines (`NotificationJobsService`)

1. **08:00 IST Owner Digest**:
   - Queries confirmed bookings for each tenant for the day.
   - Skips tenants with 0 bookings scheduled.
   - Dispatches `owner_daily_digest` to active turf owners.
2. **Review Request Delayed Job**:
   - Runs 60 minutes after `booking.completed`.
   - Re-checks booking status (skips if refunded, cancelled, disputed, or already reviewed).
   - Dispatches `booking_completed_review`.
3. **Housekeeping Job (Hourly)**:
   - Token Pruning: Removes FCM tokens that have been inactive (`lastUsedAt`) for >90 days.
   - Stuck Delivery Sweeper: Retries deliveries stuck in `QUEUED` or `SENDING` for >15 minutes with attempts < 3.
4. **Admin Alert Deduplication**:
   - `AlertService` deduplicates system alerts within a sliding 30-minute window per alert key.
   - Aggregates occurrences and includes the count upon subsequent dispatch.

---

## 8. Operational Runbooks

### 8.1 WhatsApp Phone Number Quality Drop (YELLOW / RED)

- **Symptoms**: `phone_number_quality_update` webhook fires with quality `YELLOW` or `RED`.
- **Root Cause**: High block/report rate by users receiving unsolicited or irrelevant messages.
- **Immediate Mitigation**:
  1. Check recent promotions or non-transactional messages.
  2. Verify that Marketing templates (`MARKETING` category) are not being sent without recent user engagement.
  3. Temporarily disable `MARKETING` messages via `UPDATE notification_preferences SET categories.PROMOTIONS.WHATSAPP = false`.
  4. Ensure opt-out instructions ("Reply STOP to unsubscribe") are prominently included in all templates.

### 8.2 Meta WhatsApp Rate Limiting (Error 130429 / 80007)

- **Symptoms**: Messages fail with error `130429` (Rate limit hit) or `80007`.
- **Mitigation**:
  1. The BullMQ queue consumer automatically catches `WhatsAppThrottledException` and applies exponential backoff with jitter.
  2. If sustained, request tier upgrade in Meta Business Manager (Tier 1: 1k users/24h -> Tier 2: 10k users/24h -> Tier 3: 100k users/24h).

### 8.3 Template Rejection by Meta Review

- **Symptoms**: Template status returns `REJECTED`.
- **Mitigation**:
  1. Run `pnpm --filter api wa:templates:status` to inspect Meta's rejection reason.
  2. Common causes: Category mismatch (marking a promotional message as `UTILITY`), variable formatting (variables cannot be alone in a sentence or contain special characters), or spelling mistakes.
  3. Fix variables in `template-registry.ts` and run `pnpm --filter api wa:templates:sync`.

### 8.4 SES Bounce Spike (>5% Complaint/Bounce Rate)

- **Symptoms**: `AlertService` triggers alert `ses_bounce_spike`.
- **Mitigation**:
  1. Review recent signups and check for spam domain registrations.
  2. Ensure `POST /v1/webhooks/ses` is actively processing and adding invalid addresses to `email_suppressions`.
  3. Validate that emails sent to suppressed addresses are blocked at provider dispatch level.

---

## 9. Score Manager Notifications (`ScoringNotificationListener`)

Score Manager events dispatch **Push + Inbox** notifications only (`S1` — no WhatsApp or SMS messages triggered automatically, and live point milestones never spam push channels):

| Event Key                     | Domain Trigger        | Template Key (`en` / `hi`) | Channels        |
| :---------------------------- | :-------------------- | :------------------------- | :-------------- |
| `scoring.participant.added`   | `participant.claimed` | `match_participant_added`  | `INBOX`, `PUSH` |
| `scoring.match.milestone`     | `match.milestone`     | `match_milestone_push`     | `PUSH` only     |
| `scoring.match.completed`     | `match.completed`     | `match_completed_result`   | `INBOX`, `PUSH` |
| `scoring.match.resultRevised` | `match.resultRevised` | `match_result_corrected`   | `INBOX`, `PUSH` |

- **Milestone Push Rate-Limiting (`S4`)**: `ScoringNotificationListener.handleMatchMilestone` delivers `PUSH`-only notifications (`live_scores_channel` on mobile) exclusively to unmuted match followers matching granularity (`MILESTONES` vs `ALL_EVENTS`), gated by a **60-second per-`(user, match)` Redis cooldown** (`notif:ms:cool:<userId>:<matchId>`) and a hard cap of **15 pushes per match per user** (`notif:ms:cnt:<userId>:<matchId>`).
