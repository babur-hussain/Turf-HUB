# TurfHub Scoring REST & Realtime SSE API (`docs/SCORING_API.md`)

Base prefix: `/v1` (direct paths shown below relative to API root).

---

## 1. Metadata Endpoint (Public)

### `GET /meta/sports`

Returns the extended sport catalogue built via `buildSportCatalogue` across `SportType` and shipped custom presets:
`{ key, name, scorable, enabled, sportId, packId, defaultVariant, packVersion, family, category, iconKey, defaultTeamSize, allowedTeamSizes, typicalDurationMinutes, variants, supportedDepths, defaultDepth, labels: { en, hi }, labelKey, statDefinitions, configSchema, defaultConfig, warning? }`.

---

## 2. Owner & Staff Endpoints (`/owner/matches`)

Requires `Authorization: Bearer <token>`, tenant membership (`OWNER`, `MANAGER`, or `STAFF`), active `tenant.features.scoring`, and global `SCORING_ENABLED=true`. Venue-scoped `STAFF` members may only access matches at their assigned `venueIds`.

| Method & Path                                                     | Permission Required                 | Purpose                                                                                                                                                                        |
| :---------------------------------------------------------------- | :---------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `POST /owner/matches`                                             | `match:create`                      | Create match (supports `variant`, `depth` [`QUICK`/`STANDARD`/`DETAILED`], `configOverrides`, optional `bookingId`; returns `{ match, shareToken, scoreboard, projections }`). |
| `GET /owner/matches`                                              | `match:view`                        | Cursor-paginated tenant match list filtered by `venueId`, `groundId`, `sport`, `status`, `bookingId`, `from`, `to`.                                                            |
| `GET /owner/matches/suggestions`                                  | `match:view`                        | Zero-PII smart defaults from `?groundId=&bookingId=` (`suggestedPack`, `recommendedDepth`, `suggestedTeams`, optional host `displayName`).                                     |
| `POST /owner/matches/:id/depth`                                   | `match:score`                       | Appends `DEPTH_CHANGED` event (`{ depth, reason? }`); rejects unsafe upgrades (`422 CANNOT_UPGRADE_DEPTH`).                                                                    |
| `GET /owner/matches/:id`                                          | `match:view`                        | Full owner match detail + live computed projections.                                                                                                                           |
| `PATCH /owner/matches/:id`                                        | `match:create`                      | Update `title`, `scheduledAt`, `visibility`; `teams` & `participants` locked once `LIVE`.                                                                                      |
| `POST /owner/matches/:id/events`                                  | `match:score`                       | Append single idempotent event (`eventId`, optional `expectedSeq`, `type`, `payload`). Requires active scorer lease.                                                           |
| `POST /owner/matches/:id/events/batch`                            | `match:score`                       | Atomically append 1–20 events in one MongoDB transaction (all-or-nothing).                                                                                                     |
| `POST /owner/matches/:id/undo`                                    | `match:score`                       | Append `UNDO` compensating event targeting `targetSeq` or last `count` (1–5) events.                                                                                           |
| `POST /owner/matches/:id/corrections`                             | `match:correct` (`OWNER`/`MANAGER`) | Atomic void + optional replacements (`reason` required, respects `SCORING_CORRECTION_WINDOW_DAYS`).                                                                            |
| `POST /owner/matches/:id/start`                                   | `match:score`                       | Transition `SCHEDULED -> LIVE`.                                                                                                                                                |
| `POST /owner/matches/:id/pause`                                   | `match:score`                       | Transition `LIVE -> PAUSED`.                                                                                                                                                   |
| `POST /owner/matches/:id/resume`                                  | `match:score`                       | Transition `PAUSED -> LIVE`.                                                                                                                                                   |
| `POST /owner/matches/:id/end`                                     | `match:score`                       | Transition to `COMPLETED` & compute official `result`.                                                                                                                         |
| `POST /owner/matches/:id/abandon`                                 | `match:score`                       | Abandon match with mandatory `reason`.                                                                                                                                         |
| `POST /owner/matches/:id/cancel`                                  | `match:delete` (`OWNER`/`MANAGER`)  | Cancel pre-start match.                                                                                                                                                        |
| `POST /owner/matches/:id/scorer/claim`                            | `match:score`                       | Claim or renew exclusive `SCORER_LEASE_SECONDS` lease (`409` if held by another active scorer).                                                                                |
| `POST /owner/matches/:id/scorer/release`                          | `match:score`                       | Voluntarily release active scorer lease.                                                                                                                                       |
| `POST /owner/matches/:id/scorer/takeover`                         | `match:correct` (`OWNER`/`MANAGER`) | Force-claim scorer lease with audit reason & SSE `lease_takeover` push.                                                                                                        |
| `POST /owner/matches/:id/participants`                            | `match:score`                       | Add guest participant (`displayName`, `teamId`; zero phone numbers).                                                                                                           |
| `DELETE /owner/matches/:id/participants/:participantId`           | `match:score`                       | Remove participant via `PARTICIPANT_REMOVED` event.                                                                                                                            |
| `POST /owner/matches/:id/participants/:participantId/claim-codes` | `match:score`                       | Mint single-use 8-char alphanumeric claim code + QR payload (`sha256` hashed at rest; plaintext returned once).                                                                |
| `POST /owner/matches/:id/share/rotate`                            | `match:score`                       | Rotate unguessable share token (invalidating previous links; audit-logged).                                                                                                    |

### Optimistic Concurrency (`409 STALE_SEQ`)

When `expectedSeq !== currentSeq`, `POST /events` / `/batch` returns HTTP `409`:

```json
{
  "code": "STALE_SEQ",
  "messageKey": "scoring.errors.staleSeq",
  "expectedSeq": 14,
  "currentSeq": 16,
  "missedEvents": [
    { "seq": 15, "eventId": "...", "type": "POINT", "payload": {...}, "recordedAt": "..." },
    { "seq": 16, "eventId": "...", "type": "POINT", "payload": {...}, "recordedAt": "..." }
  ]
}
```

---

## 3. Public, Spectator & Player Endpoints

| Method & Path                             | Auth            | Notes                                                                                                                                                                                       |
| :---------------------------------------- | :-------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `GET /live`                               | Public          | 5s Redis-cached live & paused `PUBLIC` matches (`?city=&sport=&limit=`). Excludes minor & hidden matches.                                                                                   |
| `GET /venues/:venueId/matches`            | Public          | Public match list for a venue. Excludes minor & hidden matches.                                                                                                                             |
| `GET /matches/:idOrShareToken`            | Optional Bearer | Enforces 4-tier visibility matrix (`404` on access denied). Strips all PII & internal IDs.                                                                                                  |
| `GET /matches/:idOrShareToken/scoreboard` | Optional Bearer | Compact scoreboard with `ETag: "<seq>"`. Supports `If-None-Match` -> `304 Not Modified`.                                                                                                    |
| `GET /matches/:idOrShareToken/stream`     | Optional Bearer | Server-Sent Events (`text/event-stream`): sends `scoreboard` snapshot, replays `missedEvents` > `Last-Event-ID`, streams `match_event` & `lease_takeover`, 25s heartbeat, 30m idle timeout. |
| `POST /matches/:id/claim`                 | Player Bearer   | Claims participant slot with `{ code, isMinor? }`. Locks out for 15m after 5 wrong attempts (`429 CLAIM_RATE_LIMITED`).                                                                     |
| `POST /matches/:id/decline`               | Player Bearer   | Unlinks user claim status as `DECLINED`.                                                                                                                                                    |
| `POST /matches/:id/remove-me`             | Player Bearer   | Irreversibly anonymises caller's `displayName` to `Player-XXXX` across event projections.                                                                                                   |

---

## 4. Admin Moderation & Governance Endpoints (`/admin/matches`, `/admin/settings`, `/admin/tenants`)

| Method & Path                       | Role    | Notes                                                                                                                                                                                                                                                                                          |
| :---------------------------------- | :------ | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /admin/matches`                | `ADMIN` | Cross-tenant paginated match search (`tenantId`, `venueId`, `sport`, `status`, `flaggedNames`, `isHidden`).                                                                                                                                                                                    |
| `POST /admin/matches/:id/hide`      | `ADMIN` | Hides offensive match from public/spectator views with audit log.                                                                                                                                                                                                                              |
| `POST /admin/matches/:id/unhide`    | `ADMIN` | Restores visibility.                                                                                                                                                                                                                                                                           |
| `POST /admin/matches/:id/correct`   | `ADMIN` | Corrects match beyond owner window (`ADMIN_MAKER_CHECKER=true` queues dual-custody `ApprovalRequest`).                                                                                                                                                                                         |
| `GET /admin/settings`               | `ADMIN` | Reads unified platform configuration (`defaultCommissionBps`, `refundThresholdPaise`, `transferHoldHours`, `maintenanceMode`, and typed `scoring.enabledPacks`) + `registeredPacks`.                                                                                                           |
| `PATCH /admin/settings`             | `ADMIN` | Updates platform settings (`scoring.enabledPacks`, commission, thresholds, maintenance mode) with mandatory `reason`, Redis/memory cache invalidation, and `AuditLog` diff entry. Disabled packs report `enabled: false` on `/meta/sports` and block new match creation (`403 PACK_DISABLED`). |
| `PATCH /admin/tenants/:id/features` | `ADMIN` | Enables/disables `features.scoring` per tenant.                                                                                                                                                                                                                                                |

---

## 5. Realistic Curl Walkthroughs

### 5.1 Pro Kabaddi (`sport: "KABADDI"`, `variant: "pro"`, 7 players per side)

```bash
# 1. Create a 7v7 Pro Kabaddi match at STANDARD depth
curl -X POST http://localhost:4000/v1/owner/matches \
  -H "Authorization: Bearer $OWNER_TOKEN" \
  -H "X-Tenant-Id: $TENANT_ID" \
  -H "Content-Type: application/json" \
  -d '{
    "venueId": "<VENUE_ID>",
    "groundId": "<GROUND_ID>",
    "sport": "KABADDI",
    "variant": "pro",
    "depth": "STANDARD",
    "scheduledAt": "2026-12-10T18:00:00.000Z",
    "visibility": "PUBLIC",
    "teams": [
      { "teamId": "A", "name": "Puneri Paltan", "shortName": "PUN" },
      { "teamId": "B", "name": "U Mumba", "shortName": "MUM" }
    ],
    "participants": [
      { "participantId": "a1", "displayName": "Aslam Inamdar", "teamId": "A" },
      { "participantId": "a2", "displayName": "Mohit Goyat", "teamId": "A" },
      { "participantId": "a3", "displayName": "Akash Shinde", "teamId": "A" },
      { "participantId": "a4", "displayName": "Sanket Sawant", "teamId": "A" },
      { "participantId": "a5", "displayName": "Abinesh Nadarajan", "teamId": "A" },
      { "participantId": "a6", "displayName": "Gaurav Khatri", "teamId": "A" },
      { "participantId": "a7", "displayName": "Aman Antil", "teamId": "A" },
      { "participantId": "b1", "displayName": "Guman Singh", "teamId": "B" },
      { "participantId": "b2", "displayName": "Amirmohammad Zafardanesh", "teamId": "B" },
      { "participantId": "b3", "displayName": "Surinder Singh", "teamId": "B" },
      { "participantId": "b4", "displayName": "Rinku Sharma", "teamId": "B" },
      { "participantId": "b5", "displayName": "Mahender Singh", "teamId": "B" },
      { "participantId": "b6", "displayName": "Sombir Goswami", "teamId": "B" },
      { "participantId": "b7", "displayName": "Bittu Banwala", "teamId": "B" }
    ]
  }'

# 2. Claim scorer lease, start match, start Half 1, and record a Super Raid (3 touch+bonus pts)
curl -X POST http://localhost:4000/v1/owner/matches/$MATCH_ID/scorer/claim \
  -H "Authorization: Bearer $OWNER_TOKEN" -H "X-Tenant-Id: $TENANT_ID" -d '{}'

curl -X POST http://localhost:4000/v1/owner/matches/$MATCH_ID/start \
  -H "Authorization: Bearer $OWNER_TOKEN" -H "X-Tenant-Id: $TENANT_ID" -d '{}'

curl -X POST http://localhost:4000/v1/owner/matches/$MATCH_ID/events \
  -H "Authorization: Bearer $OWNER_TOKEN" -H "X-Tenant-Id: $TENANT_ID" \
  -H "Content-Type: application/json" \
  -d '{ "eventId": "ev-half-1", "expectedSeq": 1, "type": "HALF_STARTED", "payload": { "halfNumber": 1 } }'

curl -X POST http://localhost:4000/v1/owner/matches/$MATCH_ID/events \
  -H "Authorization: Bearer $OWNER_TOKEN" -H "X-Tenant-Id: $TENANT_ID" \
  -H "Content-Type: application/json" \
  -d '{
    "eventId": "ev-raid-1",
    "expectedSeq": 2,
    "type": "RAID",
    "payload": {
      "raidingTeamId": "A",
      "raiderId": "a1",
      "outcome": "SUCCESSFUL",
      "defendersOutIds": ["b3", "b4"],
      "bonus": true
    }
  }'
```

### 5.2 Football 5-a-Side (`sport: "FOOTBALL"`, `variant: "5-a-side"`, 5 starters per side)

```bash
curl -X POST http://localhost:4000/v1/owner/matches \
  -H "Authorization: Bearer $OWNER_TOKEN" \
  -H "X-Tenant-Id: $TENANT_ID" \
  -H "Content-Type: application/json" \
  -d '{
    "venueId": "<VENUE_ID>",
    "groundId": "<GROUND_ID>",
    "sport": "FOOTBALL",
    "variant": "5-a-side",
    "depth": "DETAILED",
    "scheduledAt": "2026-12-10T20:00:00.000Z",
    "visibility": "PUBLIC",
    "teams": [
      { "teamId": "HOME", "name": "Koramangala Strikers", "shortName": "KRM" },
      { "teamId": "AWAY", "name": "Indiranagar FC", "shortName": "IND" }
    ],
    "participants": [
      { "participantId": "h1", "displayName": "Aarav Menon", "teamId": "HOME", "role": "GK" },
      { "participantId": "h2", "displayName": "Vikram Nair", "teamId": "HOME" },
      { "participantId": "h3", "displayName": "Kabir Verma", "teamId": "HOME" },
      { "participantId": "h4", "displayName": "Rohan Das", "teamId": "HOME" },
      { "participantId": "h5", "displayName": "Siddharth Rao", "teamId": "HOME" },
      { "participantId": "a1", "displayName": "Nikhil Joshi", "teamId": "AWAY", "role": "GK" },
      { "participantId": "a2", "displayName": "Pranav Kulkarni", "teamId": "AWAY" },
      { "participantId": "a3", "displayName": "Devansh Sethi", "teamId": "AWAY" },
      { "participantId": "a4", "displayName": "Karan Gill", "teamId": "AWAY" },
      { "participantId": "a5", "displayName": "Ishan Kapoor", "teamId": "AWAY" }
    ]
  }'
```

### 5.3 Basketball 3x3 & Kho-Kho Custom Preset (Canonical Pack + Variant)

```bash
# FIBA 3x3 uses sport: "BASKETBALL" with variant: "fiba_3x3" (3 players + 1 sub per side)
curl -X POST http://localhost:4000/v1/owner/matches \
  -H "Authorization: Bearer $OWNER_TOKEN" -H "X-Tenant-Id: $TENANT_ID" \
  -H "Content-Type: application/json" \
  -d '{
    "venueId": "<VENUE_ID>",
    "groundId": "<GROUND_ID>",
    "sport": "BASKETBALL",
    "variant": "fiba_3x3",
    "depth": "STANDARD",
    "scheduledAt": "2026-12-10T19:00:00.000Z",
    "teams": [
      { "teamId": "A", "name": "Bandra Ballers", "shortName": "BAN" },
      { "teamId": "B", "name": "Dadar Dunkers", "shortName": "DAD" }
    ],
    "participants": [
      { "participantId": "a1", "displayName": "P1", "teamId": "A" },
      { "participantId": "a2", "displayName": "P2", "teamId": "A" },
      { "participantId": "a3", "displayName": "P3", "teamId": "A" },
      { "participantId": "b1", "displayName": "Q1", "teamId": "B" },
      { "participantId": "b2", "displayName": "Q2", "teamId": "B" },
      { "participantId": "b3", "displayName": "Q3", "teamId": "B" }
    ]
  }'

# Kho-Kho uses packId/sport: "CUSTOM_POINTS" with variant: "kho_kho" (9 active chasers/runners per side)
curl -X POST http://localhost:4000/v1/owner/matches \
  -H "Authorization: Bearer $OWNER_TOKEN" -H "X-Tenant-Id: $TENANT_ID" \
  -H "Content-Type: application/json" \
  -d '{
    "venueId": "<VENUE_ID>",
    "groundId": "<GROUND_ID>",
    "sport": "CUSTOM_POINTS",
    "variant": "kho_kho",
    "depth": "QUICK",
    "scheduledAt": "2026-12-10T17:00:00.000Z",
    "teams": [
      { "teamId": "T1", "name": "Maharashtra Chasers", "shortName": "MAH" },
      { "teamId": "T2", "name": "Odisha Runners", "shortName": "ODI" }
    ],
    "participants": [
      { "participantId": "m1", "displayName": "Chaser 1", "teamId": "T1" },
      { "participantId": "m2", "displayName": "Chaser 2", "teamId": "T1" },
      { "participantId": "m3", "displayName": "Chaser 3", "teamId": "T1" },
      { "participantId": "m4", "displayName": "Chaser 4", "teamId": "T1" },
      { "participantId": "m5", "displayName": "Chaser 5", "teamId": "T1" },
      { "participantId": "m6", "displayName": "Chaser 6", "teamId": "T1" },
      { "participantId": "m7", "displayName": "Chaser 7", "teamId": "T1" },
      { "participantId": "m8", "displayName": "Chaser 8", "teamId": "T1" },
      { "participantId": "m9", "displayName": "Wazir 9", "teamId": "T1" },
      { "participantId": "o1", "displayName": "Runner 1", "teamId": "T2" },
      { "participantId": "o2", "displayName": "Runner 2", "teamId": "T2" },
      { "participantId": "o3", "displayName": "Runner 3", "teamId": "T2" },
      { "participantId": "o4", "displayName": "Runner 4", "teamId": "T2" },
      { "participantId": "o5", "displayName": "Runner 5", "teamId": "T2" },
      { "participantId": "o6", "displayName": "Runner 6", "teamId": "T2" },
      { "participantId": "o7", "displayName": "Runner 7", "teamId": "T2" },
      { "participantId": "o8", "displayName": "Runner 8", "teamId": "T2" },
      { "participantId": "o9", "displayName": "Runner 9", "teamId": "T2" }
    ]
  }'
```

---

## S4 Live Display, Replay, Clubhouse TV & Follow Endpoints

- **Historical Replay Snapshot (`?atSeq=N`)**:
  - `GET /v1/matches/:idOrShareToken/state?atSeq=N`
  - Returns the projected state and scoreboard at integer sequence `N` (`EventStoreService.loadStateAtSeq`), `Referrer-Policy: no-referrer`, `ETag: "<lastSeq>-v<stateVersion>"`, and historical CDN caching (`public, max-age=300, s-maxage=300, stale-while-revalidate=600`) for `PUBLIC` matches vs `private, no-store` for `LINK`/`PARTICIPANTS`/`PRIVATE`.
- **Match Follow & Player Notifications**:
  - `GET /v1/me/following/matches` — List followed matches for current authenticated player.
  - `GET /v1/me/matches/:idOrShareToken/follow` — Check follow state and granularity (`ALL_EVENTS` / `MILESTONES`).
  - `POST /v1/me/matches/:idOrShareToken/follow` — Follow a match for push-only milestone/result alerts.
  - `DELETE /v1/me/matches/:idOrShareToken/follow` — Unfollow a match.
- **Clubhouse TV Pairing & Display Controls**:
  - `POST /v1/tv/pair/start` (Public, throttled) — Generate 10-minute 6-char pairing code & secret.
  - `GET /v1/tv/pair/status?code=...&secret=...` (Public) — Poll pairing status; returns one-time `deviceToken` upon claim.
  - `GET /v1/tv/display/bootstrap` (`DeviceAuthGuard`) — Sanitized display config, active match projection, and zero-PII idle board.
  - `SSE /v1/tv/display/stream` (`DeviceAuthGuard`) — Live match updates, config changes, and remote revoke events.
  - `POST /v1/owner/tv/pair`, `GET /v1/owner/tv/displays`, `PATCH /v1/owner/tv/displays/:id`, `DELETE /v1/owner/tv/displays/:id` (`TenantPermission.DISPLAY_MANAGE`).
