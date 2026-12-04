# TurfHub Score Manager Privacy & Retention (`docs/SCORING_PRIVACY.md`)

## 1. Zero-PII Public / Shared Projection Guarantee

`toPublicMatchDto` and `toPublicLiveSummaryDto` (`apps/api/src/modules/scoring/utils/public-match.serializer.ts`) strip **all** personal and internal identifiers from spectator/shared responses (`/matches/:idOrShareToken`, `/scoreboard`, `/stream`, `/live`, `/venues/:venueId/matches`):

- **Never exposed**: `phone`, `customerPhone`, `email`, `customerEmail`, `userId`, `actorUserId`, `bookingId`, `bookingCode`, `tenantId`, `claimCodeHash`, `shareTokenHash`, `scorerLease`, `scorers`, `createdBy`.
- Booking linkage (`bookingId`) only validates that the referenced booking is `CONFIRMED` on the same ground within `±SCORING_BOOKING_BUFFER_MINUTES` (default `60`), and may suggest only `booking.customer.name` as a captain display label.

---

## 2. Four-Tier Visibility Matrix

Default visibility at match creation is `LINK`. Whenever access is denied, endpoints return **HTTP `404 Not Found`** (never `403`) so attackers cannot probe private match existence:

| Visibility     |        Anonymous / Internet        | Unlinked Logged-In Player | Claimed Participant | Owning Tenant Member / Admin |
| :------------- | :--------------------------------: | :-----------------------: | :-----------------: | :--------------------------: |
| `PRIVATE`      |                404                 |            404            |         404         |             200              |
| `PARTICIPANTS` |                404                 |            404            |         200         |             200              |
| `LINK`         | 200 (with valid `shareToken` only) |  200 (with `shareToken`)  |         200         |             200              |
| `PUBLIC`       |                200                 |            200            |         200         |             200              |

- Share tokens are cryptographically random (24 bytes), stored hashed (`sha256`) in `matches.shareTokenHash`, and rotatable at any time via `POST /owner/matches/:id/share/rotate`.

---

## 3. Protection of Minors (`isMinor: true`)

- Any participant flagged `isMinor: true`:
  1. Is masked to first name + surname initial (`"Arjun Kulkarni"` -> `"Arjun K."`) in public/shared projections and participant stats.
  2. Causes the match to be **automatically excluded** from `GET /live` and `GET /venues/:venueId/matches` discovery queries (`'participants.isMinor': { $ne: true }`).

---

## 4. Guest Privacy, Claim Codes & Profanity Filtering

- **Guests without Phone Numbers**: Scorers add teammates using `displayName` only (`phone` is rejected by validation DTOs).
- **Single-Use Claim Codes**: `POST /owner/matches/:id/participants/:participantId/claim-codes` mints an 8-char alphanumeric code (`sha256` hashed with 72h expiry).
- **Brute-Force Lockout**: 5 failed `POST /matches/:id/claim` attempts lock `(matchId, userId)` for 15 minutes (`429 CLAIM_RATE_LIMITED`).
- **Profanity Auto-Flagging**: `scanMatchNamesForProfanity` (`apps/api/src/modules/scoring/utils/profanity-filter.ts`) screens team/title/participant names against English & Hindi slurs/profanity and sets `flaggedNames: true` + `flagReasons` on `Match` for admin moderation without breaking guest creation.

---

## 5. Self-Service Anonymisation, DPDP Deletion & Cold Archival

- **`POST /matches/:id/remove-me`**: Computes deterministic `Player-XXXX` (`sha256(matchId:userId)` prefix), appends an immutable `PARTICIPANT_ANONYMISED` event, unlinks `userId`, and scrubs display name across all projections.
- **DPDP Account Deletion (`UserAnonymizationService.anonymizeUserAcrossPlatform`)**: Scrubs user profile PII (`Deleted User`, removes phone/email/tokens) and anonymises all participated matches into `Player-XXXX` without corrupting scorecards, timelines, or opponents' records.
- **DPDP Export (`UsersService.exportData`)**: Exports participated matches, roles, `participantStats`, and results alongside user profile and bookings.
- **Cold Archival (`ScoringArchiveService`)**: When `SCORING_ARCHIVE_ENABLED=true`, completed/abandoned/cancelled matches older than `SCORING_ARCHIVE_AFTER_MONTHS` (default `12`) are gzipped to JSONL at `scoring-archive/<tenantId>/<matchId>/events.jsonl.gz` in private S3 storage while keeping match metadata/scoreboard/stats hot. `EventStoreService.loadCurrentState` transparently rehydrates events from S3 if queried or corrected later.

---

## 6. S4 Live Delivery, Booking-Holder & Device Privacy Hardening

- **Booking Holder Access Rule**: An authenticated player who holds the linked booking (`bookingId`) is permitted to view `PARTICIPANTS` and `LINK` matches (`200`), while **`PRIVATE` matches strictly remain `404` for everyone outside the owning tenant** (including unlinked users, participants, and booking holders).
- **Zero CDN Leakage for Secret Links**: `/matches/:idOrShareToken`, `/scoreboard`, and `/state` always send `Referrer-Policy: no-referrer` and enforce `Cache-Control: private, no-store` on `LINK`, `PARTICIPANTS`, and `PRIVATE` matches; `X-Robots-Tag: noindex, nofollow` is applied on `/m/`, `/tv`, and `/overlay/` routes.
- **Unattended TV Bootstrap Hardening**: `GET /v1/tv/display/bootstrap` strips internal `tenantId` fields and excludes minor-flagged matches from Idle schedule and broadcast feeds.
- **Log Redaction**: `AllExceptionsFilter` (`apps/api/src/common/filters/http-exception.filter.ts`) redacts share tokens (`> 20` non-ObjectId chars) and sensitive query params (`deviceToken`, `secret`, `token`, `code`, `claimCode`) before logging HTTP errors.
