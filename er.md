# Content Aggregator — Database ER Diagram

Schema designed for Postgres + `pgvector`, using **Gemini Embedding 2** (`gemini-embedding-2`) as the embedding provider.

> [!NOTE]
> **Gemini Embedding 2 Key Facts** (from [blog post](https://blog.google/innovation-and-ai/models-and-research/gemini-models/gemini-embedding-2/)):
>
> - **Default 3,072 dimensions**, flexible range 128–3,072 via Matryoshka Representation Learning
> - **Natively multimodal**: text, images, video, audio, PDFs in a single vector space
> - **`task_type` is deprecated** — use prompt instruction prefixes instead:
>   - Documents: `title: {title} | text: {content}`
>   - Queries: `task: search result | query: {user_question}`
> - Recommended sizes: **768** (fast/cheap), **1,536** (balanced), **3,072** (max quality)

---

## ER Diagram

```mermaid
erDiagram
    creators {
        uuid id PK "gen_random_uuid()"
        varchar platform_type "youtube | instagram"
        varchar platform_id "Channel ID / IG User ID"
        varchar display_name "Creator's display name"
        varchar platform_url "Channel or profile URL"
        text access_token "Encrypted OAuth token"
        text refresh_token "Encrypted refresh token"
        timestamp token_expires_at "Token expiry"
        varchar sync_status "idle | syncing | error"
        timestamp last_synced_at "Last successful sync"
        timestamp created_at "default now()"
        timestamp updated_at "default now()"
    }

    users {
        uuid id PK "gen_random_uuid()"
        varchar email "Unique, for MCP auth"
        varchar display_name
        varchar api_key_hash "Hashed MCP API key"
        timestamp created_at "default now()"
    }

    user_creators {
        uuid user_id FK "→ users.id"
        uuid creator_id FK "→ creators.id"
        timestamp added_at "default now()"
    }

    content_items {
        uuid id PK "gen_random_uuid()"
        uuid creator_id FK "→ creators.id"
        varchar platform "youtube | instagram"
        varchar platform_content_id "Video ID / IG Media ID"
        varchar content_type "video | post | reel | carousel"
        varchar title "Video/post title"
        text description "Raw description text"
        varchar source_url "Direct link to content"
        timestamp published_at "Original publish date"
        varchar ingestion_status "pending | processing | done | failed"
        timestamp ingested_at "When ingestion completed"
        timestamp created_at "default now()"
    }

    content_chunks {
        uuid id PK "gen_random_uuid()"
        uuid content_item_id FK "→ content_items.id"
        uuid creator_id FK "→ creators.id (denormalized for fast filter)"
        varchar source_type "transcript | description | caption | ocr"
        text chunk_text "The actual text chunk"
        text embedding_input "Formatted: title: X | text: Y"
        vector embedding "vector(3072) — Gemini Embedding 2"
        varchar source_url "Direct link to content"
        integer chunk_index "Order within parent content"
        float start_timestamp "Video timestamp in seconds (nullable)"
        float end_timestamp "End of segment (nullable)"
        timestamp post_date "Denormalized from content_items"
        jsonb metadata "Extra: language, confidence, etc."
        timestamp created_at "default now()"
    }

    sync_subscriptions {
        uuid id PK "gen_random_uuid()"
        uuid creator_id FK "→ creators.id"
        varchar platform "youtube | instagram"
        varchar subscription_type "websub | webhook"
        varchar subscription_id "Platform-issued sub ID"
        varchar callback_url "Our endpoint"
        varchar status "active | expired | pending"
        timestamp expires_at "WebSub lease expiry"
        timestamp created_at "default now()"
    }

    ingestion_log {
        uuid id PK "gen_random_uuid()"
        uuid content_item_id FK "→ content_items.id"
        uuid creator_id FK "→ creators.id"
        varchar step "extract | transcribe | ocr | chunk | embed | upsert"
        varchar status "started | completed | failed"
        text error_message "Nullable, on failure"
        jsonb details "Duration, token count, etc."
        timestamp created_at "default now()"
    }

    users ||--o{ user_creators : "adds creators"
    creators ||--o{ user_creators : "added by users"
    creators ||--o{ content_items : "owns"
    creators ||--o{ sync_subscriptions : "has"
    content_items ||--o{ content_chunks : "chunked into"
    creators ||--o{ content_chunks : "fast-filter (denorm)"
    content_items ||--o{ ingestion_log : "tracked by"
    creators ||--o{ ingestion_log : "tracked by"
```

---

## Table Details & Design Rationale

### `creators`

One row per connected platform account. A single human creator who connects both YouTube and Instagram will have **two rows** — this keeps OAuth tokens, sync status, and platform IDs cleanly separated.

### `users`

End users who consume content via the MCP server. Authenticated per-connection via hashed API key (§13.4 auth boundary).

### `user_creators` (Join Table)

Implements the shared corpus model (§8.1). A user's chatbot queries only search creators in this table. Composite PK on `(user_id, creator_id)`.

### `content_items`

One row per piece of platform content (a YouTube video, an Instagram post/reel/carousel). Tracks ingestion pipeline status. Serves as the parent for all chunks derived from that content.

### `content_chunks`

The core retrieval table. Each row is an embedded text chunk with:

- **`creator_id` denormalized** — avoids a JOIN through `content_items` on every vector search query, which matters at scale with pgvector
- **`embedding` as `vector(3072)`** — Gemini Embedding 2 default dimension. Can be reduced to `vector(768)` for MVP cost savings
- **`embedding_input`** — stores the formatted prompt sent to Gemini Embedding 2 (`title: ... | text: ...`), enabling reproducible re-embedding
- **`start_timestamp` / `end_timestamp`** — nullable floats for video transcript segments, enabling timestamped citations (§8.3)
- **`source_type`** — enum-like discriminator: `transcript`, `description`, `caption`, `ocr`

### `sync_subscriptions`

Tracks active webhook (Instagram) and WebSub (YouTube) subscriptions per creator. Enables lease renewal and cleanup.

### `ingestion_log`

Pipeline observability: tracks each step of the ingestion DAG (§13.1) per content item. Powers the creator dashboard's ingestion status view.

---

## Embedding Pipeline Integration

The embedding column uses Gemini Embedding 2 with this flow:

```
Content → Extract Text → Chunk → Format as "title: {title} | text: {chunk}" → 
  Gemini Embedding 2 API (output_dimensionality=3072) → vector(3072) → pgvector upsert
```

At query time (Smaranya's MCP tool):

```
User question → Format as "task: search result | query: {question}" → 
  Gemini Embedding 2 API → vector similarity search (cosine) → top_k 8-12 chunks
```

> [!IMPORTANT]
> **Schema dimension choice**: Start with `vector(768)` for MVP if you want to minimize storage and speed up search, then upgrade to `vector(3072)` for production quality. Gemini Embedding 2's MRL means the 768-dim vectors are still high quality — just truncate from the full output.

---

## SQL Sketch (Phase 0 deliverable)

```sql
-- Enable pgvector
CREATE EXTENSION IF NOT EXISTS vector;

-- Creators
CREATE TABLE creators (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    platform_type   VARCHAR(20) NOT NULL CHECK (platform_type IN ('youtube', 'instagram')),
    platform_id     VARCHAR(255) NOT NULL,
    display_name    VARCHAR(255),
    platform_url    VARCHAR(500),
    access_token    TEXT,
    refresh_token   TEXT,
    token_expires_at TIMESTAMP WITH TIME ZONE,
    sync_status     VARCHAR(20) DEFAULT 'idle',
    last_synced_at  TIMESTAMP WITH TIME ZONE,
    created_at      TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at      TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE(platform_type, platform_id)
);

-- Users
CREATE TABLE users (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email         VARCHAR(255) UNIQUE NOT NULL,
    display_name  VARCHAR(255),
    api_key_hash  VARCHAR(255),
    created_at    TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- User-Creator join (§8.1 shared corpus, §13.4 auth boundary)
CREATE TABLE user_creators (
    user_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    creator_id UUID NOT NULL REFERENCES creators(id) ON DELETE CASCADE,
    added_at   TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    PRIMARY KEY (user_id, creator_id)
);

-- Content items (parent of chunks)
CREATE TABLE content_items (
    id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    creator_id            UUID NOT NULL REFERENCES creators(id) ON DELETE CASCADE,
    platform              VARCHAR(20) NOT NULL,
    platform_content_id   VARCHAR(255) NOT NULL,
    content_type          VARCHAR(20) NOT NULL CHECK (content_type IN ('video', 'post', 'reel', 'carousel')),
    title                 VARCHAR(500),
    description           TEXT,
    source_url            VARCHAR(500),
    published_at          TIMESTAMP WITH TIME ZONE,
    ingestion_status      VARCHAR(20) DEFAULT 'pending',
    ingested_at           TIMESTAMP WITH TIME ZONE,
    created_at            TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE(platform, platform_content_id)
);

-- Content chunks with Gemini Embedding 2 vectors
CREATE TABLE content_chunks (
    id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    content_item_id  UUID NOT NULL REFERENCES content_items(id) ON DELETE CASCADE,
    creator_id       UUID NOT NULL REFERENCES creators(id) ON DELETE CASCADE,
    source_type      VARCHAR(20) NOT NULL CHECK (source_type IN ('transcript', 'description', 'caption', 'ocr')),
    chunk_text       TEXT NOT NULL,
    embedding_input  TEXT,
    embedding        VECTOR(3072),  -- Gemini Embedding 2 default; use 768 for MVP
    source_url       VARCHAR(500),
    chunk_index      INTEGER NOT NULL DEFAULT 0,
    start_timestamp  FLOAT,  -- seconds into video, NULL for non-video
    end_timestamp    FLOAT,
    post_date        TIMESTAMP WITH TIME ZONE,
    metadata         JSONB DEFAULT '{}',
    created_at       TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Indexes for vector search (§8.4 retrieval)
CREATE INDEX idx_chunks_creator ON content_chunks(creator_id);
CREATE INDEX idx_chunks_embedding ON content_chunks 
    USING ivfflat (embedding vector_cosine_ops) WITH (lists = 100);

-- Sync subscriptions
CREATE TABLE sync_subscriptions (
    id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    creator_id        UUID NOT NULL REFERENCES creators(id) ON DELETE CASCADE,
    platform          VARCHAR(20) NOT NULL,
    subscription_type VARCHAR(20) NOT NULL CHECK (subscription_type IN ('websub', 'webhook')),
    subscription_id   VARCHAR(255),
    callback_url      VARCHAR(500),
    status            VARCHAR(20) DEFAULT 'pending',
    expires_at        TIMESTAMP WITH TIME ZONE,
    created_at        TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Ingestion log (pipeline observability)
CREATE TABLE ingestion_log (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    content_item_id UUID REFERENCES content_items(id) ON DELETE SET NULL,
    creator_id      UUID NOT NULL REFERENCES creators(id) ON DELETE CASCADE,
    step            VARCHAR(20) NOT NULL,
    status          VARCHAR(20) NOT NULL DEFAULT 'started',
    error_message   TEXT,
    details         JSONB DEFAULT '{}',
    created_at      TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Purge-on-revoke: cascading deletes handle cleanup (§9)
-- DELETE FROM creators WHERE id = :creator_id
-- → cascades to content_items → content_chunks, user_creators, sync_subscriptions, ingestion_log
```
