# TurfHub Player Profile & Personal Scorebook Design System (`docs/DESIGN_PROFILE.md`)

> **Design Identity**: _Personal Scorebook, Not Social Feed_ — a player's own sporting story from local turfs, kept cleanly for years. Built to feel calm, factual, legible to kids and parents alike, and crisp across Android/iOS (`apps/player-app`) and Web (`apps/web`).

---

## 1. Studio Self-Critique: Replacing Fitness & Social-App Defaults

| Generic Social / Fitness Default Rejected                         | Why It Hurts Turf Players & Families                                                                               | Deliberate S5 Choice                                                                                                                                                                                                                       |
| :---------------------------------------------------------------- | :----------------------------------------------------------------------------------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Neon mesh gradients & glowing trophy cabinets**                 | Cheapens real turf achievements; noisy dark/light switching; creates competitive status anxiety for young players. | **Spend boldness in ONE place**: the **Profile Header Hero Numbers** and the **Performance / Match Share Card**. Every list row, filter bar, achievement cell, and setting uses flat `card` / `border-border` discipline.                  |
| **Gamified streak flames, XP rings & forced friend leaderboards** | Pressures casual weekend players and minors into chasing attendance streaks.                                       | **Zero pressure mechanics**: factual _Current form_ strip (`W W L W`), clear `"Based on N of M matches"` coverage footnotes, no public leaderboards by default (`scoring.leaderboards` flag OFF; explicit adult opt-in only).              |
| **Identical rounded cards for every stat & badge**                | Stat density collapses into vertical scroll fatigue across mobile screens.                                         | Structured **Scorebook Tabular Grid**: hairline `1px` cell dividers, right-aligned `tabular-nums`, plain two-line stat explanation (`"Batting average: runs per dismissal"`).                                                              |
| **All-caps tracked eyebrows (`CAREER STATS`)**                    | Slows rapid scanning and clips Devanagari _matras_ on Hindi locales.                                               | **Sentence case everywhere** (`"My game"`, `"Based on 14 of 17 matches"`, `"Claim your spot"`), `lineHeight >= 1.65` in Hindi (`[lang="hi"]` / `Text` component multiplier), flexible wrapping containers at font scale `1.5x` and `2.0x`. |
| **Clip-art cups, cartoon cricketers & star confetti**             | Looks childish on shared WhatsApp/Instagram statuses and wastes canvas height.                                     | **Quiet typographic milestone markers**: hairline icon + date + venue + 1-line qualifying performance linking directly to the match.                                                                                                       |
| **Floating-point or hand-faked averages**                         | Displays misleading career averages across mixed `QUICK` / `STANDARD` / `DETAILED` turf games.                     | Honest **`availableAtDepth` coverage badges**: `"Based on 14 of 17 matches"` displayed beside ratios so players see exact sample sizes.                                                                                                    |

---

## 2. Typographic Hierarchy & Font Scaling (`1.0x`, `1.5x`, `2.0x`)

All dynamic stats, overs, minutes, goals, dates, and win counts use `tabular-nums` (`fontVariant: ['tabular-nums']` on React Native; `.scoring-tabular` on Web).

| Role                                | Mobile (`1.0x` pt)                            | Scaled `1.5x` Behavior                                                        | Weight        | Usage                                                                           |
| :---------------------------------- | :-------------------------------------------- | :---------------------------------------------------------------------------- | :------------ | :------------------------------------------------------------------------------ |
| **Hero Career Numeral**             | `36` (`lh 42` EN / `58` HI)                   | Scales cleanly up to `54`; container wraps horizontally before overflowing    | `800`         | Primary career stat per active sport tab (`482 runs`, `24 goals`, `19 matches`) |
| **Share Card Score / Stat Display** | `72–96px` on `1080px` canvas                  | Fixed-canvas safe grid (`Inter` + `Noto Sans Devanagari`)                     | `900`         | Big stat centerpiece & team score headline on `1080x1080` and `1080x1920`       |
| **Section Title**                   | `20` (`lh 26` EN / `33` HI)                   | `flexShrink: 1`, multi-line allowed (`numberOfLines={0}`)                     | `700`         | Sport header, History filter sheet, Privacy section headers                     |
| **Stat Grid Value**                 | `22` (`lh 28` EN / `36` HI)                   | Grid reflows from 2-column -> 1-column automatically when `fontScale >= 1.35` | `700`         | Batting average, strike rate, goals/match, tackles/raid success                 |
| **Stat Label + Plain Meaning**      | `14` / `12`                                   | Never clipped (`minHeight` rows, no `height` lock)                            | `600` / `400` | `"Batting average"` + `"Runs scored per dismissal"`                             |
| **Form Pill (`W`/`L`/`D`/`N`)**     | `13` (pill `minHeight 28px`, `minWidth 28px`) | Wraps onto second row cleanly (`flexWrap: 'wrap'`)                            | `700`         | Last 5–10 matches (`W` Forest Green, `L` muted slate/border, `D` amber)         |

### Devanagari Compliance Rule

- Web (`globals.css`): `[lang='hi'] { line-height: 1.65 }` + `Noto Sans Devanagari`.
- Mobile (`packages/mobile-core/src/ui/Text.tsx` & custom views): enforces explicit `lineHeightMultiplier` (`>= 1.6` for Devanagari strings) and avoids tight fixed-height chips or `textTransform: 'uppercase'`.

---

## 3. Sport-Specific Stat Layouts & Achievements

### Sport Tab Priority Stats (with Plain Explanations)

| Sport Tab               | Hero Callout                      | Primary Stat Grid                                                                                                                      | Personal Bests                                      |
| :---------------------- | :-------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------- | :-------------------------------------------------- |
| **Cricket**             | Runs · Matches · Wickets          | Batting avg (_runs per dismissal_), Strike rate (_runs per 100 balls_), Economy (_runs per over_), 50s/100s, Catches (_detailed only_) | Highest score (`68* off 31`), Best bowling (`4/14`) |
| **Football**            | Goals · Assists · Clean sheets    | Goals/match, Assists, Minutes played (_detailed_), Cards, Wins                                                                         | Most goals in a match (`3 goals`)                   |
| **Badminton / Racket**  | Matches Won · Win Rate · Sets Won | Sets won, Aces/Winners (_standard+_), Unforced errors                                                                                  | Best comeback win (`21-19 decider`)                 |
| **Kabaddi**             | Raid Pts · Tackle Pts · Matches   | Super raids, Super tackles, All-outs forced, Green/Yellow cards                                                                        | Best raid haul (`11 raid pts`)                      |
| **Basketball / Hockey** | Points / Goals · Matches · Wins   | Assists, 3-pointers / PC goals, Rebounds/Steals (_detailed_)                                                                           | Single-match high (`24 pts`)                        |

### Achievements: Quiet & Factual

- Rendered in a calm 2-column grid (1-column at `1.5x` font scale) with crisp `1px` `border-border` framing, muted monochrome sport/milestone glyph, concise label (`"First fifty"`, `"Played at 3 turfs"`), qualifying match date + venue (`"12 Nov · Apex Arena"`), and tap-through to that exact match. Zero confetti, zero locked-gray "Buy/Grind more!" bait.

---

## 4. Share Card Contrast & Format Rules (`1080x1080` & `1080x1920`)

Share cards are generated server-side cleanly (`satori` + `@resvg/resvg-js` with embedded `Inter` and `Noto Sans Devanagari`) and previewed locally before sharing.

1. **Formats**:
   - **`square` (`1080×1080`)**: WhatsApp groups, X, Community feed.
   - **`story` (`1080×1920`)**: Instagram/WhatsApp Status (`safe zone >= 140px` top and `>= 180px` bottom for OS UI chrome).
2. **Team Colour Handling & Guaranteed Contrast**:
   - Each team accent derives from `getTeamContrastToken(hex, theme)`: light cards clamp background surface to calm chalk `#F8FAFC` / dark floodlight `#09111F`, placing team colours strictly as **high-contrast accent strips + monogram chips** checked to `>= 4.5:1` for text (`#FFFFFF` or `#090E1A` ink selected dynamically via WCAG luminance). Arbitrary bright yellow/cyan team hexes can never wash out score numbers.
3. **Player Pre-Share Privacy Controls & Minor Enforcement**:
   - Before invoking native Share / Download, player can toggle **Hide venue name** (city only) and **Initials only** (`Arjun K.`).
   - If `isMinor === true`: full name is server-locked to **First name + Initial**, no handle/city leak beyond card scope, and phone numbers/booking codes never appear anywhere on any card.

---

## 5. ASCII Wireframes

### 5.1 Player Profile — "My game" (`apps/player-app` / `390px` Phone)

```text
+--------------------------------------------------+
| My game                             [EN|HI] [⚙]  |
+==================================================+
|  [AK]  Arjun Kulkarni          Verified · 2 yrs  |
|        @arjunk · Bengaluru     [ Share profile ] |
+--------------------------------------------------+
| [ Cricket ]  [ Football ]  [ Badminton ]         |
+==================================================+
| CRICKET CAREER                                   |
|  482 runs          17 matches        12 won      |
|  Avg 34.42 · SR 148.3  (Based on 14 of 17 games) |
|  Recent form:  [W] [W] [L] [W] [W]               |
+--------------------------------------------------+
| Batting & bowling breakdown                      |
|  Highest score     68*  -> Apex Arena (14 Nov)   |
|  Best bowling     4/14  -> Kicks Turf (02 Nov)   |
|  Economy          7.40  Runs per over (11 games) |
|  Catches             5  Detailed depth (8 games) |
+--------------------------------------------------+
| Milestones (factual)                             |
|  [50] First fifty        14 Nov · Apex Arena     |
|  [3V] Played at 3 turfs  02 Nov · Kicks Turf     |
+--------------------------------------------------+
| [ View full match history -> ]                   |
| Protect your history: Link Google sign-in        |
+--------------------------------------------------+
```

### 5.2 Match History & History Match Detail (`390px` Phone)

```text
+--------------------------------------------------+
| <- Match history                  [ Filter v ]   |
| [All sports] [Verified] [2026]                   |
+--------------------------------------------------+
| [WIN]  Cricket · 8 ov · Verified at venue        |
|        Alpha XI 118/3 vs Beta Warriors 114/6     |
|        Your scorebook: 44* (19) · 1/18 (2 ov)    |
|        Apex Sports Arena · 14 Nov 2026           |
+--------------------------------------------------+
| [LOSS] Football · 5v5 · Unlinked guest claim     |
|        Strikers 2 – 3 Rovers                     |
|        Your scorebook: 1 goal · 1 assist · 40m   |
+--------------------------------------------------+

Detail View Footer Actions:
[ Share performance card ] [ Hide match ] [ Report mistake ]
```

### 5.3 Claim Sheet (`apps/player-app` Modal / `/claim/[code]` Web)

```text
+--------------------------------------------------+
| Claim your spot in this match               [X]  |
+--------------------------------------------------+
| Cricket · Box 8 ov · Apex Sports Arena           |
| Alpha XI (118/3) vs Beta Warriors (114/6)        |
| 14 Nov 2026 · 19:30 IST                          |
|--------------------------------------------------|
| Spot reserved on sheet:                          |
|   Arjun K.  (Alpha XI)                           |
|                                                  |
| ℹ Adding this match saves it to your personal    |
|   scorebook. Only you can claim your own spots.  |
|                                                  |
| [✓ Confirm & add to my game]                     |
| [ Not me — decline spot ]                        |
+--------------------------------------------------+
```

### 5.4 Share Cards (`1080×1080` Square & `1080×1920` Story)

```text
1080x1080 Square Performance Card:
+----------------------------------------+
| [Team Colour Bar]   TURFHUB SCOREBOOK  |
| Cricket · Apex Arena, Bengaluru        |
|                                        |
|  Arjun Kulkarni                        |
|  44* (19 balls)  ·  SR 231.5           |
|  + 1/18 (2.0 overs)                    |
|                                        |
|----------------------------------------|
| Alpha XI 118/3 beat Beta 114/6 by 4    |
| Verified at venue  ·  14 Nov 2026      |
+----------------------------------------+

1080x1920 Story adds clean top/bottom 160px safe margins +
key ball/goal highlights block & match scorecard summary band.
```

### 5.5 Privacy Settings Screen (`apps/player-app` & `/me/profile`)

```text
+--------------------------------------------------+
| <- Profile & privacy                             |
+--------------------------------------------------+
| WHO CAN SEE YOUR PROFILE                         |
|  (•) Private — Only you                          |
|  ( ) Link only — Anyone with your private link   |
|  ( ) Public — Searchable by @handle              |
|                                                  |
| HANDLE & DISPLAY                                 |
|  @arjunk   (2 changes allowed every 90 days)     |
|  Name on shared cards: [Full name v]             |
|  Secret link: [ Copy link ]  [ Rotate link ]     |
|--------------------------------------------------|
| WHAT OTHERS SEE                                  |
|  Sports & stats                    [ ON ]        |
|  Milestones                        [ ON ]        |
|  Turfs played at                   [ ON ]        |
|  Performance share cards           [ ON ]        |
|  Venue leaderboards (adults only)  [ OFF ]       |
|--------------------------------------------------|
| SAFETY & ACCOUNT                                 |
|  Minor account protection          [ Info / Set ]|
|  Hide all matches from profile     [ Action ]    |
|  Export my data (JSON)             [ Export ]    |
|  Delete account & anonymise        [ Delete ]    |
+--------------------------------------------------+
```
