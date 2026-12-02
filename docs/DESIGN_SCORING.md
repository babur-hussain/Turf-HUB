# TurfHub Score Manager UI Design Spec (`docs/DESIGN_SCORING.md`)

> **Design Identity**: _Architectural Sideline Instrument_ — high-legibility scoreboard typography meets calm, tactile scoring hardware. Designed for counter staff and venue owners standing in midday glare or turf floodlights, holding a tablet or phone one-handed while players wait.

---

## 1. Studio Self-Critique: Replacing Generic "Sports App" Defaults

Before sketching a single component, we explicitly audited and rejected five generic dashboard and sports-app habits:

| Generic Default Rejected                                         | Why It Fails Under Sideline Pressure                                                                                                              | Architectural Choice We Replaced It With                                                                                                                                                                                                     |
| :--------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------ | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Neon gradients, dark glassmorphism & stadium glow cards**      | Washes out completely outdoors on a smartphone screen under midday sun; makes scores look like marketing banners rather than match authority.     | **Spend the boldness in ONE place**: the sticky live **Scoreboard Header** (crisp solid architectural surface + bold team colour rails + optional cricket **Over Strip**). Every surrounding panel stays calm (`bg-card` / `border-border`). |
| **Identical rounded cards for every metric**                     | Flattens visual hierarchy; the scorer cannot distinguish "where we are in the match" from "admin metadata" at a 0.3-second glance.                | **Strict functional zoning**: (1) Hero Scoreboard at top, (2) Engine-driven "What's Next" prompt strip, (3) Tactile Thumb-Zone Keypad (`>= 56px`), (4) Calm collapsible History/Stats panels.                                                |
| **Stock sports illustrations & decorative clip-art**             | Clutters 390px phone screens and pushes primary tap targets below the fold.                                                                       | **Hardware-inspired typographic precision**: `tabular-nums`, geometric team monogram badges + custom sport vector icons (`SportIcon`), subtle dot/pill indicators.                                                                           |
| **Tracked all-caps micro-labels & fade-up stagger on every row** | Slows rapid reading ("OVERALL RUN RATE" vs `Run rate`) and creates motion sickness when timeline events tick every 10 seconds under fast tapping. | **Sentence case, plain active copy**, zero decorative stagger/fade-up transitions. Only the **scoreboard numerals** and newest **over-strip ball dot** settle with a crisp `140ms` ease-out.                                                 |
| **Arrows on every link & tiny stacked icon buttons**             | Mis-taps during a sudden double-wicket over or fast badminton rally cost multiple undo repairs.                                                   | **Separated spatial grammar**: Primary scoring keys (`>= 56px`), secondary modifiers (`>= 44px`), and destructive/irreversible controls (`Undo`, `End Match`, `Abandon`) physically distanced with confirmation sticky bars.                 |

---

## 2. Ergonomics & Touch Target Spatial Rules

- **Primary Scoring Keypad (Thumb Zone)**: Minimum **56 × 56 px** (`min-h-[56px]`, `gap-2.5` or `10px`) placed in the bottom half of portrait viewports and right-hand ergonomic arc on tablet landscape (`>= 768px`).
- **Secondary Modifiers & Match Actions**: Minimum **44 × 44 px** (`min-h-[44px]`), grouped in a secondary strip/drawer cleanly separated by whitespace or a hairline border from the primary scoring grid.
- **Destructive / Risky Controls (`End Match`, `Abandon Match`, `Multi-Undo`, `Lease Takeover`)**: Never placed adjacent to a high-frequency scoring button (`0–6`, `Goal`, `Point`, `Raid`). Destructive actions sit in the top chrome or dedicated confirmation sheet requiring explicit hold/confirm (`>= 1` step barrier).
- **Double-Tap Prevention**: Tapping any primary scoring button locks that button group (`isPending` pulse) until the optimistic idempotent append settles or transitions to retry mode.

---

## 3. Data-Viz & Scoreboard Typography Scale

All live figures (`runs`, `wickets`, `overs`, `clock`, `sets`, `points`, `fouls`, `targets`) **must** set `font-variant-numeric: tabular-nums` (`tabular-nums`) so digits never jitter horizontally when incrementing.

| Role                                            | Token / Classes                     | Phone (`390px`)                                                                                       | Tablet / Desktop (`>= 768px`)     |
| :---------------------------------------------- | :---------------------------------- | :---------------------------------------------------------------------------------------------------- | :-------------------------------- |
| **Hero Score (`118/3`, `3 - 2`, `21`)**         | `.scoring-numeral-hero`             | `2.25rem` (`36px`) / `800` weight / leading `1.05`                                                    | `3.25rem` (`52px`) / `900` weight |
| **Live Clock (`14:22`)**                        | `.scoring-numeral-clock`            | `1.5rem` (`24px`) / `700` weight / mono-tabular                                                       | `2.25rem` (`36px`) / `800` weight |
| **Secondary Metrics (`CRR`, `Target`, `Sets`)** | `.scoring-numeral-meta`             | `0.875rem` (`14px`) / `600` weight                                                                    | `1rem` (`16px`) / `700` weight    |
| **Keypad Digit (`0`–`6`, `+1/+2/+3`)**          | `.scoring-key-label`                | `1.25rem` (`20px`) / `800` weight                                                                     | `1.5rem` (`24px`) / `800` weight  |
| **Devanagari Safety Rule (`[lang="hi"]`)**      | `[data-scoring-console][lang="hi"]` | Minimum `line-height: 1.55` on buttons & headers so _matras_ never clip inside `44px`/`56px` controls | Same (`1.55–1.65`)                |

---

## 4. Three Themes: Light, Dark, and **Sunlight Mode**

Scorers switch instantly between **Light**, **Dark**, and **Sunlight** via the console header toggle (persisted per device in `localStorage` under `turfhub_scoring_theme`).

| Token                         | Light Mode                                       | Dark Mode (Floodlights)                           | **Sunlight Mode (`[data-scoring-theme="sunlight"]`)**                                                                                                   |
| :---------------------------- | :----------------------------------------------- | :------------------------------------------------ | :------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Canvas / Card**             | `#F8FAFC` / `#FFFFFF`                            | `#090E1A` / `#111827`                             | `#FFFFFF` / `#FFFFFF` (zero grey haze)                                                                                                                  |
| **Foreground Text**           | `#0F172A` (`> 14:1`)                             | `#F8FAFC` (`> 15:1`)                              | **`#000000` pure black (`21:1` AAA)**                                                                                                                   |
| **Muted / Label Text**        | `#475569` (`>= 7:1`)                             | `#CBD5E1` (`>= 9:1`)                              | **`#1E293B` (`> 12:1` — zero subtle light-grey text)**                                                                                                  |
| **Borders & Keypad Dividers** | `1px solid #E2E8F0`                              | `1px solid #1E293B`                               | **`2px solid #0F172A` high-visibility physical outlines**                                                                                               |
| **Scoreboard Hero Surface**   | Deep Forest (`#14532D`) or Ink Slate (`#0F172A`) | Deep Pitch Slate (`#0B1220`) with `1px` crisp rim | **High-contrast White Ground (`#FFFFFF`) with `3px` black bottom rule and `#000000` numerals** (inverted crisp paper scoreboard — zero glare wash-out!) |
| **Type Boost**                | Base scale (`16px`)                              | Base scale (`16px`)                               | `+1` weight step & `+10%` secondary label size                                                                                                          |

---

## 5. Team Colour Handling & Guaranteed Contrast

Team colours (`team.colour`, e.g. `#15803D` Green vs `#D97706` Amber, or `#1D4ED8` Blue vs `#DC2626` Red) are normalized through `getTeamContrastToken(hex, theme)`:

1. Parses team hex color and computes relative WCAG 2.1 luminance against the active theme surface.
2. Enforces `>= 4.5:1` contrast for solid team pills (`bg + fg`) and `>= 3.0:1` for indicator bars/borders — automatically darkening overly pale yellows/cyans in Light/Sunlight modes or brightening overly dark navies in Dark mode.
3. **Colour is never the sole signal**: every team slot pairs its colour rail/swatch with a 2–3 character monospace team code (`ALP`, `KRM`), team name, and active icon (bat/ball, serve shuttle, possession arrow).

---

## 6. Motion, Haptics & Audio Policy

- **Animations**:
  - **Only** scoreboard figures (on delta change) and new over-strip ball pills run a `140ms cubic-bezier(0.22, 1, 0.36, 1)` subtle settle transition.
  - Zero bounce, zero card hover lift, zero entrance stagger on keypad or timeline rows, and **zero layout shift** (tabular numerals + fixed container widths).
  - `@media (prefers-reduced-motion: reduce)` collapses all durations to `0.01ms`.
- **Haptics & Sound**:
  - **Web Vibration**: `navigator.vibrate?.(12)` on committed/optimistic score tap; `navigator.vibrate?.([20, 40, 20])` on wicket/red card/`409`/`422` rule rejection (when supported on Android Chrome tablets/phones).
  - **Sound Feedback**: **Off by default** (`soundEnabled = false`). When toggled on by the scorer, plays a short `60ms` low-volume Web Audio click only (no spoken audio or intrusive fanfare on public turfs).

---

## 7. Copy Guidelines (English & Hindi)

- **Voice**: Plain, concrete, active voice, sentence case (`"Select next bowler"`, `"End half"`, `"Retry tap"`).
- **Consistent Verbs**:
  - `Add` / `Score` for points (`"Add 4 runs, boundary"`)
  - `Select` for pending choices (`"Select new batter"`, `"Select tackler"`)
  - `Undo` for single-step reversal; `Correct` for historical edits
  - `Claim` / `Take over` for scorer lease
- **Actionable Errors**: Always state _what happened_ + _what to do next_:
  - Bad: `"INVALID_TRANSITION (422)"`
  - Good: `"A new bowler must be selected before starting the next over."`
- **Bilingual Parity**: Every console string lives in `en.json` and `hi.json` (`check-i18n.ts`), with Hindi sport terms flagged for officiating review in [docs/I18N.md](./I18N.md) and [docs/CONTENT_TO_REVIEW.md](./CONTENT_TO_REVIEW.md).

---

## 8. ASCII Wireframes

### 8.1 Cricket Scoring Pad (Tablet Landscape — `1024×768`)

```text
+-----------------------------------------------------------------------------------+
| [<- Matches]  Box Cricket · Turf 1     [Depth: STANDARD] [Lease: You (18s)] [☀️/🌙/🔆] [EN|HI] |
+===================================================================================+
| [ALP] ALPHA XI             118 / 3   (6.4 / 8 ov)     CRR 17.70 · Target 142      |
| Chasing 142 · Need 24 runs off 8 balls · RRR 18.00    [⚠️ FREE HIT ACTIVE]        |
| This Over (7):  [ 1 ]  [ 4 ]  [ Wd ]  [ 0 ]  [ W ]  [ · ]                          |
+-----------------------------------------------------------------------------------+
| NEXT: Free Hit on next ball · Select bowler after 2 more legal balls              |
+-----------------------------------------+-----------------------------------------+
| ACTIVE ON CREASE                        | PRIMARY KEYPAD (min 56px targets)       |
|  * Arjun K.       44 (19)  4×4 2×6      |  +-------+  +-------+  +-------+  +---+ |
|    Rohan S.       28 (14)  3×4 1×6      |  |   0   |  |   1   |  |   2   |  | 3 | |
|  Bowling: Vikram P.  1.4-0-21-1         |  +-------+  +-------+  +-------+  +---+ |
|  [ Swap Strike ]                        |  +---------------+  +---------------+   |
|-----------------------------------------|  |  4 (Boundary) |  |  6 (Maximum)  |   |
| TIMELINE (newest first)                 |  +---------------+  +---------------+   |
|  #19  6.4  W  Vikram to Neha c Akash   |  EXTRAS & WICKET (44px+ row)            |
|  #18  6.3  0  Vikram to Neha dot        |  [ Wide ] [ No-Ball ] [ Bye ] [ Leg-Bye ]|
|  #17  6.2  Wd Wide ball (+1)            |  [ WICKET! ]         [ Extras / Sub ... ]|
|                                         +-----------------------------------------+
|                                         | [ ↩ Undo #19 ]         [ Pause | End ▾ ] |
+-----------------------------------------+-----------------------------------------+
```

### 8.2 Football Pad With Running Clock (`768×1024` / Phone)

```text
+-------------------------------------------------------+
| [<- Matches] Football 5s · Court B [Lease: You] [🔆]  |
+=======================================================+
| [KRM] KORAMANGALA     3  -  2     INDIRANAGAR [IND]   |
|        ⏱ 14:22 / 20:00   ·  1st Half  (+2' added)     |
+-------------------------------------------------------+
| [ Pause Clock ]   [ +1m Stoppage ]   [ End Half ]     |
+-------------------------------------------------------+
|  +-----------------------+  +-----------------------+ |
|  |   ⚽ GOAL KORAMANGALA |  |   ⚽ GOAL INDIRANAGAR | |
|  |        (56px+)        |  |        (56px+)        | |
|  +-----------------------+  +-----------------------+ |
|  [ 🟨 Yellow Card ]  [ 🟥 Red Card ]  [ 🔁 Sub ]      |
|  [ ⚠️ Foul KRM (2) ]  [ ⚠️ Foul IND (1) ]             |
+-------------------------------------------------------+
| TIMELINE                                              |
|  14'  ⚽ Goal — Kabir Verma (assist Rohan Das)         |
|  11'  🟨 Yellow — Karan Gill (IND)                    |
+-------------------------------------------------------+
| [ ↩ Undo Last ]                        [ End Match ▾ ]|
+-------------------------------------------------------+
```

### 8.3 Badminton / Racket & Net Pad

```text
+-------------------------------------------------------+
| Badminton Singles · Court 3 · Best of 3   [⚡ QUICK]  |
+=======================================================+
|  ● [ALP] Alpha         21  14  |  Sets: 1             |
|    [BET] Beta          18  12  |  Sets: 0             |
|  Server: Alpha (Right/Even) · Change ends at 11       |
+-------------------------------------------------------+
|  +-----------------------+  +-----------------------+ |
|  |     +1 POINT ALP      |  |     +1 POINT BET      | |
|  |     (Hero 96px)       |  |     (Hero 96px)       | |
|  +-----------------------+  +-----------------------+ |
|  Optional Tag: [ Smash ] [ Ace ] [ Error ] [ Fault ]  |
|  [ Swap Server ]   [ Timeout ALP ]   [ Timeout BET ]  |
+-------------------------------------------------------+
| [ ↩ Undo Point ]                  [ Walkover / End ▾ ]|
+-------------------------------------------------------+
```

### 8.4 Kabaddi Pad (Visual Mat + Derived All-Out)

```text
+-------------------------------------------------------+
| Pro Kabaddi · Mat 1   ⏱ 12:40 · Half 1   [STANDARD]  |
+=======================================================+
| [PUN] PUNERI  19 (On Mat: 3/7 ⚠️Super Tackle)        |
| [MUM] U MUMBA 14 (On Mat: 6/7 🎯Bonus Active)         |
| Do-or-Die: PUN [●●○] (Armed!)   MUM [●○○]             |
+-------------------------------------------------------+
| RAID TEAM:  ( PUN Raiding )   ( MUM Raiding )         |
|  +----------+  +----------+  +----------+             |
|  | TOUCH +1 |  | BONUS +1 |  | TACKLED  |  (56px+)    |
|  +----------+  +----------+  +----------+             |
|  [ Empty Raid ] [ All-Out Auto-Derived on 0 ]         |
|  [ Green ] [ Yellow 2m ] [ Red ] [ Tech Point +1 ]    |
+-------------------------------------------------------+
```

### 8.5 Setup Wizard (Grouped Steps & Schema Form)

```text
+---------------------------------------------------------------+
| New Match Setup                                 [Cancel]      |
| (1) Sport -> [2 Depth & Rules] -> (3) Teams -> (4) Visibility |
+---------------------------------------------------------------+
| SCORING DEPTH                                                 |
| [● QUICK ] Team totals only · fastest taps                    |
| [○ STANDARD ] Key scorers, wickets & cards                    |
| [○ DETAILED ] Full stats, assists, fielders & shot types      |
+---------------------------------------------------------------+
| MATCH RULES (generated from frozen pack configSchema)         |
| Rules Summary: 8 overs · 8 players · Free Hit · Last man out  |
|  Overs per innings: [  8  ]    Balls per over: [ 6 ]          |
|  [x] Free Hit on No-Ball      [ ] Box Cricket (-5 runs)       |
+---------------------------------------------------------------+
| [ <- Back ]                              [ Continue: Teams ->]|
+---------------------------------------------------------------+
```

### 8.6 Match List (`/owner/matches`)

```text
+-------------------------------------------------------------------+
| Matches                         [ Today's Bookings ] [ + New Match]|
| Tabs: [ Live (2) ]  [ Scheduled (3) ]  [ Completed (18) ]         |
| Filters: [ All Venues ▾ ] [ All Sports ▾ ] [ Today ▾ ]            |
+-------------------------------------------------------------------+
| TODAY'S BOOKINGS READY TO SCORE                                   |
|  8:00–9:00 PM · Pitch 1 (Cricket) · Booked by Rohan  [Start ->]   |
+-------------------------------------------------------------------+
| LIVE MATCHES                                                      |
| +-------------------------------+ +-----------------------------+ |
| | 🏏 CRICKET · LIVE · Pitch 1   | | ⚽ FOOTBALL · LIVE · Court B| |
| | ALP 118/3 (6.4 ov) vs BET 141 | | KRM  3 - 2  IND   (14:22)   | |
| | Being scored by Ravi          | | Being scored by Ananya      | |
| |            [ Resume Scoring ] | |          [ Resume Scoring ] | |
| +-------------------------------+ +-----------------------------+ |
+-------------------------------------------------------------------+
```
