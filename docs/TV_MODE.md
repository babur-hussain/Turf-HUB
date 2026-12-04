# Clubhouse TV Mode & Unattended Display Architecture (S4)

## Overview

Clubhouse TV turns any Smart TV browser, Android TV WebView, Raspberry Pi, or Chromebox at `/tv` into an unattended venue scoreboard that pairs once, auto-follows live turf matches, displays idle schedules between games, recovers cleanly from network drops, and resists screen burn-in.

---

## 1. Pairing & Device Authentication Lifecycle

1. **Unpaired TV Boot (`/tv`)**:
   - `TvPairedRuntime` ([apps/web/src/components/live/TvPairedRuntime.tsx](../apps/web/src/components/live/TvPairedRuntime.tsx)) calls `POST /v1/tv/pair/start`.
   - Backend (`TvDisplayService` / `TvDisplayController`) creates a **10-minute** pairing session with a 6-character code (`code`) and secret (`secret`) stored in Redis + QR payload.
   - TV polls `GET /v1/tv/pair/status?code=...&secret=...`.
2. **Owner Claim (`/owner/displays`)**:
   - Venue owner or manager (`TenantPermission.DISPLAY_MANAGE`) enters the 6-char code or scans the QR in `/owner/displays` ([apps/web/src/app/owner/displays/page.tsx](../apps/web/src/app/owner/displays/page.tsx)).
   - `POST /v1/owner/tv/pair` binds the display to a `venueId` (and optional `groundId`), generates a one-time random `deviceToken`, stores only its `sha256` hash (`tokenHash`) in `TvDisplay`, and marks the pairing session claimed.
3. **Persistent Device Session**:
   - TV receives the one-time `deviceToken` once from `/v1/tv/pair/status` and persists it in `localStorage` (`turfhub_tv_device_token`).
   - Subsequent requests use `X-Device-Token` / Bearer auth validated by `DeviceAuthGuard` ([apps/api/src/modules/scoring/guards/device-auth.guard.ts](../apps/api/src/modules/scoring/guards/device-auth.guard.ts)), which updates `lastSeenAt` throttled at 30-second intervals.
   - Owners can switch modes (`AUTO`, `PINNED`, `IDLE`), theme (`light`, `dark`, `high-contrast`), language (`en`, `hi`), or revoke a compromised screen at any time (`PATCH` / `DELETE /v1/owner/tv/displays/:id`).

---

## 2. Display Modes, Themes & Hardware Protections

- **`AUTO`**: Displays the active `LIVE` match for the bound `groundId` (or any ground at `venueId`), falling back cleanly to the Idle schedule screen when no live match is running.
- **`PINNED`**: Locks onto a specific `pinnedMatchId` until changed or revoked.
- **`IDLE`**: Shows today's upcoming venue schedule, recent completed finals, IST clock, and venue booking QR code.
- **Zero-PII Bootstrap Guarantee**: `GET /v1/tv/display/bootstrap` strips internal `tenantId` metadata and excludes matches involving minor participants from unattended displays and Idle boards.
- **Burn-In Drift Protection**: `.scoring-tv-burn-drift` ([apps/web/src/styles/globals.css](../apps/web/src/styles/globals.css)) applies a slow 360-second ±8px/10px pixel shift animation (automatically disabled under `prefers-reduced-motion: reduce`).
- **60s Watchdog & Nightly Clean Reload**:
  - `GET /v1/tv/display/stream` pushes score updates, highlight banners, remote config updates, and revocations over SSE with exponential backoff reconnect.
  - A 15-second client watchdog triggers bootstrap resync if no SSE traffic arrives within 60 seconds.
  - At `04:00 IST` (after > 60 minutes uptime), `TvPairedRuntime` triggers a clean `window.location.reload()` (`sessionStorage` guarded once per date) to clear long-lived Chromium memory pressure.

---

## 3. On-Site Venue Hardware Setup Checklist

1. Mount 43"–65" 1080p/4K TV or monitor in the clubhouse / dugout shade; connect a Chromebox, Mi Box / Fire TV Stick / Raspberry Pi / spare PC via HDMI.
2. Disable TV overscan ("Just Scan" / "Full Pixel") and disable HDMI sleep / screensaver timers on the player OS.
3. Connect to stable venue Wi-Fi or wired Ethernet.
4. Open Chrome/Chromium in kiosk mode (`--kiosk https://<domain>/tv`) or fullscreen `F11`.
5. Wait for the 6-character pairing code on the TV screen.
6. Log in to **Owner Dashboard → Clubhouse TVs** (`/owner/displays`), enter the 6-character code, pick the Venue, Ground (optional), Mode (`AUTO`), Theme (`Dark` for floodlights / `High Contrast` for bright sun), and click **Pair Display**.
7. Verify the screen switches automatically within 3 seconds and remains active. Test unplugging Wi-Fi for 30s and reconnecting to confirm watchdog recovery.
8. For live testing without a paired backend, staff can inspect `/tv?demo=cricket&theme=dark&lang=en`.
