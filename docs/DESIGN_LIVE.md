# TurfHub Live Score Display Design Spec (`docs/DESIGN_LIVE.md`)

> **Design Identity**: _Broadcast Clarity, Architectural Restraint_ — built for three distinct viewing realities:
>
> 1. **Phone Glancer (`390px`)**: Opens a WhatsApp `/m/<token>` link on mid-range Android over 4G, reads the score + needed/minute in 0.5 seconds, optionally expands commentary, or follows updates.
> 2. **Turf Clubhouse TV (`1080p` / `4K` at `10 m`)**: Read by 15+ players standing around in floodlights or glare, rotating seamlessly from Live to Result Hold to clubhouse Schedule/Book Idle.
> 3. **Broadcast Stream Overlay (`/overlay/<token>`)**: Clean lower-third transparent bug inside OBS/YouTube 1080p & 720p captures without obscuring field action.

---

## 1. Studio Self-Critique: Replacing Generic Live-Score Templates

| Generic Default Rejected                                    | Why It Fails in Turf Reality                                                                     | Deliberate Choice in `S4`                                                                                                                                                                                                                                                                           |
| :---------------------------------------------------------- | :----------------------------------------------------------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Neon gradients, glowing cyber cards & confetti overlays** | Murky under turf floodlights and burns contrast on cheap LCDs/TVs; obscures quick glanceability. | **Spend boldness in ONE place**: the shared **Scoreboard Hero** (`ScoreboardHeader` refined for Web, TV, Overlay, and Player App) with crisp `tabular-nums`, contrasting team blocks (`getTeamContrastToken`), and high-clarity surfaces. Everything else stays calm (`bg-card` / `border-border`). |
| **Identical rounded cards stacked vertically**              | Spectator cannot tell match state from static venue metadata.                                    | Clear 3-band hierarchy: (1) Sticky Scoreboard Hero + status/delta banner, (2) Compact sport glance strip (This Over / Clock / Sets / On-Mat), (3) Clean tabs (`Live`, `Scorecard`, `Timeline`, `Teams`, `Replay`).                                                                                  |
| **Confetti cannons & bouncing fireworks on every 4/goal**   | Distracts OBS broadcasts and triggers motion discomfort; delays fast legibility.                 | **Single queued highlight banner**: one dismissible stripe at a time (`BOUNDARY`, `SIX`, `WICKET`, `GOAL`, `SET WON`, `ALL OUT`) with restrained `220ms` reveal (`@media prefers-reduced-motion`: instant color border pulse only).                                                                 |
| **All-caps micro-tracked labels (`MATCH SUMMARY`)**         | Slows rapid Hindi & English scanning on small mobile screens.                                    | **Plain sentence case** (`en` + `hi` via structured `{ key, params }`), enforcing `[lang="hi"] { line-height: 1.65 }` so Devanagari _matras_ never clip inside chips/tabs.                                                                                                                          |
| **Stock clip-art avatars & player cartoon silhouettes**     | Looks cheap beside real turf photography and team strips.                                        | Minimalist monogram badges (`ALP`, `KRM`) paired with authentic geometric sport vectors (`SportIcon`) and real venue/pitch context.                                                                                                                                                                 |

---

## 2. Typography Scale Across Phone, Tablet, Desktop & 10m TV

All dynamic numerals enforce `font-variant-numeric: tabular-nums` (`.scoring-tabular`) so live score changes never cause horizontal layout shift. Minimum readable body copy at **10 metres on a 55" 1080p TV** is **`>= 24px`**; scores scale cleanly to **`88px–120px`** (`1080p`) and double seamlessly via `clamp()` / viewport-relative sizing at **`4K` (`3840×2160`)**.

| Surface / Role                   | Phone (`390px`)         | Tablet (`768px–1024px`) | TV `1080p` (`>= 10 m`)        | TV `4K` (`3840×2160`)          |
| :------------------------------- | :---------------------- | :---------------------- | :---------------------------- | :----------------------------- |
| **Primary Score Numeral**        | `36px` (`2.25rem`, 900) | `48px` (`3rem`, 900)    | `88px`–`104px` (`5.5vw`, 900) | `176px`–`208px` (`5.5vw`, 900) |
| **Live Clock / Over Status**     | `24px` (`1.5rem`, 800)  | `32px` (`2rem`, 800)    | `56px` (`3vw`, 900)           | `112px` (`3vw`, 900)           |
| **Team Name / Short Label**      | `15px` (700)            | `20px` (700)            | `36px` (`2vw`, 800)           | `72px` (`2vw`, 800)            |
| **Glance Metadata / Commentary** | `14px`–`15px` (600)     | `16px` (600)            | `26px` (`1.45vw`, 600)        | `52px` (`1.45vw`, 600)         |
| **Overscan Safe TV Padding**     | `12px`                  | `20px`                  | `40px` (`2.2vw`)              | `80px` (`2.2vw`)               |
| **Hindi Line-Height Rule**       | `1.65`                  | `1.65`                  | `1.55`                        | `1.55`                         |

---

## 3. Themes, Team Colour Contrast & TV Burn-In Avoidance

1. **Three Public / TV Display Modes (`light` | `dark` | `high-contrast`)**:
   - **Light**: Chalk-clean slate (`#F8FAFC` page, `#FFFFFF` cards, `#0F172A` deep ink scoreboard hero).
   - **Dark**: Night stadium floodlight slate (`#090E1A` canvas, `#0F172A` hero, subtle 1px borders).
   - **High-Contrast / Daylight Glare (`high-contrast`)**: Pure `#FFFFFF` hero with `3px solid #000000` border and `#000000` numerals (`21:1` contrast) — zero washed-out greys on outdoor sunlit clubhouses/tablets.
2. **Guaranteed Team Contrast (`getTeamContrastToken`)**: Every team block computes relative luminance against its background (`>= 4.5:1` for badges, `>= 3.0:1` for bars) and always pairs colour with 2–3 char team codes + active state icons (shuttle, bat dot, possession indicator).
3. **Highlight Banners (Queue-of-One)**:
   - Severity levels from engine: `NONE` (no banner), `MINOR` (`BOUNDARY`, `FOUR`, `YELLOW_CARD`, `THREE_POINTER`, `ACE`, `DO_OR_DIE`), `MAJOR` (`SIX`, `WICKET`, `GOAL`, `PENALTY_GOAL`, `RED_CARD`, `SET_WON`, `ALL_OUT`, `SUPER_RAID`, `SUPER_TACKLE`, `MATCH_RESULT`).
   - Queue emits one banner at a time (`MAJOR` interrupts/precedes queued `MINOR`), auto-expires after `3.5s` (phone/app) or `5s` (TV).
   - `@media (prefers-reduced-motion: reduce)`: swaps transform slide for an instant solid border highlight.
4. **TV Burn-In Avoidance**:
   - Fullscreen TV container runs a slow, imperceptible 6-minute ambient pixel-drift orbit (`±10px` X/Y transform cycle + subtle periodic contrast-shift pill alignment between halves/idle ticks) disabled under `prefers-reduced-motion` and never shifting outside overscan margins.
   - Idle screen rotates cleanly between Today's Scheduled Matches (teams + time only, zero booking customer PII), Recent Final Results, and "Book a turf" QR card.

---

## 4. Stream Overlay (`/overlay/[token]`) Rules

- **Canvas**: Strictly `background: transparent` (`html`, `body`, root), fixed `lower-third` anchor (or `top-left` / `top-bar` via query param `pos=bottom|top`), sized cleanly for `1920×1080` and `1280×720` capture.
- **No Chrome**: Zero scrollbars (`overflow: hidden`), hidden cursor (`cursor-none`), zero ads, zero close buttons, optional `&motion=off` to freeze highlight transitions for hardware switchers.

---

## 5. ASCII Wireframes

### 5.1 Public Live Match Page (`/m/[token]`, `390px` Phone)

```text
+------------------------------------------+
| TurfHub Live   [EN|HI] [Data Saver] [🔔] |
+==========================================+
| [CRICKET · T10]    ● LIVE   [Last: 2s]   |
| [AND] Andheri        118/3  (7.2/10 ov)  |
| [BAN] Bandra         Target 142          |
| Need 24 off 16 balls · CRR 16.09         |
| Over 8: [ 1 ] [ 6 ] [ . ]                |
+==========================================+
| 🎉 SIX! Arjun M. launches 6 off Vikram   |  <- Dismissible Highlight Banner
+------------------------------------------+
| [ Live ] [Scorecard] [Timeline] [ Teams ]|
+------------------------------------------+
| THIS OVER & PARTNERSHIP                  |
|  Arjun M.* 48 (20)  ·  Rohan S. 26 (15)  |
|  Partnership: 52 (24) · Bowler: Vikram   |
|------------------------------------------|
| COMMENTARY                               |
|  7.2  [6]  Arjun sends Vikram over mid.. |
|  7.1  [1]  Single pushed to deep cover   |
|  6.6  [W]  OUT! Bowled Vikram P.         |
+------------------------------------------+
| [ Share WA ] [Copy Link] [QR] [Open App] |
| Powered by TurfHub · Andheri Turf Park   |
+------------------------------------------+
```

### 5.2 Clubhouse TV Live Screen (`/tv`, `1920×1080` / `3840×2160`)

```text
+------------------------------------------------------------------------------+
|  [Venue Brand] ANDHERI FLOODLIGHT ARENA · PITCH 1       ● LIVE   19:42 IST   |
+==============================================================================+
|                                                                              |
|   [AND] ANDHERI STRIKERS                   [BAN] BANDRA ROYALS               |
|         118 / 3                                   108 / 6                    |
|         7.2 / 10 overs                            (1st Innings)              |
|                                                                              |
|   CRR 16.09  ·  TARGET 142  ·  NEED 24 OFF 16 BALLS  ·  RRR 9.00             |
|   OVER 8:  [ 1 ]   [ 6 ]   [   ]   [   ]   [   ]   [   ]                     |
|                                                                              |
+==============================================================================+
|  ⚡ SIX! Arjun M. (48* off 20) — 52 run stand with Rohan S.                  |
+------------------------------------------------------------------------------+
|  Arjun M.* 48(20)  Rohan S. 26(15)   |   Vikram P. 1.2-0-21-1   |  📱 Scan QR |
+------------------------------------------------------------------------------+
```

### 5.3 Clubhouse TV Idle Screen (`/tv`, `1920×1080`)

```text
+------------------------------------------------------------------------------+
|  [Logo] ANDHERI FLOODLIGHT ARENA                      Fri, 19:15 IST  [☀️/🌙]|
+------------------------------------------------------------------------------+
|  TODAY ON PITCH 1 & 2              |  RECENT RESULTS                         |
|  19:30  Andheri XI vs Bandra FC    |  Cricket Box · Powai vs Dadar           |
|         Cricket · Court 1          |  Powai won by 14 runs                   |
|                                    |-----------------------------------------|
|  20:30  Lower Parel vs Colaba      |  BOOK THIS TURF                         |
|         Football 7s · Court 2      |  [ QR CODE ]  Scan to check live slots  |
|                                    |               & book on TurfHub          |
+------------------------------------------------------------------------------+
```

### 5.4 Broadcast Stream Overlay (`/overlay/[token]`, `1920×1080` Lower Third)

```text
  (Transparent upper canvas — live match camera feed fills viewport)




+------------------------------------------------------------------------+
| [Venue] | [AND] ANDHERI 118/3 (7.2) | vs [BAN] 108/6 | Need 24 off 16 |
+------------------------------------------------------------------------+
```

### 5.5 Player App Native Match Screen (`apps/player-app`, `412×915`)

```text
+------------------------------------+
| <-  Andheri Floodlight     [🔔] [↗]|
+====================================+
| [AND] Andheri    118/3 (7.2/10)    |
| [BAN] Bandra     108/6 (1st inn)   |
| Need 24 off 16 balls · RRR 9.00    |
| Over 8: [1] [6] [.]                |
+------------------------------------+
| ⚡ SIX! Arjun M. sends it over mid |
+------------------------------------+
| [Live] [Scorecard] [Timeline] [Tm] |
+------------------------------------+
| * Arjun M.   48 (20)  4×4  3×6     |
|   Rohan S.   26 (15)  2×4  1×6     |
|   Vikram P.  1.2-0-21-1            |
|------------------------------------|
| 7.2  6 runs — Arjun off Vikram     |
| 7.1  1 run  — Rohan off Vikram     |
+------------------------------------+
| Data saver: Off · Updated 2s ago   |
+------------------------------------+
```
