# TurfHub Event Catalog (`docs/EVENT_CATALOG.md`)

Every mutation to match state flows through immutable events stored in `match_events` with strictly monotonic `seq` numbers (`1, 2, 3, ...`) and client-supplied idempotency keys (`eventId`).

---

## 1. Core Match Lifecycle & Compensating Events

Handled directly in `packages/scoring-engine/src/core/replay.ts`:

| Event `type`             | Allowed Match States          | Payload Fields                                                      | Behaviour                                                                                                                                                                                |
| :----------------------- | :---------------------------- | :------------------------------------------------------------------ | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `MATCH_CREATED`          | Initial (`SCHEDULED`)         | `{ sport, variant? }`                                               | Initial seq=1 metadata anchor appended atomically at match creation.                                                                                                                     |
| `TEAMS_SET`              | `SCHEDULED`                   | `{ teams: [{ teamId, name, shortName, colour? }] }`                 | Updates team rosters before match starts.                                                                                                                                                |
| `PARTICIPANT_ADDED`      | `SCHEDULED`, `LIVE`, `PAUSED` | `{ participantId, displayName, teamId, role?, isGuest?, isMinor? }` | Adds player to match setup.                                                                                                                                                              |
| `PARTICIPANT_REMOVED`    | `SCHEDULED`, `LIVE`, `PAUSED` | `{ participantId, reason? }`                                        | Deletes before start; soft-flags `removed: true` if already live so past stats replay cleanly.                                                                                           |
| `PARTICIPANT_ANONYMISED` | Any                           | `{ participantId, pseudonym }`                                      | Irreversibly scrubs `displayName` to `Player-XXXX` across projections (self-remove & DPDP deletion).                                                                                     |
| `MATCH_STARTED`          | `SCHEDULED`                   | `{}`                                                                | Transitions status `SCHEDULED -> LIVE`; invokes pack `onMatchStarted` hook; emits `match.started`.                                                                                       |
| `MATCH_PAUSED`           | `LIVE`                        | `{ reason? }`                                                       | Transitions `LIVE -> PAUSED`.                                                                                                                                                            |
| `MATCH_RESUMED`          | `PAUSED`                      | `{}`                                                                | Transitions `PAUSED -> LIVE`.                                                                                                                                                            |
| `MATCH_ENDED`            | `LIVE`, `PAUSED`              | `{ reason? }`                                                       | Transitions to `COMPLETED`, calculates official `result`, emits `match.completed`.                                                                                                       |
| `MATCH_ABANDONED`        | `SCHEDULED`, `LIVE`, `PAUSED` | `{ reason }`                                                        | Transitions to `ABANDONED` with explanation.                                                                                                                                             |
| `MATCH_CANCELLED`        | `SCHEDULED`                   | `{ reason? }`                                                       | Cancels pre-start fixture.                                                                                                                                                               |
| `UNDO`                   | Non-cancelled                 | `{ targetSeq? \| targetSeqs? \| count? (1..5), reason? }`           | Inserts compensating void markers in `match_event_voids`; re-validates remaining active event chain cleanly.                                                                             |
| `CORRECTION`             | Non-cancelled                 | `{ voidSeqs: number[], reason }`                                    | Atomic void step paired in a batch with optional replacement events (with `replacesSeq`).                                                                                                |
| `RESULT_REVISED`         | `COMPLETED`, `ABANDONED`      | `{ reason, result? }`                                               | Increments `revision`, recomputes or applies admin override result, emits `match.resultRevised`.                                                                                         |
| `DEPTH_CHANGED`          | `SCHEDULED`, `LIVE`, `PAUSED` | `{ depth: 'QUICK'\|'STANDARD'\|'DETAILED', reason? }`               | Freezes new attribution depth. Downgrades always permitted; upgrades rejected (`422 CANNOT_UPGRADE_DEPTH`) if any prior non-voided event has `getEventAttributionDepth() < targetDepth`. |

---

## 2. Cricket Pack Events (`CRICKET`)

| Event `type`         | Payload Fields                                                                                                                                                    | Validation Rules & Side Effects                                                                                                                 |
| :------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------- |
| `INNINGS_STARTED`    | `{ battingTeamId, bowlingTeamId, strikerId, nonStrikerId?, bowlerId }`                                                                                            | Initializes innings; `nonStrikerId` optional only if `playersPerSide <= 2` / LMS.                                                               |
| `BALL`               | `{ runsOffBat: 0..6, isBoundary?, extras?: { type: 'wide'\|'noball'\|'bye'\|'legbye'\|'penalty', subType?, runs }, wicket?: { type, batterOutId?, fielderId? } }` | Validates wide/noball vs bye rules, Free Hit protections, bowler presence, striker selection, and auto-completes overs/innings/matches cleanly. |
| `BATTER_SELECTED`    | `{ batterId, slot? }`                                                                                                                                             | Fills vacated crease position after a wicket or injury retirement.                                                                              |
| `BOWLER_SELECTED`    | `{ bowlerId }`                                                                                                                                                    | Starts new over; rejects consecutive overs by same bowler or exceeding `maxOversPerBowler`.                                                     |
| `STRIKE_SWAP`        | `{}`                                                                                                                                                              | Swaps striker & non-striker manually.                                                                                                           |
| `RETIRED_HURT`       | `{ batterId, reason? }`                                                                                                                                           | Retires active batter (not counted as wicket lost) and opens pending batter slot.                                                               |
| `TARGET_SET`         | `{ targetRuns }`                                                                                                                                                  | Overrides/sets target explicitly if agreed before chase.                                                                                        |
| `INNINGS_ENDED`      | `{ reason? }`                                                                                                                                                     | Closes current innings early (e.g. declaration / all-out manual close).                                                                         |
| `SUPER_OVER_STARTED` | `{ battingTeamId, bowlingTeamId, strikerId, nonStrikerId, bowlerId }`                                                                                             | Starts Super Over tiebreaker round when match ended tied.                                                                                       |
| `SUBSTITUTE`         | `{ outParticipantId, inParticipantId }`                                                                                                                           | Same-team fielder substitution.                                                                                                                 |

---

## 3. Football / Goal-Sport Pack Events (`FOOTBALL`)

| Event `type`               | Payload Fields                                                                                     | Validation Rules & Side Effects                                                                          |
| :------------------------- | :------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------- |
| `PERIOD_STARTED`           | `{ periodNumber, periodType: 'REGULAR' \| 'EXTRA_TIME' }`                                          | Anchors server-authoritative clock segment.                                                              |
| `PERIOD_ENDED`             | `{}`                                                                                               | Locks active clock segment, accumulates active minutes played for on-pitch players, closes period.       |
| `CLOCK_PAUSED`             | `{ reason? }`                                                                                      | Records pause timestamp (`STOPPED` clock excludes paused duration from active play clock).               |
| `CLOCK_RESUMED`            | `{}`                                                                                               | Resumes active clock tracking.                                                                           |
| `STOPPAGE_ADDED`           | `{ minutes }`                                                                                      | Adds stoppage time to active period without altering elapsed timestamp truth.                            |
| `GOAL`                     | `{ teamId, scorerId, assistId?, goalType?: 'regular'\|'penalty'\|'freekick'\|'owngoal', minute? }` | Rejects expelled players; credits scoring team (or opponent for `owngoal`) and updates individual stats. |
| `CARD`                     | `{ participantId, cardType: 'YELLOW'\|'RED', reason? }`                                            | Auto-promotes second `YELLOW` to `SECOND_YELLOW_RED` and marks participant expelled (`sentOffIds`).      |
| `SUBSTITUTION`             | `{ teamId, outParticipantId, inParticipantId }`                                                    | Validates max subs (if non-rolling) and eligibility, transfers pitch minutes tracking.                   |
| `FOUL`                     | `{ teamId, participantId? }`                                                                       | Increments period accumulated team foul counter cleanly.                                                 |
| `PENALTY_SHOOTOUT_STARTED` | `{ firstKickerTeamId }`                                                                            | Opens shootout mode after tied draw + completed ET.                                                      |
| `PENALTY_SHOOTOUT_KICK`    | `{ teamId, kickerId, scored: boolean }`                                                            | Advances ABAB penalty shootout, detects early insurmountable win & sudden death past kick 5.             |

---

## 4. Racket & Net Pack Events (`BADMINTON`, `TABLE_TENNIS`, `PICKLEBALL`, `TENNIS`, `PADEL`, `VOLLEYBALL`)

| Event `type`  | Payload Fields                                                                                                                     | Behaviour                                                                                                                                               |
| :------------ | :--------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `POINT`       | `{ winnerTeamId, participantId?, detail?: 'normal'\|'ace'\|'fault'\|'winner'\|'unforced_error'\|'service_winner', receiverSide? }` | Advances rally/sideout/tennis/tiebreak/set progression deterministically, handles server parity/rotation & doubles position swaps, and records streaks. |
| `SERVER_SET`  | `{ teamId, serverParticipantId?, serverNumber?: 1\|2, courtPositions? }`                                                           | Overrides serving side/player/court positions manually.                                                                                                 |
| `SIDE_CHANGE` | `{ reason? }`                                                                                                                      | Logs court-switch event into timeline and clears `sideSwitchRecommended`.                                                                               |
| `TIMEOUT`     | `{ teamId }`                                                                                                                       | Validates & decrements remaining `timeoutsPerSet`.                                                                                                      |
| `WALKOVER`    | `{ winnerTeamId, reason? }`                                                                                                        | Awards match immediately via `WALKOVER`.                                                                                                                |
| `RETIRED`     | `{ retiredTeamId, reason? }`                                                                                                       | Awards match immediately to opponent via `RETIRED`.                                                                                                     |

---

## 5. Standard Engine Error Codes

| `ScoringErrorCode`       | HTTP Status   | Default i18n Key                                                      |
| :----------------------- | :------------ | :-------------------------------------------------------------------- |
| `STALE_SEQ`              | `409`         | `scoring.errors.staleSeq`                                             |
| `INVALID_PAYLOAD`        | `400` / `422` | `scoring.errors.invalidEventPayload`                                  |
| `RULE_VIOLATION`         | `422`         | Sport-specific key (e.g. `scoring.cricket.freeHitProtectedDismissal`) |
| `MATCH_NOT_LIVE`         | `422`         | `scoring.errors.matchNotLive`                                         |
| `MATCH_ALREADY_ENDED`    | `422`         | `scoring.errors.matchAlreadyEnded`                                    |
| `INVALID_TRANSITION`     | `422`         | `scoring.errors.cannotEndMatch`                                       |
| `CANNOT_UNDO_DEPENDENCY` | `422`         | `scoring.errors.undoBreaksDependency`                                 |
| `CANNOT_UPGRADE_DEPTH`   | `422`         | `scoring.errors.cannotUpgradeDepth`                                   |
| `UNKNOWN_EVENT`          | `400`         | `scoring.errors.unknownEvent`                                         |
| `UNKNOWN_SPORT_PACK`     | `400`         | `scoring.errors.unknownSportPack`                                     |
| `INVALID_CONFIG`         | `400`         | `scoring.errors.invalidConfig`                                        |

---

## 6. S2 Packs & Events Added

### Basketball (`BASKETBALL`)

- `PERIOD_STARTED` / `CLOCK_PAUSED` / `CLOCK_RESUMED` / `PERIOD_ENDED`
- `POINTS`: `{ teamId, points: 1|2|3, shotType?, playerId?, assistId? }` (`3` rejected in `fiba_3x3` / `street`; `21` / OT `+2` ends 3x3 immediately)
- `FOUL`: `{ teamId, playerId?, foulType: 'PERSONAL'|'TECHNICAL'|'UNSPORTSMANLIKE'|'FLAGRANT'|'OFFENSIVE' }` (offensive fouls excluded from team bonus; 5 personal or 2T/2U/1T+1U = disqualified)
- `TIMEOUT`, `SUBSTITUTION`, `STAT_EVENT` (`REBOUND | ASSIST | STEAL | BLOCK | TURNOVER` at `DETAILED`)

### Kabaddi (`KABADDI`)

- `HALF_STARTED` / `CLOCK_PAUSED` / `CLOCK_RESUMED` / `HALF_ENDED`
- `RAID`: `{ raidingTeamId, raiderId?, outcome: 'EMPTY'|'SUCCESSFUL'|'TACKLED'|'DO_OR_DIE_OUT'|'SELF_OUT', defendersOutCount?, defendersOutIds?, bonus?, tacklerId?, assistDefenderIds? }` (derives FIFO `outQueue` revivals, Super Raid, Super Tackle [+2 pts, 1 revival], Do-or-Die, and All-Out [+2 pts])
- `TECHNICAL_POINT`, `CARD` (`GREEN` warning / 2nd=`YELLOW` 2m / 2nd=`RED` permanent), `SUSPENSION_ENDED`, `SUBSTITUTION`, `TIMEOUT`, `TIEBREAK_STARTED` (5-raid), `GOLDEN_RAID_STARTED`

### Hockey (`HOCKEY`) & Volleyball S2 (`VOLLEYBALL`)

- **Hockey**: `PERIOD_STARTED` / `CLOCK_*` / `PERIOD_ENDED`, `GOAL` (`field | penalty_corner | penalty_stroke | own_goal`), `SET_PIECE` (`PENALTY_CORNER | PENALTY_STROKE`), `CARD` (`GREEN` 2m outdoor / 1m indoor_5s, `YELLOW` 5/10m, `RED`), `SUSPENSION_ENDED`, `SUBSTITUTION`, `SHOOTOUT_STARTED`, `SHOOTOUT_ATTEMPT` (`GOAL | PS_GOAL | SAVED | MISSED`).
- **Volleyball S2**: `LINEUP_SET` (`6` distinct positions + optional `liberoId`), `VOLLEYBALL_SUB` (max 6/8 per set), `LIBERO_REPLACE` (back-row P1/P5/P6 only; requires 1 completed rally after exit).

### Custom Points (`CUSTOM_POINTS`)

- `PERIOD_STARTED` / `CLOCK_*` / `PERIOD_ENDED`, `SCORE_ADDED` (`{ teamId, pointTypeId, multiplier?, participantId? }`), `NOTE` (`{ text }` HTML-stripped and URL-blocked).

---

## 7. Projections Shape (`PackProjections`)

Every state transition produces strictly structured JSON projections (zero hardcoded UI prose — timeline entries include structured `message: { key, params }` alongside `{ seq, type, timestamp, periodOrInnings, data }`, and summaries use `{ key, params }`):

- **`scoreboard`**: Compact live display state (`depth`, `teams[].score`, `teams[].primaryText`, `teams[].secondaryText`, `clock`, `liveDetails`, `currentPeriod`, `result`).
- **`scorecard`**: Detailed structured tables (`depth`, `batting`, `bowling`, `fallOfWickets`, period/set grids, team counters).
- **`timeline`**: Chronological commentary items (`seq`, `type`, `message: { key, params }`, `data`) ready for `en` / `hi` rendering.
- **`participantStats`**: Keyed by `participantId` (empty at `QUICK`; filtered by `statDefinitions.availableAtDepth` at `STANDARD`/`DETAILED`).
- **`summary`**: One-line summary message `{ key, params }`.
