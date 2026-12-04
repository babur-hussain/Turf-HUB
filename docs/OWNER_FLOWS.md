# TurfHub Owner Workflows (`/owner/*`)

This document describes primary venue operator, manager, and counter-staff flows across TurfHub's web console (`apps/web`) and dedicated owner suite (`apps/owner-web`).

## 1. Booking-to-Match Scoring Flow

1. A confirmed turf slot appears inside:
   - `apps/web`: `/owner` (Live strip), `/owner/calendar`, `/owner/bookings`, and `/owner/bookings/[id]` (`OwnerScoringStrip`)
   - `apps/owner-web`: `(dashboard)/calendar` (`Score match`) and `(dashboard)/bookings` (`Score this match` CTA)
2. Clicking **Score this match** navigates to `/owner/matches/new?bookingId=...&venueId=...&groundId=...&sport=...` (zero PII in query params).
3. If the booking already has a linked match, the button displays the current match status (`Open (LIVE)`) and navigates straight to `/owner/matches/<matchId>`.

## 2. 6-Step Match Setup Wizard (`/owner/matches/new`)

- Progress persists only in `sessionStorage` so personal data never lingers across browser sessions.
- Selecting Sport & Variant pulls schema defaults and allowed depths from `GET /meta/sports`.
- Staff, Managers, and Owners may create matches (`MATCH_CREATE`); guest players are added by display name only (**never** phone numbers).

## 3. Sideline Live Scoring & Lease Handover (`/owner/matches/[id]`)

- Opening an active match claims a 60s scorer lease renewed every 20s.
- If a shift handover occurs mid-game, an Owner or Manager can force lease takeover with a mandatory audit reason (`MATCH_CORRECT` permission), immediately switching the displaced device read-only over SSE.
- Selecting Sunlight Mode applies 2px borders and high-contrast pure black/white hero typography for outdoor midday visibility.

## 4. Post-Match Scorecard, Printing, Corrections & Claims

- Ending a match switches `/owner/matches/[id]` automatically to `PostMatchScorecard` with `Print scorecard`, team summaries, and player contributions.
- Owners and Managers may void or replace events within **24 hours** of match end via **History & Corrections**; past 24 hours, corrections escalate to platform Admin.
- Staff/Managers can generate zero-PII QR links, share via WhatsApp (`wa.me/?text=...`), rotate share tokens, and issue single-display 1-time player claim codes (`TH...`) with printable claim slips.
