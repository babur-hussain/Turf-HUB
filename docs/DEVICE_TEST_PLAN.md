# S4 Device & Browser Verification Plan

## 1. Automated Verification Matrix

| Target                    | Suite / Command                                                                                                                                                                                                   | What Is Verified                                                                                                                                                                                                                                                                               |
| ------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `@turfhub/scoring-engine` | `pnpm --filter @turfhub/scoring-engine test && i18n:check`                                                                                                                                                        | Highlight derivation (`FOUR`, `SIX`, `WICKET`, `FIFTY`, `HUNDRED`, `HAT_TRICK`, `GOAL`, `SET_WON`, `ALL_OUT`), `replayMatchStateAtSeq`, `en`/`hi` catalogue parity.                                                                                                                            |
| `@turfhub/api`            | `vitest run` (`s4-live-display-and-tv.spec.ts`, `realtime-and-live.spec.ts`, `api-permissions-visibility-claim.spec.ts`, `privacy-and-retention.spec.ts`, `raw-model-scanner.spec.ts`, `pii-log-scanner.spec.ts`) | Visibility & booking-holder access rules, `Referrer-Policy` / `Cache-Control` `no-store` for `LINK`, `/tv` pairing & `DeviceAuthGuard` revocation, push-only `scoring.match.milestone` cooldown + 15-push cap, **5,000-viewer SSE broadcast fanout**, `0` raw-model violations, `0` PII leaks. |
| `@turfhub/web` unit       | `pnpm --filter @turfhub/web test`                                                                                                                                                                                 | Highlight banners, overlay URL builder & compositor transparency, live match adapter, owner displays manager.                                                                                                                                                                                  |
| `@turfhub/web` E2E        | `playwright test test/e2e/live-design-gate.spec.ts test/e2e/s4-live-surfaces.spec.ts --project=chromium`                                                                                                          | Phone (`390x844`), 1080p/4K TV viewports, light/dark/high-contrast + `en`/`hi`, `@axe-core/playwright` WCAG 2.1 AA audits, `1280x720` transparent OBS overlay, `/tv` pairing screen, and accelerated 20-cycle TV soak (`<= 20` DOM node variance).                                             |
| `@turfhub/player-app`     | `pnpm --filter @turfhub/mobile-core typecheck && pnpm --filter @turfhub/player-app typecheck`                                                                                                                     | Match screen (`app/matches/[idOrToken].tsx`), follow toggle, booking receipt link, venue live strip, deep-link routing, push channel config (`live_scores_channel`).                                                                                                                           |

---

## 2. Manual & Real-Device Checklist (Android / iOS / Clubhouse TV)

Because `adb`, Android emulators, `maestro`, and iOS Simulator runtimes were unavailable on the build host, execute the following manual smoke steps before store release or site installation:

1. **Player App Deep Link & Push Navigation (Android / iOS)**:
   - Launch Expo Dev Client / EAS build on a physical device or emulator (`npx expo start`).
   - Verify tapping `turfhub://matches/<token>` opens `app/matches/[idOrToken].tsx` directly.
   - Trigger a booking linked match (`app/bookings/[id].tsx`) and venue live card (`app/venues/[id].tsx`).
   - Toggle **Follow Match** and confirm a backend wicket/goal milestone delivers an OS notification on `live_scores_channel` and routes to `matches/[idOrToken]` when tapped.
2. **Real-Network Mobile Browser Check (390px Android Chrome / iOS Safari)**:
   - Open WhatsApp-shared `/m/<token>` on LTE/4G with **Data Saver** toggled on and verify `If-None-Match` returns `304` with zero horizontal overflow.
3. **OBS Studio Browser Source Verification**:
   - Add `/overlay/<token>?theme=dark&pos=bottom` over a live video layer in OBS 30+ at `1280x720` and confirm clean alpha cutout without white flash.
4. **Full Compose + Nightly TV Soak (Staging Box)**:
   - Start Docker Mongo + Redis + Nginx (`infra/docker/`), pair `/tv` via `/owner/displays`, leave running overnight across `04:00 IST`, and verify clean page reload + unbroken SSE resume.
