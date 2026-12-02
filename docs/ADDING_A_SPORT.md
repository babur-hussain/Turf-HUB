# Adding a New Sport Pack (`docs/ADDING_A_SPORT.md`)

New sports integrate into TurfHub Score Manager cleanly through `@turfhub/scoring-engine` with **zero** MongoDB schema migrations or scoring controller changes.

---

## Step 1: Add the `SportType` Enum Value (if new)

Edit `packages/shared/src/constants/index.ts` and add the new enum key (e.g., `SQUASH = 'SQUASH'`), then rebuild shared:

```bash
pnpm --filter @turfhub/shared build
```

## Step 2: Check Existing Engine Families

- **Cricket** (`packs/cricket`): Ball-by-ball bat-and-ball rules.
- **Goal Sport** (`packs/goal-sport`): Reusable factory `createGoalSportPack(...)` supporting `RUNNING` / `STOPPED` clocks, goals, assists, yellow/2nd-yellow/red cards, rolling/limited subs, extra time, and penalty shootouts — ideal for **Field Hockey** or **Handball**.
- **Racket & Net** (`packs/racket-net`): Parameterized engine supporting rally, side-out, or tennis point/game/set scoring — ideal for **Squash** or **Beach Volleyball**.

## Step 3: Implement a Custom Pack (or Parameterize a Family Pack)

Create `packages/scoring-engine/src/packs/<sport>/<sport>.pack.ts` implementing `SportPack<TConfig, TSportState>`:

- `sportId`: Uppercase identifier matching `SportType` (or fallback in `catalogue.ts`).
- `packVersion`: Semantic version string (e.g. `'1.1.0'`). Always bump `packVersion` on breaking rule changes so existing matches replay identically under their saved `ruleset.packVersion`.
- `category`, `iconKey`, `typicalDurationMinutes`, `defaultDepth`, `supportedDepths`: Used by `buildSportCatalogue` for `/meta/sports`.
- `statDefinitions`: Typed `StatDefinition[]` registry covering every key emitted in `participantStats` (`availableAtDepth`, `aggregation`, `numeratorKey`/`denominatorKey` for `RATIO`).
- `configSchema`: Zod schema with `.default(...)` values for every rule parameter.
- `eventSchemas`: Map of event `type` -> Zod payload schema.
- `getEventAttributionDepth?(state, event)`: Declares the minimum depth compatible with an already-recorded event so unsafe `DEPTH_CHANGED` upgrades are rejected.
- `initState(setup)`: Initial deterministic state.
- `validate(state, event)`: Pure validation honoring `resolveEffectiveDepth(state.setup, pack)`, returning `ok` or `fail(ScoringErrorCode.RULE_VIOLATION, 'scoring.<sport>.<reasonKey>')`.
- `reduce(state, event, asOf?)`: Pure state transition (use `(coreState as { __mutable?: boolean }).__mutable ? coreState.sportState : structuredClone(coreState.sportState)` for zero-clone fast replay).
- `calculateResult(state)`: Computes official win/draw/margin + structured summary `{ key, params }`.
- `project(state, asOf?)`: Emits structured `scoreboard`, `scorecard`, `timeline` (structured `message: { key, params }` + `data`, zero prose), `participantStats` (empty at `QUICK`, matching `statDefinitions` at `STANDARD`/`DETAILED`), and `summary`.

## Step 4: Register Pack, Add i18n & Update Catalogue + Docs + Tests

1. Export and register your pack in `packages/scoring-engine/src/index.ts` via `defaultPackRegistry.register(yourPack)`.
2. Map venue sport identifiers in `packages/scoring-engine/src/core/catalogue.ts` (`VENUE_SPORT_TO_PACK` + `SPORT_LABELS`).
3. Add all error/stat/timeline/variant keys to BOTH `packages/scoring-engine/messages/en.json` and `hi.json` and verify:
   `pnpm --filter @turfhub/scoring-engine i18n:check`
4. Document implemented official rules, configurable house rules, and excluded rules in `docs/SPORT_RULES.md`.
5. Document custom event payloads and errors in `docs/EVENT_CATALOG.md`.
6. Add golden match fixture tests, depth tests, and `fast-check` property fuzz tests under `packages/scoring-engine/tests/`, then verify:

```bash
pnpm --filter @turfhub/scoring-engine build && pnpm --filter @turfhub/scoring-engine typecheck && pnpm --filter @turfhub/scoring-engine i18n:check && pnpm --filter @turfhub/scoring-engine test
```

7. `GET /v1/meta/sports` will automatically advertise the newly registered pack, category, depths, `statDefinitions`, JSON schema, variants, and defaults.
