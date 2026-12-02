# TurfHub Sport Rules Reference (`docs/SPORT_RULES.md`)

All sport rule packs live in `packages/scoring-engine/src/packs/` as pure, deterministic TypeScript libraries validated by golden fixture tests and property-based fuzz tests. Each pack stores its frozen configuration (`ruleset.config`) on match creation so rule updates never mutate historical replay.

References reviewed prior to implementation:

- **Cricket**: MCC Laws of Cricket + ICC White-Ball Playing Conditions + Indian turf/box-cricket house variations.
- **Football / Goal Sports**: IFAB Laws of the Game + FIFA Futsal Laws.
- **Badminton**: BWF Laws of Badminton.
- **Table Tennis**: ITTF Laws of Table Tennis.
- **Pickleball**: USA Pickleball Official Rulebook.
- **Tennis & Padel**: ITF Rules of Tennis & FIP Laws of Padel.
- **Volleyball**: FIVB Official Volleyball Rules.

---

## 1. Cricket (`cricketPack`, `sportId: 'CRICKET'`)

### 1.1 Official Laws Implemented

- **Legal vs. Extra Deliveries**:
  - `BALL`: Legal delivery increments `legalBalls` and counts toward batter balls faced (except wides).
  - **Wides** (`extras.type === 'wide'`): Does not count as a legal ball; awards `wideRuns` (default `1`) + any additional running extras; cannot score `runsOffBat`; striker changes on odd completed physical runs; dismissible via **stumped**, **runout**, or **hitwicket** (obstructing/handled cases supported via standard dismissal event).
  - **No-Balls** (`extras.type === 'noball'`): Does not count as a legal ball; awards `noBallRuns` (default `1`) + batter runs off the bat or bye/legbye `subType` runs; triggers **Free Hit** on the next legal delivery when `freeHitOnNoBall: true` (default).
  - **Free Hit Carry-Over**: Wide or no-ball bowled on a Free Hit keeps `freeHitActive = true` for the next legal ball; dismissals on a Free Hit are restricted to **runout**, **obstructing**, **hit_ball_twice**, etc. (bowled/caught/lbw/stumped blocked by validator).
  - **Byes & Leg Byes**: Legal delivery increments `legalBalls` and rotates strike on odd runs without crediting batter runs.
  - **Over Completion & Strike Rotation**: Rotating batters on odd physical runs and swapping ends on over completion (unless innings/all-out ends); bowler cannot bowl consecutive overs when `playersPerSide >= 2`; enforced `maxOversPerBowler`.
  - **Dismissals & Fall of Wickets**: Tracks batting card (runs, balls, 4s, 6s, strike rate, dismissal string), bowling figures (`overs.balls`, maidens, runs conceded, wickets, economy), extras breakdown, partnerships, fall of wickets, run rate, required run rate, target, and exact winning margin (`won by X runs` / `won by Y wickets (Z balls left)`).
  - **Ties & Super Over**: Automatic Super Over eligibility (`superOverEnabled`, configurable `maxSuperOvers`).

### 1.2 Configurable House Rules (Box / Turf Cricket)

- `oversPerInnings` (default `6`, configurable 1–50).
- `playersPerSide` (default `8`, supports 4–11).
- `ballsPerOver` (default `6`, configurable 4–8).
- `lastManStanding` (default `true` for box cricket): When only one batter remains not out (`wickets === playersPerSide - 1`), that batter continues batting solo on strike without a non-striker (`strikeRotation` auto-keeps striker on strike at end of over in LMS mode).
- `retireAtRuns` (nullable number): Optional batter auto-retire threshold for box cricket.
- `wicketPenaltyRuns` & `allowNegativeTeamScore` (default `0` penalty; default `allowNegativeTeamScore: false` clamping score at `0`).

### 1.3 Intentionally Excluded Rules (Not Supported in S1)

- Duckworth-Lewis-Stern (**DLS**) rain-interrupted par calculations.
- Multi-day / Test Cricket declarations, follow-on, new-ball timing.
- Wagon wheel coordinates / pitch-map ball tracking geometry.

---

## 2. Football & Goal Sports (`footballPack`, `sportId: 'FOOTBALL'`)

Implemented via reusable `createGoalSportPack` (`packages/scoring-engine/src/packs/goal-sport/`), ready to host Hockey and Handball in future releases.

### 2.1 Official Laws Implemented

- **Server-Authoritative Match Clock**: Derived purely from timestamp deltas between `PERIOD_STARTED`, `CLOCK_PAUSED`, `CLOCK_RESUMED`, `STOPPAGE_ADDED`, and `PERIOD_ENDED`, evaluated against reference time (`asOf`).
  - `RUNNING` mode (11-a-side, 7-a-side, 5-a-side default): Clock advances continuously through stoppage additions.
  - `STOPPED` mode (Futsal preset): Clock pauses during `CLOCK_PAUSED`..`CLOCK_RESUMED` intervals to track pure active court time.
- **Goals & Own Goals**: `regular`, `penalty`, `freekick`, `owngoal` (credits opposing team score safely and tracks individual scorer/assist stats; prevents expellees from scoring).
- **Disciplinary Cards**: `YELLOW`, `RED`, and automatic `SECOND_YELLOW` -> `SECOND_YELLOW_RED` expulsion; expelled players cannot score or substitute back onto the pitch.
- **Substitutions**: Tracks starter vs. bench minutes played and enforces max substitutions (or unlimited `rollingSubs` for 5-a-side / Futsal).
- **Extra Time & Penalty Shootout**: Supports configurable Extra Time periods (`extraTimeEnabled`) followed by IFAB ABAB shootout rounds (`PENALTY_SHOOTOUT_STARTED`, `PENALTY_SHOOTOUT_KICK`) with early mathematical win detection and sudden death past round 5.
- **Futsal Accumulated Fouls**: Tracks per-period team foul counts (`foulPenaltyThreshold: 5` on `futsal` preset).

### 2.2 Configurable Presets

- `11-a-side`: 2 × 45 min, `RUNNING` clock, 5 max subs, ET/penalties off by default (configurable).
- `7-a-side`: 2 × 25 min, `RUNNING` clock, rolling subs.
- `5-a-side`: 2 × 20 min, `RUNNING` clock, rolling subs.
- `futsal`: 2 × 20 min, `STOPPED` clock, rolling subs, accumulated foul tracking (`5` fouls/period).

### 2.3 Intentionally Excluded Rules

- 2-minute temporary numerical disadvantage timers after a red card in Futsal (expulsion is tracked, timed replacement reentry is not enforced automatically).
- VAR check workflows and xG analytics.

---

## 3. Racket & Net Sports (`family: 'racket_net'`)

Implemented via unified parameterized engine (`packages/scoring-engine/src/packs/racket-net/racket-net.pack.ts`).

| Pack (`sportId`)                  | Official Rules Implemented                                                                                                                                                                                                                | Configurable House Rules                                                                   | Excluded in S1                                                         |
| :-------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :----------------------------------------------------------------------------------------- | :--------------------------------------------------------------------- |
| **Badminton** (`BADMINTON`)       | BWF rally scoring to 21, win by 2, golden-cap at 30, Best-of-3 sets, interval at 11 pts & deciding-set side switch, singles & doubles right/left court parity server tracking                                                             | `pointsToWinSet` (11/15/21), `bestOfSets` (1/3/5), `setCapPoints` (default 30 or null)     | Service-fault sub-types, hawk-eye challenge limits                     |
| **Table Tennis** (`TABLE_TENNIS`) | ITTF 11-point games, win by 2, serve alternation every 2 points, deuce (`>= 10-10`) alternation every 1 point, Best-of-5/7                                                                                                                | `pointsToWinSet`, `serveBlockSize`, `deuceServeBlockSize`, `bestOfSets`                    | Doubles receiving order swaps on expedited play (expedite system)      |
| **Pickleball** (`PICKLEBALL`)     | **Traditional Side-Out (`SIDEOUT`)**: Only serving team scores; `0-0-2` doubles match start (`serverNumber: 2`); serve moves server 1 -> 2 -> opponent side-out.<br>**Rally (`RALLY`)**: Point on every rally, parity server tracking.    | Games to 11/15/21, win by 2, Best-of-1/3, optional `rallyFreezeAtGamePoint`                | Non-volley zone ("kitchen") infraction sub-codes                       |
| **Tennis** (`TENNIS`)             | ITF point progression (`0`, `15`, `30`, `40`, `DEUCE`, `AD`), games to 6, win by 2 games, 7-pt tiebreak at 6-6 (serve rotation: 1st point then every 2 pts), Best-of-3/5, option for deciding-set 10-pt Match Tiebreak (`MATCH_TIEBREAK`) | `deuceMode` (`ADVANTAGE` \| `GOLDEN_POINT`), short sets (`gamesPerSet: 4`), `finalSetMode` | Line-call challenge counts                                             |
| **Padel** (`PADEL`)               | FIP scoring with default **`GOLDEN_POINT`** at 40-40, sets to 6, 7-pt tiebreak at 6-6, Best-of-3, doubles mandatory format                                                                                                                | `deuceMode`: `GOLDEN_POINT` (default), `ADVANTAGE`, or Premier Padel `STAR_POINT`          | Wall/mesh out-of-bounds classifications                                |
| **Volleyball** (`VOLLEYBALL`)     | FIVB rally scoring, sets to 25 (win by 2), deciding set to 15 (win by 2), Best-of-3/5, set side-switches & 8-pt deciding-set court switch advisory                                                                                        | Configurable `setCapPoints` (default uncapped `null`), Best-of-3/5, `timeoutsPerSet`       | Positional rotational-order overlap fault validation & Libero tracking |

---

## 4. Basketball (`sportId: 'BASKETBALL'`, `family: 'team_points'`)

Implemented against **FIBA Official Basketball Rules (5v5)** and **FIBA 3x3 Official Rules**.

### 4.1 Variants & Scoring Rules

- **`fiba_5v5`** (default): 4 × 10 min quarters (`STOPPED` clock), 5-min OTs, shot values `[1 (FT), 2 (TWO), 3 (THREE)]`.
  - **Team Foul Bonus**: 5th+ non-offensive foul per quarter triggers bonus (`inBonus: true`). Per FIBA Art. 41, Q4 team fouls carry forward into all Overtime periods (`overtimeTeamFoulsCarryOver: true`).
  - **Disqualifications**: 5 personal fouls OR 2 disqualifying fouls (any combination of Technical / Unsportsmanlike / Flagrant: 2T, 2U, or 1T+1U) disqualifies the player from scoring, fouling, or returning to court.
  - **Offensive Fouls**: Tracked on player's personal foul total (`fouls += 1`), excluded from team foul penalty bonus count.
- **`fiba_3x3`**: 1 × 10 min period (`STOPPED` clock), shot values `[1 (FT / INSIDE_ARC), 2 (BEYOND_ARC)]` (`3` rejected).
  - **Target Score**: Reaching `21` during regulation ends the match immediately (`TARGET_SCORE`).
  - **Overtime**: Untimed sudden-death first team to score **+2 points** above their OT-start score (`OVERTIME`).
  - **Team Foul Bonus**: 7th–9th team foul triggers Bonus (`2 FTs`); 10th+ team foul triggers Penalty-2 (`inPenalty2: true`: `2 FTs + ball possession`). No 5-foul individual foul-out (`personalFoulLimit: null`), though 2U/DQ expulsions still apply.
- **`street`**: Flexible half-court format (`targetScore: 15`, `[1, 2]` points, `RUNNING` clock, no bonus).

### 4.2 Intentionally Excluded Rules

- Shot-clock (24s/14s/12s) countdown violation enforcement, 3-second lane violations, goaltending judgment tracking, and coaching box warnings.

---

## 5. Kabaddi (`sportId: 'KABADDI'`, `family: 'raid'`)

Implemented against **Pro Kabaddi League (PKL)** regulations, **AKFI (Amateur Kabaddi Federation of India)** rules, and **IKF** standard laws.

### 5.1 Variants & Configurable House Rules

- **`pro`** (default): 2 × 20 min halves, 7 players on mat, Bonus at `>= 6` defenders, Super Tackle at `<= 3` defenders, Super Raid at `>= 3` raid pts, **empty raids carry over across halftime** (`emptyRaidCountResetOnHalf: false`), `tieBreakMode: 'FIVE_RAID_THEN_GOLDEN'`.
- **`amateur`**: Same AKFI core rules, **resets empty-raid counts at halftime** (`emptyRaidCountResetOnHalf: true`).
- **`custom`**: Configurable half length (5–25m), mat size (4–9), and optional draw allowance (`allowDraw: true`, `tieBreakMode: 'NONE'`).

### 5.2 Kabaddi Edge-Case Matrix & Judgement Calls (PKL / AKFI / IKF)

Where PKL, AKFI, and IKF regulations or tournament organisers differ on judgement calls, TurfHub exposes an explicit configurable switch rather than silently hardcoding one interpretation:

| Edge Case / Judgement Call                        | Official Law / Source Rationale                                                                                                                                                                                                                                                  | Default (`pro`) vs Configurable Switch                                                             | Engine Behaviour & Derived State                                                                                                                                          |
| :------------------------------------------------ | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Super Tackle Revival Count (`<= 3` defenders)** | PKL & IKF Technical Rules ("When 3 or fewer defenders are on court and capture the raider, defending team scores 2 points; **only 1 out player shall be revived**, i.e., the extra bonus point does not revive a second player"). Some local/school meets revive 2 for 2 points. | `superTackleRevivalCount: 1 \| 2` (default `1`)                                                    | Awards `+2` tackle points (`isSuperTackle = true`) and revives `cfg.superTackleRevivalCount` defender(s) FIFO from `outQueue`.                                            |
| **Bonus Point + Defenders on Mat**                | AKFI / IKF Laws of Kabaddi: Bonus line active ONLY when **at least 6 defenders** are actively inside court at start of raid (excluding out-queue, Red-expelled, and currently Yellow-suspended defenders).                                                                       | `bonusMinDefenders: number` (default `6`, `bonusLineEnabled: true`)                                | Validated against `onMatCount[defTeam]` before raid; rejected at `< bonusMinDefenders`.                                                                                   |
| **Bonus Point Revival**                           | AKFI Official Kabaddi Handbook / PKL Rulebook: Bonus point is a technical point and **does not revive any teammate**. Some informal club rules allow bonus revivals.                                                                                                             | `bonusRevivesPlayer: boolean` (default `false`)                                                    | Awards `+1 bonusPoints` cleanly; revives teammates on bonus point ONLY if `bonusRevivesPlayer: true`.                                                                     |
| **Bonus Point + Raider Tackled**                  | PKL Rulebook: If raider cleanly crosses the bonus line and is subsequently tackled in the same raid (`bonus: true` + `TACKLED`), **both** points stand.                                                                                                                          | Fixed per PKL/AKFI (`bonus: true` valid alongside `TACKLED`)                                       | Raiding +1 bonus (`bonusPoints`), Defending +1 (or +2 if Super Tackle) + tackle revival.                                                                                  |
| **Empty-Raid Counter at Halftime**                | PKL carry-over rule carries consecutive empty-raid count (1 or 2) from Half 1 into Half 2; several AKFI / collegiate meets reset to 0 after halftime break.                                                                                                                      | `emptyRaidCountResetOnHalf: boolean` (`false` in `pro`, `true` in `amateur`)                       | Preserves `emptyRaidCount` into Half 2 unless `emptyRaidCountResetOnHalf: true`. Do-or-Die auto-converts 3rd `EMPTY` raid to OUT.                                         |
| **Yellow Card Timer Across Halftime**             | PKL & IKF Disciplinary Regulations: A Yellow card's 2-minute suspension counts **actual active play time**, pausing at `HALF_ENDED` and `CLOCK_PAUSED` and resuming on `HALF_STARTED` / `CLOCK_RESUMED`. Some casual timed meets run wall-clock time through breaks.             | `yellowCardPauseDuringBreak: boolean` (default `true`)                                             | Freezes `remainingMs` across `HALF_ENDED` when `true`; continues counting elapsed wall time across halftime when `false`.                                                 |
| **Yellow Card + All-Out Interaction**             | PKL & IKF Rule ("If a team suffers Lona/All-Out while a player is serving a 2-minute Yellow suspension, that suspended player **does not return** with the team and completes the remainder of the 2 minutes"). Amateur meets sometimes clear all non-Red outs on All-Out.       | `yellowCardForgivenOnAllOut: boolean` (default `false`)                                            | Restores all `outQueue` players except Red-expelled & active Yellow-suspended (`false`); restores Yellow-suspended on All-Out only if `yellowCardForgivenOnAllOut: true`. |
| **Green -> Yellow -> Red Card Escalation**        | AKFI / PKL Card Progression: 2nd Green card = Yellow (2m); 2nd Yellow card = Red (expulsion without substitution). Some turf leagues treat every Green purely as a warning.                                                                                                      | `greenEscalatesToYellow: boolean` (default `true`)                                                 | Tracks `greenCounts` & `yellowCounts` per participant; deducts from `onMatCount` immediately on suspension/expulsion.                                                     |
| **Super Raid (`>= 3` raid pts)**                  | PKL Stat Definition: Raid scoring `>= 3` points (`touchPoints + bonusPoint`, explicitly **excluding** `+2 All-Out` Lona bonus).                                                                                                                                                  | `superRaidThreshold: number` (default `3`)                                                         | Increments `superRaids` on raider & team; emits `super_raid` milestone.                                                                                                   |
| **Single-Raid Resolution & Derived `ALL_OUT`**    | PKL Scoring Protocol: Touch/tackle points + revivals + empty/out queues -> All-Out `+2` -> mat reset. `ALL_OUT` & `REVIVAL` are pure projections of `RAID`, never separate stored events.                                                                                        | Fixed deterministic projection (`allOutBonusPoints: 2`)                                            | Guarantees `UNDO` / `CORRECTION` of any `RAID` recomputes exact `outQueue`, `onMatCount`, and All-Out counts automatically.                                               |
| **Tied Match: 5-Raid & Golden Raid**              | PKL Knockout Regulations: Both teams field 7 non-Red players (`baulk line = bonus line`), 5 alternating raids each; if still level -> fresh toss + **Golden Raid** (`next point or tackle wins`).                                                                                | `tieBreakMode` (`'NONE' \| 'FIVE_RAID' \| 'FIVE_RAID_THEN_GOLDEN' \| 'GOLDEN_RAID'`) + `allowDraw` | Enforces 5-raid shootout phase and immediate Golden Raid resolution without corrupting regular-time `onMatCount`.                                                         |

---

## 6. Hockey (`sportId: 'HOCKEY'`, `family: 'goal_sport'`) & Volleyball S2 Updates

### 6.1 Hockey (FIH Outdoor, Indoor/Hockey5s, Small-Sided)

Implemented in `packages/scoring-engine/src/packs/hockey/hockey.pack.ts` against **FIH Rules of Hockey (Outdoor, Indoor & Hockey5s)**.

- **Variants**:
  - `field`: 4 × 15 min stopped clock, `2`-minute Green card suspension, `5`/`10`-minute Yellow card suspension, 2nd Yellow = Red expulsion, Penalty Corners & Penalty Strokes (`SET_PIECE` + `GOAL { goalType: 'field' | 'penalty_corner' | 'penalty_stroke' | 'own_goal' }`).
  - `indoor_5s`: 2 × 15 min (5v5), **`1`-minute Green card** suspension, `2`-minute Yellow card suspension per FIH Indoor/Hockey5s rules.
  - `small_sided`: 2 × 20 min (6v6 turf format), running clock, rolling substitutions.
- **FIH 8-Second Shootout**: `SHOOTOUT_STARTED` + alternating ABAB `SHOOTOUT_ATTEMPT` (`GOAL`, `PS_GOAL`, `SAVED`, `MISSED`) with early mathematical win detection after round 3 and sudden death past round 5.
- **Intentionally Excluded**: Video umpire referrals, GK helmet/equipment-removal substitutions on PS.

### 6.2 Volleyball S2 Enhancements (`racket-net.pack.ts`)

- **`trackRotation` (default `false`)**: When enabled alongside `LINEUP_SET`, side-out rotates receiving team's 6 positions clockwise (`[P1..P6]` -> `[P2..P6, P1]`) and syncs `serverParticipantId = P1`.
- **Substitution Limit (`maxSubsPerSet`, default `6`, configurable up to `12`)**: Enforces FIVB 6 subs/set limit via `VOLLEYBALL_SUB`; Libero swaps (`LIBERO_REPLACE`) are unlimited.
- **Libero Rules (`liberoEnabled`)**: Libero replacements restricted strictly to back-row positions (`P1`, `P5`, `P6`); after leaving the court, requires at least **1 completed rally (`POINT`)** before Libero may re-enter.
- **Beach Variant (`beach`)**: 2v2, Best of 3 sets to 21 (deciding set to 15), win by 2, court switch advisory every `7` points (`5` in deciding set).

---

## 7. Custom Points & Presets (`sportId: 'CUSTOM_POINTS'`, `family: 'custom'`)

Implemented in `packages/scoring-engine/src/packs/custom-points/custom-points.pack.ts` for any unmapped venue sport (e.g. Kho Kho, Throwball, Dodgeball, Tug of War, custom house games).

- **Config-Driven Engine**: Custom `pointTypes` (1..10 types, integer values 1..100), `PERIODS | SETS | SINGLE_ROUND` structure, `HIGHEST_SCORE | FIRST_TO_TARGET | BEST_OF_SETS` winning rules, `ALLOW_DRAW | EXTRA_PERIOD | SUDDEN_DEATH_NEXT_POINT | TIEBREAK_POINTS` tiebreakers, and `COUNTUP | COUNTDOWN | NONE` clock.
- **Safety / Anti-Abuse Validation**: Rejects empty/duplicate `pointType.id`, caps `maxPointsPerEvent` (`1..100`), requires odd `periodsOrSets` for `BEST_OF_SETS`, and sanitizes `NOTE` timeline text (strips HTML tags and rejects external URLs).
- **Shipped Presets**:
  - `kho_kho` (**Kho Kho Federation of India [KKFI] Rules**): 4 × 9-minute countdown turns (2 innings × 2 turns), `1` pt per defender out (`touch`, `pole_dive`, `technical`), `EXTRA_PERIOD` tiebreak (minimum-chase proxy); individual pole/chain/square sitting order fouls excluded.
  - `throwball`: Best of 3 sets to 25 (win by 2), 15-pt tiebreak set, rally + fault points.
  - `dodgeball`: Best of 5 3-min countdown rounds.
  - `tug_of_war`: Best of 3 pulls (`pull_win`).
  - `street_basketball`: Single round to 15 (`1`/`2`-pointers, sudden death tiebreak).
  - `blank`: Generic `+1` / `+2` template.
