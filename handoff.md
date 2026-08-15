# OnlyContent — Handoff Document

**Date:** 9 Aug 2026  
**Stack:** Next.js 15 · TypeScript · Neon PostgreSQL (pgvector) · Gemini Embedding 2 · YouTube Data API v3  
**Dev server:** `npm run dev` → http://localhost:3000 (or 3001 if 3000 is taken)

---

## What's Done ✅

### Infrastructure & Database

| Item | Detail |
|---|---|
| Neon Postgres connected | `DATABASE_URL` in `.env.local`, pooled via `pg` |
| SSL mode fixed | `sslmode=verify-full` — future-proof, no pg warnings |
| DB schema designed | Full ER in [`er.md`](./er.md) — all 6 tables defined |
| `creators` table | Confirmed live in Neon, accepting rows |
| pgvector ready | Schema specifies `vector(3072)` for Gemini Embedding 2 |

> **Note:** Only `creators` is confirmed in Neon. The remaining tables (`content_items`, `content_chunks`, `ingestion_log`, `sync_subscriptions`, `user_creators`) need to be created — SQL is in `er.md`.

---

### Backend — API Routes

| Route | File | Status | What it does |
|---|---|---|---|
| `POST /api/youtube/connect` | `src/app/api/youtube/connect/route.ts` | ✅ Live & tested | Accepts a YouTube URL / @handle / channel ID, resolves via YouTube Data API v3, upserts into `creators` |

---

### Library / Utilities

| File | Status | Purpose |
|---|---|---|
| `src/lib/db.ts` | ✅ Done | Lazy singleton `pg.Pool`, exported as `pool.query()` |
| `src/lib/youtube.ts` | ✅ Done | `resolveYouTubeChannel()` — parses channel URLs, handles, UC IDs; calls `channels.list` via googleapis |

---

### UI — Pages & Components

| Component | File | Status | Notes |
|---|---|---|---|
| Landing page (`/`) | `src/app/page.tsx` | ✅ Done | Animated canvas background + onboarding card with CTA → `/dashboard` |
| Animated canvas | `src/components/PlatformStreamCanvas.tsx` | ✅ Done | Particle stream animation: platform icons (YT, IG, X, Substack) flowing into a central node |
| Dashboard layout (`/dashboard`) | `src/app/dashboard/page.tsx` | ✅ Done | Sidebar nav + topbar shell. "Sources" (active) and "Ingestion Logs" (placeholder, links to `#`) |
| Creator workspace | `src/components/CreatorWorkspace.tsx` | ✅ Done | Tab switcher: YouTube / Instagram / Other Sources |
| YouTube connect form | `src/components/YouTubeConnect.tsx` | ✅ Done | Input → `POST /api/youtube/connect` → shows channel avatar, name, subs, video count, "Saved to DB" badge |

---

### Dependencies Installed

```
next, react, react-dom          — Next.js 15 / React 19
googleapis                      — YouTube Data API v3
pg                              — Neon Postgres client
@google/genai                   — Gemini Embedding 2 (installed, NOT YET USED)
@modelcontextprotocol/sdk       — MCP server SDK (installed, NOT YET USED)
zod                             — validation (installed, NOT YET USED)
tsx                             — for running MCP server directly
```

---

## What's Pending ⏳

### 🗄️ 1. Run the Remaining SQL in Neon

Tables are designed in `er.md` but not yet created. Go to **Neon Dashboard → SQL Editor** and run the SQL block from `er.md`.

- [ ] `content_items`
- [ ] `content_chunks` (with `vector(3072)` + IVFFlat index)
- [ ] `ingestion_log`
- [ ] `sync_subscriptions`
- [ ] `user_creators`

---

### 🔁 2. Ingestion Pipeline — Not Built

This is the core missing piece. Full flow per the design doc:

```
creators table  (done ✅)
    ↓
1. Fetch video list          → store in content_items        (pending)
    ↓
2. Fetch transcripts         → youtube-transcript or captions API (pending)
    ↓
3. Chunk text                → sliding window, ~500 tokens   (pending)
    ↓
4. Format for embedding      → "title: X | text: Y"         (pending)
    ↓
5. Embed via Gemini Emb 2    → output_dimensionality=3072    (pending)
    ↓
6. Upsert → content_chunks   → pgvector                      (pending)
    ↓
7. Log each step             → ingestion_log                 (pending)
```

**API routes to build:**

| Route | Purpose |
|---|---|
| `POST /api/youtube/ingest` | Takes `creator_id`, fetches video list from YouTube API, bulk-inserts into `content_items` with `ingestion_status = 'pending'` |
| `POST /api/youtube/process` | Picks up `pending` items, runs transcript → chunk → embed → upsert into `content_chunks`, writes to `ingestion_log` |

**Lib files to build:**

| File | Purpose |
|---|---|
| `src/lib/ingest.ts` | Orchestrator: calls YouTube API for video list, writes `content_items` |
| `src/lib/transcript.ts` | Fetches YouTube captions per video ID (via `youtube-transcript` package or Data API captions endpoint) |
| `src/lib/chunk.ts` | Text chunker: sliding window, configurable size + overlap |
| `src/lib/embed.ts` | Gemini Embedding 2 wrapper: formats input, calls `@google/genai`, returns `float32[]` |

---

### 🖥️ 3. UI — Pending Screens

| Screen | Priority | Notes |
|---|---|---|
| **Connected creators list** | 🔴 High | Dashboard should show all rows from `creators` — name, platform, sync status, last synced, "Start Ingestion" button |
| **Ingestion trigger button** | 🔴 High | Per-creator "Sync Now" CTA → calls `POST /api/youtube/ingest` then `POST /api/youtube/process` |
| **Ingestion status / live log** | 🔴 High | Poll `ingestion_log` to show live progress: `extract → chunk → embed → upsert` per video |
| **Ingestion Logs page** | 🟡 Medium | Sidebar "Ingestion Logs" nav item links to `#` — needs a real route `/dashboard/logs` |
| **Instagram OAuth flow** | 🟡 Medium | "Authenticate with Meta" button currently `alert()`s. Needs real OAuth with `META_APP_ID` + `META_APP_SECRET` |
| **Account / Settings page** | 🟢 Low | Sidebar "Account" nav item links to `#` — placeholder |
| **Hardcoded user avatar** | 🟢 Low | `dashboard/page.tsx` has hardcoded `CR` initials — no auth yet |

---

### 🔌 4. MCP Server — Not Started

`package.json` has `"mcp": "tsx src/mcp/index.ts"` but `src/mcp/` doesn't exist yet.

The MCP server (Smaranya's domain) should:
- Accept per-connection API key auth (hashed in `users.api_key_hash`)
- Expose a `search_content` tool: embed user query → cosine similarity search on `content_chunks` → return top-k chunks with source citations
- Run on `MCP_PORT=3001` (already in `.env.local`)

---

### 🔑 5. Missing Env Vars

| Var | Status | Needed For |
|---|---|---|
| `DATABASE_URL` | ✅ Set | Neon DB |
| `YOUTUBE_API_KEY` | ✅ Set | YouTube connect + ingest |
| `GEMINI_API_KEY` | ✅ Set | Embedding |
| `MCP_PORT` | ✅ Set | MCP server |
| `META_APP_ID` | ❌ Not set | Instagram OAuth |
| `META_APP_SECRET` | ❌ Not set | Instagram OAuth |

---

## Suggested Next Steps (Ordered)

1. **Run the SQL** from `er.md` in Neon to create all remaining tables
2. **Build `POST /api/youtube/ingest`** — fetch video list, populate `content_items`
3. **Build `src/lib/transcript.ts`** — fetch YouTube captions per video ID
4. **Build `src/lib/chunk.ts` + `src/lib/embed.ts`** — chunk and embed
5. **Build `POST /api/youtube/process`** — wire transcript → chunk → embed → upsert
6. **Update Dashboard UI** — show connected creators list + "Sync Now" button per creator
7. **Add ingestion status view** — live progress from `ingestion_log`
8. **Build MCP server** at `src/mcp/index.ts`
