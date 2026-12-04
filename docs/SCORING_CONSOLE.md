# TurfHub Owner Scoring Console Architecture (`apps/web`)

The Owner Scoring Console lives under `/owner/matches` in `apps/web` and enables venue owners, managers, and counter staff to set up matches, score live games under sideline pressure, resolve disputes/corrections, and share zero-PII scorecards and player claim slips.

## 1. Routes & Views

- **`/owner/matches`**: Paginated filterable match list (`LIVE`, `PAUSED`, `SCHEDULED`, `COMPLETED`) with sport/venue filters and 10s SSE-backed scoreboard updates.
- **`/owner/matches/new`**: 6-step resumable (`sessionStorage`-only) match setup wizard:
  1. **Link Booking or Walk-in** (pre-filled automatically from `?bookingId=` / Calendar / Bookings)
  2. **Select Sport & Variant** (fetched dynamically from `GET /meta/sports`)
  3. **Rule Configuration & Scoring Depth** (`QUICK` / `STANDARD` / `DETAILED` + JSON/Zod-driven `SchemaConfigForm`, plus `CUSTOM_POINTS` point-type builder)
  4. **Teams & Squads** (team colours with auto WCAG AA contrast token resolution, privacy-safe recent participant autocomplete with zero phone numbers)
  5. **Review Summary & Visibility** (`PRIVATE`, `PARTICIPANTS`, `LINK`, `PUBLIC`)
  6. **Create Match & Open Pad**
- **`/owner/matches/[id]`**: Unified Live Scoring Pad + Post-Match Console, powered by lazy-loaded sport-family chunks (`CricketPad`, `GoalSportPad`, `RacketNetPad`, `BasketballPad`, `KabaddiPad`, `CustomPointsPad`).
- **`/owner/matches/demo-cricket` & `/owner/matches/demo-football`**: Deterministic seeded design-gate preview pads supporting Light, Dark, and high-contrast Sunlight modes.

## 2. Online-Only Idempotent Sync & Retry (`src/lib/scoring/sync.ts`)

- Scoring is **online-only**: no offline event queue is stored locally. When `navigator.onLine === false`, scoring pads disable event dispatch immediately and display:
  > `You're offline. Your last tap is safe and will retry`
- Every tap generates one client UUID `eventId` and locks subsequent simultaneous taps (`pendingItem !== null`) to prevent double-tapping.
- Transient network/`5xx`/`429` errors automatically retry with exponential backoff up to 30 seconds, reusing the **identical** `eventId`. After the timeout window, the pending row offers manual **Retry** (reusing the same `eventId`) or **Discard**.
- **`409 STALE_SEQ`**: Clears pending state, fetches missed server events (`refreshMatch()`), displays `"Another scorer updated the match first. Scoreboard refreshed — please review and tap again if needed."`, and **never** auto-replays onto mutated state.
- **`422` Rule Violation**: Surfaces structured engine message (`formatApiErrorForScorer`) with participant/team IDs resolved to display names.

## 3. Exclusive Scorer Lease & Takeover

- Opening a live/paused/scheduled pad with `MATCH_SCORE` permission automatically claims an exclusive scorer lease (`POST /owner/matches/:id/scorer/claim`) and renews every 20 seconds.
- Receiving `409 SCORER_LEASE_HELD` or an SSE `LEASE_TAKEOVER` notification switches the current session immediately to **read-only**, prompting Owner/Manager users with a reason-required **Take Over Scoring** modal (`POST /owner/matches/:id/scorer/takeover`).

## 4. Undo, History & Corrections (`MatchHistoryCorrectionsDrawer.tsx`)

- **Undo & 6s Redo**: Single undo pops the last event via `POST /owner/matches/:id/undo` and opens a 6-second Redo banner. Clicking Redo always assigns a **brand-new** `eventId`. Multi-undo (last 3 events) requires a reason confirmation sheet.
- **Corrections (`OWNER` / `MANAGER` only)**: Paginated event audit log (`GET /owner/matches/:id/events`) lets authorized managers void events and supply JSON/field replacements (`POST /owner/matches/:id/corrections`). Engine conflict `conflictingSeqs` highlights downstream breaking rows.
- **24-Hour Post-Match Window**: After a match ends, Owner/Manager corrections stay unlocked for 24 hours. Past 24 hours, controls lock with `"Owner post-match correction window has closed. Request an Admin correction instead."`

## 5. Spectator Preview, Post-Match Print, Sharing & Claim Codes

- **Spectator Preview**: Toggling Preview switches `ScoreboardHeader` and secondary info (Cricket crease, Kabaddi mat/bench queue, Volleyball rotations, etc.) into read-only display mode (`390px` phone & `1920x1080` TV friendly).
- **Post-Match Print**: Completed matches render `PostMatchScorecard` with `Rev #N` badge and `@media print` CSS (`Print scorecard`).
- **Zero-PII Share & Claim Codes (`MatchShareAndClaimsPanel.tsx`)**: Client-side QR generation via `qrcode`, WhatsApp deep link (`wa.me/?text=...` with team names & match URL only), link rotation confirmation, and single-display 1-time player claim codes (`TH...`) with printable claim slips. Never stores, requests, or embeds phone numbers.

## 6. Manual Tablet / Phone Sideline Verification Script

1. Open `/owner/matches/demo-cricket` on an iPad/Android tablet (`1024x768`) and phone (`390x844`).
2. Switch **Theme** to `Sunlight`: verify borders widen to `2px`, pure black/white high-contrast hero renders cleanly, and tabular scores do not wrap.
3. Open **Setup Wizard** (`/owner/matches/new`), complete a Football 7-a-side match from a confirmed booking slot in `/owner/calendar`.
4. Tap **Start Match** -> **Start Period Clock** -> record **Goal**, then throttle network to Offline and verify tapping a run/goal is blocked with `"You're offline. Your last tap is safe and will retry"`.
5. Restore network, open the same match URL in a second device/session as another Manager, trigger **Force Takeover**, and confirm Device A flips read-only via SSE within 1 second.
6. Tap **End Match**, print scorecard via browser print preview, and generate a 1-time claim code slip.
