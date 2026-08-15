# Ingestion Logs Page — Design

**Date:** 2026-08-09
**Status:** Approved Sections 1 + 2; Sections 3 + 4 skipped by user request (implementation proceeding directly)
**Scope:** `/dashboard/logs` screen, supporting API routes, pipeline event emitter

---

## Approved decisions (from brainstorming)

1. **Scope:** Ingestion Logs page only. Other UI features (Account/Settings, Instagram OAuth, dashboard refinements) are separate specs.
2. **Audience:** Dual mode — creator-friendly by default, dev details toggle in header.
3. **Primary jobs:** All three — live progress feed, recovery/retry surface, filterable history (prioritized by recency).
4. **Refresh model:** SSE stream (not polling).
5. **Retry semantics:** Retry from the failed step only (not full pipeline re-run).
6. **Failure detail:** Categorized failure messages (not raw errors).
7. **Architecture:** Trigger-and-detach background work + SSE for live events (Option A from approach comparison).

---

## Section 1 — Architecture & data flow

Components and boundaries:
- `src/lib/pipeline.ts` — extended with event-emit hooks. Pure pipeline logic, no HTTP.
- `src/lib/events.ts` (new) — module-level `EventEmitter` + typed event shapes.
- `src/lib/ingestion-failure.ts` (new) — classifier: raw error → `{ category, message, suggestedAction }`.
- `src/app/api/ingest/start/route.ts` — modified to detach work, return 202.
- `src/app/api/ingestion/stream/route.ts` (new) — SSE handler with 25s heartbeat.
- `src/app/api/ingestion/failed/route.ts` (new) — read failed items.
- `src/app/api/ingestion/history/route.ts` (new) — paginated, filterable history.
- `src/app/api/ingestion/retry-from-step/route.ts` (new) — re-run DAG from a step.
- `src/components/IngestionLogs.tsx` (new) — page client component.
- `src/app/dashboard/logs/page.tsx` (new) — server component shell.

Single-responsibility: each file owns one job; pipeline is HTTP-unaware, page is DB-unaware.

---

## Section 2 — Page layout & interaction

Vertical stack: header → live pipeline region → failed items region → history table.

- **Header:** title, subtitle, status pill (`● Live` / `Idle`), Start sync CTA, thin progress bar.
- **Live region:** 4-step horizontal track (extract → chunk → embed → upsert) + compact event stream (latest 30). Filter: "show only failures." Click row → side panel.
- **Failed region:** one card per failed content_item (title, source URL, failed step, categorized reason, suggested action). Buttons: Retry from step (primary), Open source (secondary). Dev mode shows raw error.
- **History table:** filters (platform, status, date range, step, free-text), columns (time, platform, title, step, status, error, view). 25/page, "Load more."
- **Side panel:** 400px right slide-in (desktop), full-screen sheet (mobile). Focus-trapped, Esc-closable.
- **Dev mode toggle:** in header, localStorage-persisted.
- **Empty states:** no platform → CTA to /onboarding/creator; no runs → empty CTA; no failures → hide region; history filter empty → "Clear filters" link.
- **Accessibility:** `aria-live="polite"` on live region; focus trap in side panel; color is never the only signal; visible focus rings.
- **Mobile:** live track vertical, failed cards single-column, history becomes stacked card list with filter drawer.

---

## Decisions made during implementation (not in original brainstorming)

These are inline defaults I'll commit to unless you correct course:

### Failure category taxonomy (Section 3 stand-in)

Categories I'll write into `src/lib/ingestion-failure.ts`:

| Category | Trigger pattern | User-facing message | Suggested action |
|---|---|---|---|
| `transcripts_unavailable` | YouTube captions disabled / no transcript | "No captions available for this video" | "Retry — captions may have been published since last attempt" |
| `rate_limited` | HTTP 429 / Gemini quota errors | "Rate limited by embedding API" | "Auto-retry in ~60s — no action needed" |
| `region_locked` | YouTube error "video not available in your country" | "Region-locked — cannot fetch" | "Skip — this video is unavailable in our server region" |
| `empty_input` | chunk_text empty after extract | "No extractable text" | "Retry — description or captions may have been added" |
| `network` | fetch / DNS errors | "Network error during fetch" | "Retry from step" |
| `unknown` | anything else | "Failed — see details" | "Retry from step" |

UI shows category in a small badge + the message + suggested action as a sentence.

### Retry API contract (Section 3 stand-in)

`POST /api/ingestion/retry-from-step`
- Request: `{ contentItemId: string, step: 'extract' | 'chunk' | 'embed' | 'upsert' }`
- Response (202): `{ ok: true, contentItemId, step }`
- Behavior: looks up `content_item`, determines first failed-or-blocked step in DAG starting from `step`, clears prior logs for those steps, re-runs via `pipeline.ts`, emits events same as a fresh run.
- Errors: 404 if content_item not found, 400 if step is invalid.

### Step dependency rules (needed for "retry from step")

DAG: extract → chunk → embed → upsert (strictly sequential).
"Retry from step X" means: wipe log rows for step X and all later steps for that content_item, then re-run from X through upsert.

---

## Skipped (not designed, will be handled case-by-case)

- Section 3 (data shape + API surface beyond retry contract above): invented on the fly.
- Section 4 (testing strategy + edge cases): will be handled by hand during build.

## Open questions to revisit during build

- SSE auth: who can subscribe to a creator's stream? For MVP, scope to the logged-in user's own creators (single-user for now, no auth gate).
- Multi-instance SSE: not a concern for MVP (single Next.js process).
- Backpressure / reconnect: standard `Last-Event-ID` header handling; if a client reconnects, replay missed events from DB.

---

*Implementation may proceed.*
