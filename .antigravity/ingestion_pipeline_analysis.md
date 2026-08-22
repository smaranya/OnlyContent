# Ingestion Pipeline — What's Built vs. What's Needed

## Pipeline Architecture (Design Doc §13.1)

The design calls for a **fixed DAG**: `extract → chunk → embed → upsert`.
The codebase implements this as a 4-step loop in [pipeline.ts](file:///Users/raman/Projects/OnlyContent/src/lib/pipeline.ts), with events, logging, retry-from-step, and failure classification all wired up. Here's the breakdown:

---

## ✅ What's Built & Working

| Component | File(s) | Status |
|---|---|---|
| **YouTube channel resolver** | [youtube.ts](file:///Users/raman/Projects/OnlyContent/src/lib/youtube.ts) | Resolves handles, URLs, and channel IDs → metadata via Data API v3 |
| **YouTube video fetcher** | [ingest.ts](file:///Users/raman/Projects/OnlyContent/src/lib/ingest.ts#L17-L54) | Fetches uploads playlist, pulls title/description/thumbnails per video |
| **Text chunking** | [ingest.ts](file:///Users/raman/Projects/OnlyContent/src/lib/ingest.ts#L56-L71) | Character-based chunking (800 chars, 100 overlap) |
| **Pipeline orchestrator** | [pipeline.ts](file:///Users/raman/Projects/OnlyContent/src/lib/pipeline.ts#L73-L201) | `processContentItem()` — runs extract → chunk → embed → upsert, with per-step logging |
| **Batch ingestion** | [pipeline.ts](file:///Users/raman/Projects/OnlyContent/src/lib/pipeline.ts#L208-L223) | `processPendingItems()` — picks up to N pending items |
| **YouTube ingestion entry** | [pipeline.ts](file:///Users/raman/Projects/OnlyContent/src/lib/pipeline.ts#L306-L317) | `runYouTubeIngestion()` — fetches videos → inserts content_items → processes |
| **Instagram ingestion stub** | [pipeline.ts](file:///Users/raman/Projects/OnlyContent/src/lib/pipeline.ts#L319-L339) | `runInstagramIngestion()` — placeholder only (inserts fake content item) |
| **API trigger endpoint** | [route.ts](file:///Users/raman/Projects/OnlyContent/src/app/api/ingest/start/route.ts) | `POST /api/ingest/start` — fires-and-forgets background ingestion |
| **Event system (SSE)** | [events.ts](file:///Users/raman/Projects/OnlyContent/src/lib/events.ts) | Module-level EventEmitter, `emit()` + `subscribe()` for real-time pipeline events |
| **Retry from step** | [pipeline.ts](file:///Users/raman/Projects/OnlyContent/src/lib/pipeline.ts#L346-L367) | `retryFromStep()` — re-runs pipeline from a specific step forward |
| **Failure classification** | [ingestion-failure.ts](file:///Users/raman/Projects/OnlyContent/src/lib/ingestion-failure.ts) | Categorizes errors: `transcripts_unavailable`, `rate_limited`, `region_locked`, `empty_input`, `network`, `unknown` |
| **Ingestion status API** | [pipeline.ts](file:///Users/raman/Projects/OnlyContent/src/lib/pipeline.ts#L369-L445) | `getIngestionStatus()` — aggregates per-creator stats, chunk counts, recent logs |
| **DB schema (auto-migrate)** | [schema.ts](file:///Users/raman/Projects/OnlyContent/src/lib/schema.ts) | Creates `content_items`, `content_chunks` (with `vector(768)`), `ingestion_log` tables on first call |
| **Creator dashboard UI** | [CreatorDashboard.tsx](file:///Users/raman/Projects/OnlyContent/src/components/CreatorDashboard.tsx), [IngestionLogs.tsx](file:///Users/raman/Projects/OnlyContent/src/components/IngestionLogs.tsx) | Full dashboard with status, logs, retry controls |
| **Neon Postgres + pgvector** | [db.ts](file:///Users/raman/Projects/OnlyContent/src/lib/db.ts) | Connection pool configured against Neon |

---

## ❌ What's Missing / Incomplete

### 1. **Embedding generation — the main gap**

The `embed` step in [pipeline.ts L139-146](file:///Users/raman/Projects/OnlyContent/src/lib/pipeline.ts#L139-L146) is a **no-op**:

```typescript
if (startIdx <= STEP_ORDER.indexOf("embed")) {
  await logger("embed", "started");
  // Embedding call deferred until Gemini pipeline is production-ready.
  await logger("embed", "completed", {
    skipped: true,
    reason: "embedding pipeline pending",
  });
}
```

The `upsert` step writes `embedding_input` (formatted as `title: {title} | text: {chunk}`) but **never generates or stores the actual embedding vector**. The `embedding` column in `content_chunks` stays `NULL`.

> [!IMPORTANT]
> This is the single blocking gap before the MCP `search_creator_content` tool can do vector similarity search. Everything upstream (fetch → extract → chunk → upsert) works end-to-end for YouTube.

### 2. **Schema dimension mismatch**

- [schema.ts](file:///Users/raman/Projects/OnlyContent/src/lib/schema.ts#L45) creates `embedding VECTOR(768)`
- [er.md](file:///Users/raman/Projects/OnlyContent/er.md#L72) documents `vector(3072)` as the target, with `768` as an MVP option
- The `@google/genai` package is in [package.json](file:///Users/raman/Projects/OnlyContent/package.json#L13) but **never imported anywhere** — no code uses it yet

### 3. **Transcript extraction (Whisper / captions.download)**

The `extract` step currently only concatenates `title + description` ([pipeline.ts L120-121](file:///Users/raman/Projects/OnlyContent/src/lib/pipeline.ts#L120-L121)). Per the design doc §6.1, it should also pull:
- Official captions via `captions.download` (OAuth, owner-only)
- Whisper transcription for uncaptioned videos (ffmpeg → audio → Whisper API)

Neither is implemented. Descriptions are being chunked as the sole text source.

### 4. **Instagram Graph API integration**

`runInstagramIngestion()` inserts a single placeholder row. No actual Graph API calls, media fetching, or OCR.

### 5. **OCR for Instagram images/carousels**

Not implemented. Design doc §6.2 calls for a hosted OCR API.

### 6. **Sync subscriptions (WebSub / Webhooks)**

No webhook or WebSub code exists. The `sync_subscriptions` table from [er.md](file:///Users/raman/Projects/OnlyContent/er.md#L82-L92) is not created by [schema.ts](file:///Users/raman/Projects/OnlyContent/src/lib/schema.ts).

### 7. **IVFFlat index for vector search**

[er.md](file:///Users/raman/Projects/OnlyContent/er.md#L253-L254) calls for `CREATE INDEX idx_chunks_embedding ON content_chunks USING ivfflat (embedding vector_cosine_ops)`. This index is not created in [schema.ts](file:///Users/raman/Projects/OnlyContent/src/lib/schema.ts) (only B-tree indexes on `creator_id` exist).

---

## Gemini Embedding 2 — Input Limits by Modality

> Model ID: `gemini-embedding-2` (stable) / `gemini-embedding-2-preview`

The **overall** input limit is **8,192 tokens** shared across all modalities per request.

| Modality | Per-Request Limit | Notes |
|---|---|---|
| **Text** | Up to **8,192 tokens** (~6,000 English words) | This is what you'll use for descriptions, transcripts, OCR text. Your current 800-char chunks are ~200 tokens — **well within limit** (you'd fit ~40 chunks per request if batching). |
| **Image** | Max **6 images** per request | PNG, JPEG. For IG carousel OCR, you could embed images directly instead of running OCR first — the model handles visual text natively. |
| **Audio** | Max **180 seconds** per request | MP3, WAV. Relevant for Whisper alternative — you could skip transcription entirely and embed audio directly for Reels/short videos. |
| **Video** | Max **120 seconds** per request | MP4, MOV (H264/H265/AV1/VP9). Processes max 32 frames (1fps for ≤32s, uniform sample for longer). **Audio track is NOT processed** in video mode. |
| **PDF** | Max **1 file**, up to **6 pages** | 258 visual tokens per page + text tokens. Not relevant for your use case. |

### Dimension options (Matryoshka Representation Learning)

| Dimensions | Use Case | Storage per chunk |
|---|---|---|
| **768** | Fast/cheap, MVP (your current schema) | 3 KB |
| **1,536** | Balanced quality/speed | 6 KB |
| **3,072** | Maximum quality (design doc target) | 12 KB |

> [!TIP]
> **Practical implication for your pipeline**: Your 800-character chunks (~200 tokens) are a fraction of the 8,192 token limit. You could:
> 1. **Increase chunk size** to ~2,000-3,000 characters for richer context per embedding, staying well under the limit
> 2. **Batch multiple chunks** in a single `batchEmbedContents` API call to reduce HTTP round-trips
> 3. For short Reels/clips under 120s, consider **embedding the video directly** instead of transcribe → chunk → embed, since Gemini Embedding 2 handles video natively

### Rate limits (Free Tier / Tier 1)

| Limit | Free Tier | Tier 1 (Pay-as-you-go) |
|---|---|---|
| RPM (Requests/min) | ~15 | ~1,500 |
| TPM (Tokens/min) | Low | Higher |
| RPD (Requests/day) | ~1,500 | Higher |

> [!WARNING]
> At free tier, embedding all chunks for a creator with 50+ videos will hit rate limits quickly. The existing `rate_limited` failure category in [ingestion-failure.ts](file:///Users/raman/Projects/OnlyContent/src/lib/ingestion-failure.ts) is ready — but the pipeline needs exponential backoff logic, not just classification.

---

## Priority for Next Work

Given that Smaranya's MCP `search_creator_content` tool needs real embeddings to function, the **immediate priority** is:

1. **Wire up Gemini Embedding 2 calls** in the `embed` step — use `@google/genai` SDK (already in package.json), call `embedContent` with model `gemini-embedding-2`, `output_dimensionality: 768` for MVP
2. **Store the resulting vectors** in the `embedding` column during the `upsert` step
3. **Add rate-limit retry/backoff** to handle 429 responses gracefully
4. **Validate** with a real creator's data flowing through the full pipeline end-to-end

The YouTube description→chunk path works today. Adding the embedding call is a **single-function change** in [pipeline.ts](file:///Users/raman/Projects/OnlyContent/src/lib/pipeline.ts) — the `embedding_input` text is already formatted correctly as `title: {title} | text: {chunk}`.
