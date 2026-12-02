# TurfHub Score Manager Architecture

## 1. Design Principles

TurfHub Score Manager (`S1`) is a sport-agnostic, event-sourced scoring subsystem spanning `@turfhub/scoring-engine` (`packages/scoring-engine`) and `apps/api/src/modules/scoring`.

1. **Append-Only Event Sourcing**: `match_events` is strictly immutable. Corrections and undos append compensating `UNDO` / `CORRECTION` / `RESULT_REVISED` events alongside separate `match_event_voids` records. Current state, scoreboard, scorecard, timeline, `participantStats`, and result are pure deterministic projections computed from `state = fold(events)`.
2. **Server Authority**: Clients submit event intents with client-generated UUIDs (`eventId`) and optional `expectedSeq`. The server validates rule legality against the frozen match configuration, assigns monotonic `seq`, and returns updated projections.
3. **Optimistic Concurrency & Idempotency**:
   - Duplicate `(matchId, eventId)` returns the already-committed projection cleanly (`idempotentReplay: true`).
   - Stale `expectedSeq` fails with HTTP `409 Conflict` (`code: 'STALE_SEQ'`) carrying the missed events so clients can reconcile immediately.
4. **Determinism**: `@turfhub/scoring-engine` has zero I/O, zero `Date.now()`, and zero `Math.random()`. Clocks and timestamps derive strictly from server-stamped `recordedAt` values and explicit clock events.
5. **Versioned Frozen Rulesets & Depth**: Each `Match` records `ruleset: { packId, packVersion, depth, config }`, ensuring historical matches replay accurately under their original rules and attribution depth (`QUICK | STANDARD | DETAILED`) even when sport packs evolve. See [SCORING_DEPTH.md](./SCORING_DEPTH.md).
6. **Global Pack Feature Flags & Platform Settings**: `AdminSettingsService` (`admin_settings` collection, managed via `GET/PATCH /admin/settings`, typed key `scoring.enabledPacks` alongside `defaultCommissionBps`, `refundThresholdPaise`, `transferHoldHours`, and `maintenanceMode`) controls which registered packs can create new matches while keeping all historical/live matches operational. Cache invalidation (Redis + local memory) and `AuditLogService` entries occur automatically on every update.

---

## 2. High-Level System Architecture

```mermaid
flowchart LR
  Scorer["Scorer App / Console"] -->|"POST /owner/matches/:id/events"| API["NestJS OwnerMatchController"]
  API -->|"Guard & Venue Check"| Auth["FirebaseAuthGuard + TenantPermissionGuard"]
  Auth --> Service["ScoringService"]
  Service -->|"Mongo Transaction"| Store["EventStoreService"]
  Store -->|"Pure Validate + Reduce"| Engine["@turfhub/scoring-engine"]
  Engine --> Store
  Store -->|"Append Events + Voids + Snapshot"| DB[(MongoDB ReplSet)]
  Service -->|"Publish Seq Delta"| Redis[(Redis Pub/Sub)]
  Redis -->|"Multiplexed Match Channel"| SSE["ScoringStreamService (SSE)"]
  SSE -->|"GET /matches/:token/stream"| Viewers["Spectator Browsers & Players"]
```

---

## 3. Data Model & Append-Only Enforcement

All scoring collections live under `apps/api/src/modules/scoring/schemas/`:

| Collection          | Scope Plugin                            | Retention                                                    | Key Indexes                                                                                                                                               |
| :------------------ | :-------------------------------------- | :----------------------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `matches`           | `tenantGuardPlugin`                     | Permanent                                                    | `{ tenantId, venueId, status, scheduledAt }`, `{ bookingId }`, `{ sport, status }`, `{ 'participants.userId': 1 }`, `{ shareTokenHash: 1 }` unique sparse |
| `match_events`      | `tenantGuardPlugin`, `appendOnlyPlugin` | Permanent (optional cold archival to gzipped S3 JSONL)       | `{ matchId, seq }` unique, `{ matchId, eventId }` unique                                                                                                  |
| `match_event_voids` | `tenantGuardPlugin`, `appendOnlyPlugin` | Permanent                                                    | `{ matchId, targetSeq }` unique                                                                                                                           |
| `match_snapshots`   | `tenantGuardPlugin`                     | Rebuildable cache every `SNAPSHOT_EVERY` events (default 50) | `{ matchId, seq }` unique                                                                                                                                 |

- `appendOnlyPlugin` throws `AppendOnlyViolationError` on `updateOne`, `updateMany`, `findOneAndUpdate`, `replaceOne`, `deleteOne`, or `deleteMany` across `match_events` and `match_event_voids`.

---

## 4. Optimistic Concurrency, Undo Chain Validation & Snapshot Flow

```mermaid
sequenceDiagram
  participant C as Scorer Client
  participant ES as EventStoreService
  participant E as @turfhub/scoring-engine
  participant M as MongoDB Transaction

  C->>ES: appendEvents(eventId, expectedSeq, type, payload)
  ES->>M: Read Match (tenant-scoped)
  alt Duplicate eventId already committed
    ES-->>C: 200 OK (idempotentReplay=true, cached state)
  else expectedSeq !== match.lastSeq
    ES->>M: Fetch missed events > expectedSeq
    ES-->>C: 409 Conflict (STALE_SEQ + missedEvents)
  else LEASE mismatch / expired
    ES-->>C: 403/409 (SCORER_LEASE_REQUIRED / HELD)
  else Valid turn
    ES->>M: Load latest MatchSnapshot + tail events (or full if void <= snap.seq)
    ES->>E: replayEvents / simulateAndValidateChain
    alt Rule violation or downstream chain conflict
      ES-->>C: 422 Unprocessable (RULE_VIOLATION / CANNOT_UNDO_DEPENDENCY)
    else Valid state transition
      ES->>M: InsertMatchEvents + MatchEventVoids + Update Match cache + Optional Snapshot
      ES-->>C: 200 OK (seq, scoreboard, projections)
    end
  end
```

### Snapshot Invalidation Guarantees

- Every `SNAPSHOT_EVERY` (default `50`, overridable in env) committed events, `EventStoreService` persists a snapshot containing `seq`, `state`, and `packVersion`.
- Whenever an `UNDO` or `CORRECTION` voids a target event `targetSeq <= latestSnapshot.seq`, or inserts a retroactive replacement (`replacesSeq <= latestSnapshot.seq`), `EventStoreService.loadCurrentState` automatically invalidates snapshot fast-forwarding and replays from `seq = 1`.

---

## 5. Multi-Instance Realtime Fanout

- `ScoringStreamService` maintains **one** Redis pub/sub channel subscription per active `matchId` (`match:events:<matchId>`) per API instance, fan-outing locally to all subscribed HTTP SSE clients (validated at 2,000+ concurrent viewers per instance).
- Per-connection `Last-Event-ID` header replays missed sequence updates cleanly.
- Disconnect cleanup decrements per-IP and per-instance gauges (`turfhub_scoring_active_sse_connections`) and tears down the Redis subscription when the last local viewer leaves.
- Fallback polling endpoint `GET /matches/:idOrShareToken/scoreboard` emits weak/strong HTTP `ETag: "<seq>"` and returns `304 Not Modified` on cache hits.

---

## 6. Canonical Sport Identifiers & Variant Naming Scheme

TurfHub separates **Venue/Ground Sports**, **Scoring Pack IDs**, and **Pack Variants** strictly into three layers so discovery filters, owner venue/ground setup, `/meta/sports`, and frozen match rulesets never diverge:

1. **Venue & Ground `SportType` (`UPPER_SNAKE_CASE`, defined once in `@turfhub/shared` -> `SportType` / `ALL_SPORTS_META`)**:
   - The 11 canonical values owners can choose when creating venues/grounds and players use for search filters:
     `CRICKET`, `FOOTBALL`, `BADMINTON`, `TENNIS`, `PADEL`, `TABLE_TENNIS`, `PICKLEBALL`, `BASKETBALL`, `VOLLEYBALL`, `KABADDI`, `HOCKEY`.
   - Sub-formats and custom games (`fiba_3x3`, `kho_kho`, `throwball`, `dodgeball`, `tug_of_war`, `street_basketball`, `5-a-side`, `box_cricket`) are **never** separate `SportType` enum values.
2. **Scoring Pack `sportId` (`UPPER_SNAKE_CASE`, registered in `defaultPackRegistry`)**:
   - 12 packs: the 11 dedicated `SportType` packs plus `CUSTOM_POINTS` as the explicit catch-all/preset pack.
   - `VENUE_SPORT_TO_PACK` provides a 1:1 zero-warning resolution from every `SportType` to its dedicated `packId` + recommended `variant` + `defaultDepth`.
3. **Rule Variant (`variant` / `variantId`)**:
   - Variants identify rule presets _within_ a pack: e.g. `BASKETBALL` (`fiba_5v5`, `fiba_3x3`, `street`), `KABADDI` (`pro`, `amateur`, `custom`), `HOCKEY` (`field`, `indoor_5s`, `small_sided`), `CUSTOM_POINTS` (`blank`, `kho_kho`, `throwball`, `dodgeball`, `tug_of_war`, `street_basketball`), `CRICKET` (`box_cricket`, `t10`, `t20`, `odi`, `custom`), `FOOTBALL` (`5-a-side`, `7-a-side`, `11-a-side`, `futsal` — S1 hyphenated IDs preserved for historical compatibility; all S2 packs use `lowercase_snake_case`).
4. **Alias Resolution (`SPORT_ALIAS_TO_PACK`)**:
   - Legacy or shorthand inputs passed to `venueSportToPack()` or `POST /owner/matches` (such as `BASKETBALL_3X3` → `{ packId: 'BASKETBALL', variant: 'fiba_3x3' }` or `KHO_KHO` → `{ packId: 'CUSTOM_POINTS', variant: 'kho_kho' }`) resolve deterministically without adding duplicate top-level keys to `SportType` or `/meta/sports`. `/meta/sports` emits `[...Object.values(SportType), 'CUSTOM_POINTS']`.
