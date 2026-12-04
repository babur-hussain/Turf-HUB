# Broadcast Stream Overlay Guide (`/overlay/[token]`) (S4)

## Overview

TurfHub provides a lightweight, true-transparent browser source for OBS Studio, Streamlabs, vMix, and Prism Live at `/overlay/[token]`, allowing venue owners and tournament streamers to place live TurfHub scorebugs cleanly over camera feeds without chroma-keying.

---

## 1. Owner URL Builder

Inside the match console Share & Claim panel (`apps/web/src/components/scoring/MatchShareAndClaimsPanel.tsx`), owners can open the embedded **Broadcast Overlay Builder** (`OverlayUrlBuilder`, [apps/web/src/components/live/OverlayUrlBuilder.tsx](../apps/web/src/components/live/OverlayUrlBuilder.tsx)) with a live checkerboard preview before copying the URL directly into OBS.

---

## 2. URL & Query Parameters

```text
https://<web-origin>/overlay/<matchIdOrShareToken>?theme=dark&pos=bottom&lang=en&highlights=1&scale=1
```

| Parameter    | Values                   | Default  | Description                                                                                       |
| ------------ | ------------------------ | -------- | ------------------------------------------------------------------------------------------------- |
| `theme`      | `dark`, `light`, `glass` | `dark`   | Compact broadcast bar palette.                                                                    |
| `pos`        | `bottom`, `top`          | `bottom` | Anchors the lower-third or top scorebug cleanly inside the 16:9 safe margin.                      |
| `lang`       | `en`, `hi`               | `en`     | Language for sport label, milestone banner, and scoreboard text.                                  |
| `highlights` | `1`, `0`                 | `1`      | Enables transient 5-second milestone flash pills (`SIX`, `WICKET`, `GOAL`, `SET WON`, `ALL OUT`). |
| `scale`      | `0.85`, `1`, `1.25`      | `1`      | CSS transform scale tuned for 720p vs 1080p/4K OBS scenes.                                        |

---

## 3. Technical Guarantees

- **True Alpha Transparency**: `OverlayClient` sets `html` and `body` backgrounds to `transparent` and [apps/web/src/styles/globals.css](../apps/web/src/styles/globals.css) enforces `html:has([data-obs-overlay='true']), body:has([data-obs-overlay='true']) { background: transparent !important; }`. Cookie consent and owner chrome never render on overlay routes.
- **Realtime Updates**: Connects via `EventSource` to `/v1/matches/:idOrShareToken/stream` listening to `scoreboard`, `match_event`, and `message` events (skipping demo tokens cleanly for offline rehearsal via `/overlay/demo-cricket`).
- **Privacy & Referrer Protection**: Middleware serves `Referrer-Policy: no-referrer` and `X-Robots-Tag: noindex, nofollow`.

---

## 4. Recommended OBS Browser Source Settings

- **URL**: Paste copied URL from Share Drawer → Overlay Builder.
- **Width × Height**: `1280 × 720` (at `scale=1`) or `1920 × 1080` (at `scale=1.25`).
- **Custom CSS**: Leave empty (transparency is native).
- **Shutdown source when not visible**: Checked; **Refresh browser when scene becomes active**: Optional.
