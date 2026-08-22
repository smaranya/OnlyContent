import { pool } from "@/lib/db";

let schemaReady: Promise<void> | null = null;

/**
 * Ensures ingestion-related tables exist. Safe to call on every API request.
 * creators table is assumed to exist already.
 */
export async function ensureIngestionSchema(): Promise<void> {
  if (!schemaReady) {
    schemaReady = runMigrations();
  }
  await schemaReady;
}

async function runMigrations(): Promise<void> {
  await pool.query(`CREATE EXTENSION IF NOT EXISTS vector`);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS content_items (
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
    )
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS content_chunks (
      id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      content_item_id  UUID NOT NULL REFERENCES content_items(id) ON DELETE CASCADE,
      creator_id       UUID NOT NULL REFERENCES creators(id) ON DELETE CASCADE,
      source_type      VARCHAR(20) NOT NULL CHECK (source_type IN ('transcript', 'description', 'caption', 'ocr')),
      chunk_text       TEXT NOT NULL,
      embedding_input  TEXT,
      embedding        VECTOR(768),
      source_url       VARCHAR(500),
      chunk_index      INTEGER NOT NULL DEFAULT 0,
      start_timestamp  FLOAT,
      end_timestamp    FLOAT,
      post_date        TIMESTAMP WITH TIME ZONE,
      metadata         JSONB DEFAULT '{}',
      created_at       TIMESTAMP WITH TIME ZONE DEFAULT NOW()
    )
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS ingestion_log (
      id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      content_item_id UUID REFERENCES content_items(id) ON DELETE SET NULL,
      creator_id      UUID NOT NULL REFERENCES creators(id) ON DELETE CASCADE,
      step            VARCHAR(20) NOT NULL,
      status          VARCHAR(20) NOT NULL DEFAULT 'started',
      error_message   TEXT,
      details         JSONB DEFAULT '{}',
      created_at      TIMESTAMP WITH TIME ZONE DEFAULT NOW()
    )
  `);

  await pool.query(`
    CREATE INDEX IF NOT EXISTS idx_chunks_creator ON content_chunks(creator_id)
  `);
  await pool.query(`
    CREATE INDEX IF NOT EXISTS idx_content_items_creator ON content_items(creator_id)
  `);
  await pool.query(`
    CREATE INDEX IF NOT EXISTS idx_ingestion_log_creator ON ingestion_log(creator_id, created_at DESC)
  `);
}
