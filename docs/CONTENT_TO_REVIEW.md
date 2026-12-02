# TurfHub Scoring Content & Rules Requiring Expert Review

This file lists sports rules interpretations and Hindi (`hi.json`) commentary/terminology flagged for domain-expert sign-off before production launch.

## 1. Hindi Terminology & Commentary Review (`packages/scoring-engine/messages/hi.json`)

The following strings use domain-specific sports idioms in Hindi (`hi`) that should be checked with bilingual cricket/kabaddi/hockey officials for natural turf-audience tone:

- **Cricket (`scoring.stats.cricket.*`, `scoring.timeline.cricket.*`)**:
  - `economy` -> `"इकोनॉमी"` (vs transliterated `"इकॉनमी दर"`)
  - `maidens` -> `"मेडन ओवर"`
  - `retiredHurt` -> `"{batterId} रिटायर्ड हर्ट"`
  - `boundary` -> `"{overBall}: चौका/छक्का! {runsOffBat} रन"`
- **Kabaddi (`scoring.kabaddi.*`, `scoring.stats.kabaddi.*`, `scoring.timeline.kabaddi.*`)**:
  - `allOut` -> `"ऑल-आउट"` / `superTackle` -> `"सुपर टैकल"` / `superRaid` -> `"सुपर रेड"` (transliterated broadcast Hindi used in Star Sports PKL vs pure Sanskritized Hindi `"लोना"` / `"सुपर पकड़"` — PKL broadcast Hindi is recommended for players).
  - `emptyRaidLimit` -> `"डू-ऑर-डाई से पहले खाली रेड"` (`"करो या मरो रेड"` vs `"डू-ऑर-डाई"`).
- **Hockey & Basketball**:
  - `penaltyCornerGoals` / `penaltyStrokeGoals` -> `"PC गोल"` / `"PS गोल"` (abbreviated for compact mobile scoreboard labels).
  - `greenCardSuspensionMinutes` -> `"ग्रीन कार्ड निलंबन (मिनट)"`.
- **Volleyball & Racket Sports**:
  - `libero` -> `"लिबेरो"` / `sideout` -> `"साइड-आउट"` / `unforcedErrors` -> `"अप्रत्याशित त्रुटियां"`.
- **Custom Sports (`sports.customPoints.variants.*`)**:
  - `tugOfWar` -> `"रस्साकशी / टग ऑफ वॉर (बेस्ट ऑफ 3)"`
  - `khoKho` -> `"खो-खो (KKFI नियम)"`

## 2. Edge-Case Rule Decisions Flagged for Officiating Sign-Off

1. **Kabaddi (`KABADDI`)**:
   - **Pro (`pro`) vs Amateur (`amateur`) Empty-Raid Reset at Halftime**: `pro` carries empty-raid counts across halftime (`emptyRaidCountResetOnHalf: false`), whereas `amateur` resets them at halftime (`true`).
   - **Super Tackle Revival Count**: Per PKL/AKFI rules, a Super Tackle awards `2` points (`1 + 1 bonus`) to the scoreboard but revives **only 1** defending player from the FIFO `outQueue`.
   - **Yellow Card + All-Out Interaction**: A Yellow-suspended player (2m temporary suspension) is NOT revived early when their team suffers an All-Out; they remain off-mat until the 2-minute active match clock expires.
2. **Basketball (`BASKETBALL`)**:
   - **FIBA 3x3 Overtime**: Untimed sudden-death first team to score **+2 points** (`overtimeTargetDelta: 2`) wins immediately; **5v5** carries 4th-quarter team fouls into all OT periods (`overtimeTeamFoulsCarryOver: true`).
3. **Hockey (`HOCKEY`)**:
   - **Outdoor (`field`) vs Indoor (`indoor_5s`) Green Card Duration**: Outdoor uses `2`-minute temporary suspension; `indoor_5s` uses `1`-minute temporary suspension per FIH Indoor/Hockey5s regulations.
4. **Kho Kho Preset (`CUSTOM_POINTS:kho_kho`)**:
   - Models KKFI senior structure as `4` × 9-minute countdown turns (2 innings × 2 turns) with `1` point per defender put out (`touch`, `pole_dive`, `technical`) and `EXTRA_PERIOD` tiebreak (minimum-chase proxy); does not track individual sitting-block squares or turn-by-turn chasing-order violations.
