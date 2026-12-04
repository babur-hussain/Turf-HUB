# TurfHub Live Score Delivery & CDN Architecture (S4)

## Overview

TurfHub delivers live match state to public spectators (`/m/[token]`, `/live`), Clubhouse TVs (`/tv`), OBS/vMix stream overlays (`/overlay/[token]`), and Player mobile screens (`/matches/[idOrToken]`) using a hybrid SSE + ETag polling pipeline designed for low bandwidth, zero origin stampedes, and strict privacy compliance.

---

## 1. Endpoints & Caching Rules

| Route                                           | Cache-Control                                                                                                                                                                             | Extra Headers                                                       | Purpose                                                                                                                                               |
| ----------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /v1/live`                                  | `public, max-age=5, stale-while-revalidate=10`                                                                                                                                            | —                                                                   | Global live & paused `PUBLIC` match discovery (excludes matches with minor participants).                                                             |
| `GET /v1/venues/:venueId/matches`               | `public, max-age=5, stale-while-revalidate=10`                                                                                                                                            | —                                                                   | Venue live & recent `PUBLIC` match strip (excludes minors).                                                                                           |
| `GET /v1/matches/:idOrShareToken`               | `PUBLIC`: `public, max-age=2, s-maxage=2, stale-while-revalidate=5`<br/>`LINK`/`PARTICIPANTS`/`PRIVATE`: `private, no-store`                                                              | `Referrer-Policy: no-referrer`, `ETag: "<lastSeq>"`                 | Initial SSR & client snapshot payload.                                                                                                                |
| `GET /v1/matches/:idOrShareToken/scoreboard`    | `PUBLIC`: `public, max-age=2, s-maxage=2, stale-while-revalidate=5`<br/>Non-`PUBLIC`: `private, no-store`                                                                                 | `Referrer-Policy: no-referrer`, `ETag: "<seq>"`                     | Compact scoreboard poll payload with `304 Not Modified` support via `If-None-Match`.                                                                  |
| `GET /v1/matches/:idOrShareToken/state?atSeq=N` | `PUBLIC` historical (`atSeq < lastSeq`): `public, max-age=300, s-maxage=300, stale-while-revalidate=600`<br/>`PUBLIC` live: `max-age=2, s-maxage=2`<br/>Non-`PUBLIC`: `private, no-store` | `Referrer-Policy: no-referrer`, `ETag: "<lastSeq>-v<stateVersion>"` | Point-in-time replay projection (`EventStoreService.loadStateAtSeq` + Redis historical cache).                                                        |
| `SSE /v1/matches/:idOrShareToken/stream`        | Non-cached long-lived SSE stream                                                                                                                                                          | `X-Accel-Buffering: no`, `Referrer-Policy: no-referrer`             | Multiplexed via a single Redis Pub/Sub subscriber per API instance (`ScoringStreamService`), supports `Last-Event-ID` resume and periodic heartbeats. |

### Share-Token Protection

- Tokenized (`LINK`) and member-restricted (`PARTICIPANTS` / `PRIVATE`) matches always emit `Cache-Control: private, no-store` so CDNs never cache secret tokens or private squads.
- Web routes under `/m/`, `/tv`, and `/overlay/` emit `Referrer-Policy: no-referrer` and `X-Robots-Tag: noindex, nofollow` in [apps/web/src/middleware.ts](../apps/web/src/middleware.ts).
- [infra/docker/nginx.conf](../infra/docker/nginx.conf) disables buffering (`proxy_buffering off`, `proxy_cache off`, `proxy_read_timeout 3600s`, `X-Accel-Buffering: no`) for `^/api/v1/(availability/stream|matches/[^/]+/stream|tv/.*stream)$` and forwards `Cache-Control` + `Referrer-Policy: no-referrer` on `/live`, `/venues/:id/matches`, `/scoreboard`, and `/state`.

---

## 2. Client Resilience & Data Saver Mode

1. **SSE (`EventSource`) Primary Path**: Subscribes to `scoreboard`, `match_event`, and fallback `message` events. When `seq > lastSyncedSeqRef`, client merges updated scoreboard immediately and fetches full snapshot only if needed for commentary/timeline tabs.
2. **Data Saver Toggle**: Switches immediately from SSE + snapshot refreshes to **10-second `ETag` (`If-None-Match`) polling** on `/scoreboard` (`304 Not Modified` consumes zero JSON body).
3. **Background Tab / Terminal Auto-Pause**: Live streams close automatically when `status` reaches `COMPLETED`, `ABANDONED`, or `CANCELLED`, or while inspecting a historical `?atSeq` replay sequence. Polling skips ticks when `document.hidden === true`.

---

## 3. OpenGraph / WhatsApp Rich Cards

- Route: `/m/[token]/opengraph-image` ([apps/web/src/app/m/[token]/opengraph-image.tsx](../apps/web/src/app/m/%5Btoken%5D/opengraph-image.tsx)).
- Uses `next/og` (`ImageResponse`) at `1200x630` to render live team blocks, scores, status pill, and venue name, never leaking hidden participant names or tokens on denied matches.
