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
- **Owner Scoring Console UI Copy (`apps/web/src/components/scoring/*`)**:
  - S3 Owner Scoring Console launched in English first (`lang="en"`). Before translating S3 console labels to Hindi (`hi`), review domain terms: `Lease / Takeover` (`स्कोरर नियंत्रण / टेकओवर`), `Void & Replace` (`त्रुटि सुधार / इवेंट रद्द`), `Claim Code` (`खिलाड़ी क्लेम कोड`), `Super Tackle` (`सुपर टैकल`), and `Do-or-Die Raid` (`करो या मरो रेड`).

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

## 3. S4 Spectator UI, Broadcast Banners & Notification Headlines

- **Spectator Live Copy & Highlights (`apps/web/src/components/live/LiveGateCopy.ts`)**: Review Hindi broadcast phrasing such as `"सुपर ओवर"`, `"फ़्री हिट सक्रिय"`, `"डेटा सेवर"`, and milestone banner labels (`"छक्का!"`, `"चौका!"`, `"विकेट!"`, `"ऑल आउट!"`, `"सेट जीता!"`).
- **Push Notification Headlines (`apps/api/src/modules/notifications/listeners/scoring.listener.ts`)**: Review concise push copy in Hindi (`"विकेट! बल्लेबाज़ आउट"`, `"अर्धशतक! 50 रन पूरे"`, `"शतक! 100 रन पूरे"`, `"हैट-ट्रिक! लगातार तीन विकेट"`, `"थ्री-पॉइंटर!"`, `"मैच पॉइंट!"`).
- **Owner & Venue Launch Content Sign-Off**:
  - Confirm WhatsApp preview card copy & TurfHub footer attribution on shared `/m/[token]` and OpenGraph `/m/[token]/opengraph-image` cards.
  - Confirm Clubhouse TV Idle board instructions (`Scan to book a court`, `Upcoming venue schedule`, `Powered by TurfHub`).
  - Confirm Player App `Follow Match` notification opt-in prompt and push channel description (`Live Scores & Milestones`).
