import { pool } from "@/lib/db";
import { chunkText, fetchChannelVideos } from "@/lib/ingest";
import { embedTexts, embedMedia, uploadMediaToGemini } from "@/lib/embeddings";
import { downloadVideo, splitVideo, cleanupMediaDir } from "@/lib/media";
import { ensureIngestionSchema } from "@/lib/schema";
import { emit, type IngestionStep } from "@/lib/events";
import path from "path";
import os from "os";

type LogStatus = "started" | "completed" | "failed";
type SyncStatus = "idle" | "syncing" | "error";

interface StepLogger {
  (step: IngestionStep, status: LogStatus, details?: Record<string, unknown>, errorMessage?: string): Promise<void>;
}

async function logStep(
  creatorId: string,
  contentItemId: string | null,
  step: IngestionStep,
  status: LogStatus,
  details?: Record<string, unknown>,
  errorMessage?: string
): Promise<void> {
  const detailsJson = JSON.stringify(details ?? {});
  const insert = await pool.query(
    `INSERT INTO ingestion_log (content_item_id, creator_id, step, status, details, error_message)
     VALUES ($1, $2, $3, $4, $5::jsonb, $6)
     RETURNING id, created_at`,
    [contentItemId, creatorId, step, status, detailsJson, errorMessage ?? null]
  );

  // Pull content title for the event payload (best-effort; null when unknown).
  let contentTitle: string | null = null;
  if (contentItemId) {
    const titleRes = await pool.query(
      `SELECT title FROM content_items WHERE id = $1`,
      [contentItemId]
    );
    contentTitle = titleRes.rows[0]?.title ?? null;
  }

  emit({
    type: "log",
    creatorId,
    contentItemId,
    step,
    status,
    errorMessage: errorMessage ?? null,
    details: details ?? {},
    contentTitle,
    createdAt: insert.rows[0]?.created_at ?? new Date().toISOString(),
  });
}

async function setCreatorSyncStatus(creatorId: string, status: SyncStatus): Promise<void> {
  await pool.query(
    `UPDATE creators SET sync_status = $1, updated_at = NOW() WHERE id = $2`,
    [status, creatorId]
  );
  emit({ type: "sync", creatorId, status });
}

const STEP_ORDER: IngestionStep[] = ["extract", "chunk", "embed", "upsert"];

function isValidStep(step: string): step is IngestionStep {
  return STEP_ORDER.includes(step as IngestionStep);
}

/**
 * Process one content item through the pipeline. If `fromStep` is given,
 * re-run from that step onward. Wipes prior log rows for steps at or after
 * `fromStep` for this content_item so the new run starts clean.
 *
 * Returns: { done: true } on success, { done: false, failedStep } on failure.
 */
export async function processContentItem(
  creatorId: string,
  contentItemId: string,
  fromStep: IngestionStep = "extract"
): Promise<{ done: true } | { done: false; failedStep: IngestionStep }> {
  await ensureIngestionSchema();

  const startIdx = STEP_ORDER.indexOf(fromStep);
  if (startIdx < 0) {
    throw new Error(`Invalid start step: ${fromStep}`);
  }

  // Mark item as processing
  if (fromStep === "extract") {
    await pool.query(
      `UPDATE content_items SET ingestion_status = 'processing' WHERE id = $1`,
      [contentItemId]
    );
  }

  await pool.query(
    `DELETE FROM ingestion_log
     WHERE content_item_id = $1
       AND step = ANY($2::varchar[])`,
    [contentItemId, STEP_ORDER.slice(startIdx)]
  );

  const itemRes = await pool.query(
    `SELECT id, title, description, source_url, published_at, platform_content_id, platform
     FROM content_items WHERE id = $1 AND creator_id = $2`,
    [contentItemId, creatorId]
  );
  const item = itemRes.rows[0];
  if (!item) throw new Error("Content item not found");

  const logger: StepLogger = (step, status, details, errorMessage) =>
    logStep(creatorId, contentItemId, step, status, details, errorMessage);

  let currentStep: IngestionStep = fromStep;
  const tmpDir = path.join(os.tmpdir(), "onlycontent_media", item.platform_content_id);

  try {
    let mediaChunks: string[] = []; // Physical file paths to video chunks
    let embeddings: number[][] = [];
    let fileUris: string[] = []; // Gemini API File URIs

    if (startIdx <= STEP_ORDER.indexOf("extract")) {
      currentStep = "extract";
      await logger("extract", "started", { title: item.title });
      
      // We will download the physical video for full multimodal processing
      if (item.platform === "youtube") {
        const downloadedPath = await downloadVideo(item.source_url, tmpDir, item.platform_content_id);
        (item as any)._downloadedPath = downloadedPath;
        await logger("extract", "completed", { downloadedPath });
      } else {
        // Fallback for non-video items or instagram pending
        const textParts = [item.title, item.description].filter(Boolean);
        const fullText = textParts.join("\n\n");
        (item as any)._fullText = fullText;
        await logger("extract", "completed", { charCount: fullText.length });
      }
    }

    if (startIdx <= STEP_ORDER.indexOf("chunk")) {
      currentStep = "chunk";
      await logger("chunk", "started");
      const downloadedPath = (item as any)._downloadedPath;
      if (downloadedPath) {
        // Segment video into 60s chunks for inline multimodal embedding
        mediaChunks = await splitVideo(downloadedPath, 60);
        await logger("chunk", "completed", { chunkCount: mediaChunks.length, type: "video" });
      } else {
        // Text chunk fallback
        const fullText = (item as any)._fullText || item.title;
        mediaChunks = chunkText(fullText); // treat these as text chunks
        await logger("chunk", "completed", { chunkCount: mediaChunks.length, type: "text" });
      }
    }

    if (startIdx <= STEP_ORDER.indexOf("embed")) {
      // For this prototype implementation, if we skipped chunk step we fail the pipeline,
      // as storing local tmp paths in DB across restarts is flaky.
      if (mediaChunks.length === 0) {
         throw new Error("Cannot restart from embed step when chunking physical media files.");
      }

      currentStep = "embed";
      await logger("embed", "started", { chunkCount: mediaChunks.length });
      
      if (mediaChunks[0] && mediaChunks[0].endsWith(".mp4")) {
        // Video native multimodal embedding path (via inlineData)
        for (let i = 0; i < mediaChunks.length; i++) {
          const chunkPath = mediaChunks[i];
          const vector = await embedMedia(chunkPath, "video/mp4", `Title: ${item.title} (Part ${i + 1})`);
          embeddings.push(vector);
        }
      } else {
        // Text embedding path
        const embeddingInputs = mediaChunks.map(chunk => `title: ${item.title} | text: ${chunk}`);
        embeddings = await embedTexts(embeddingInputs);
      }
      
      await logger("embed", "completed", {
        chunkCount: mediaChunks.length,
        dimensions: embeddings[0]?.length ?? 0,
      });
    }

    if (startIdx <= STEP_ORDER.indexOf("upsert")) {
      currentStep = "upsert";
      await logger("upsert", "started");
      await pool.query(`DELETE FROM content_chunks WHERE content_item_id = $1`, [
        contentItemId,
      ]);
      
      for (let i = 0; i < mediaChunks.length; i++) {
        const isVideo = mediaChunks[i] && mediaChunks[i].endsWith(".mp4");
        
        // chunk_text holds either the actual text OR video chunk metadata
        const chunkData = isVideo ? `[Video Chunk ${i + 1}/${mediaChunks.length}] ${item.title}` : mediaChunks[i];
        const sourceType = isVideo ? "video_chunk" : "description";
        
        const embeddingVector = embeddings[i] ? `[${embeddings[i].join(",")}]` : null;
        
        await pool.query(
          `INSERT INTO content_chunks (
             content_item_id, creator_id, source_type, chunk_text,
             embedding_input, embedding, source_url, chunk_index, post_date
           ) VALUES ($1, $2, $3, $4, $5, $6::vector, $7, $8, $9)`,
          [
            contentItemId,
            creatorId,
            sourceType,
            chunkData,
            `Part ${i + 1} of ${item.title}`,
            embeddingVector,
            item.source_url,
            i,
            item.published_at,
          ]
        );
      }
      await logger("upsert", "completed", { chunksWritten: mediaChunks.length });
    }

    await pool.query(
      `UPDATE content_items SET ingestion_status = 'done', ingested_at = NOW() WHERE id = $1`,
      [contentItemId]
    );
    
    // Clean up temp media files
    await cleanupMediaDir(tmpDir);
    
    return { done: true };
  } catch (error: any) {
    console.error(`[pipeline] Failed processing item ${contentItemId} at step ${currentStep}:`, error);
    await cleanupMediaDir(tmpDir); // Ensure cleanup on error
    const message = error?.message || error?.toString() || "Processing failed";
    await logger(currentStep, "failed", {}, message);
    await pool.query(
      `UPDATE content_items SET ingestion_status = 'failed' WHERE id = $1`,
      [contentItemId]
    );
    return { done: false, failedStep: currentStep };
  }
}

/**
 * Process up to `limit` pending content items for a creator. Used by the
 * background ingestion run; per-item events are emitted via logStep.
 */
async function processPendingItems(creatorId: string, limit = 10): Promise<number> {
  const pending = await pool.query(
    `SELECT id FROM content_items
     WHERE creator_id = $1 AND ingestion_status = 'pending'
     ORDER BY published_at DESC NULLS LAST
     LIMIT $2`,
    [creatorId, limit]
  );

  let processed = 0;
  for (const row of pending.rows) {
    const result = await processContentItem(creatorId, row.id, "extract");
    if (result.done) processed += 1;
  }
  return processed;
}

/**
 * Run ingestion for a creator. The `runYouTubeIngestion` and
 * `runInstagramIngestion` wrappers both call this. Returns a promise
 * that resolves when the run completes — callers should NOT await this
 * from inside a request handler if they want the API to return quickly.
 */
async function runIngestion(
  creatorId: string,
  platform: "youtube" | "instagram",
  fetchVideos: (creator: { platform_id: string }) => Promise<
    Array<{
      platformContentId: string;
      title: string;
      description: string;
      sourceUrl: string;
      publishedAt: string | null;
    }>
  >,
  insertPlaceholder: (creator: { platform_url?: string }) => Promise<number>
): Promise<{ queued: number; processed: number }> {
  await ensureIngestionSchema();

  const creatorRes = await pool.query(
    `SELECT id, platform_id, platform_type, display_name, platform_url FROM creators WHERE id = $1`,
    [creatorId]
  );
  const creator = creatorRes.rows[0];
  if (!creator) throw new Error("Creator not found");
  if (creator.platform_type !== platform) {
    throw new Error(`Creator is not a ${platform} account`);
  }

  await setCreatorSyncStatus(creatorId, "syncing");

  try {
    let queued = 0;

    if (platform === "youtube") {
      const videos = await fetchVideos(creator);
      for (const video of videos) {
        const insert = await pool.query(
          `INSERT INTO content_items (
             creator_id, platform, platform_content_id, content_type,
             title, description, source_url, published_at, ingestion_status
           )
           VALUES ($1, 'youtube', $2, 'video', $3, $4, $5, $6, 'pending')
           ON CONFLICT (platform, platform_content_id) DO UPDATE SET
             title = EXCLUDED.title,
             description = EXCLUDED.description,
             source_url = EXCLUDED.source_url
           RETURNING id, ingestion_status`,
          [
            creatorId,
            video.platformContentId,
            video.title,
            video.description,
            video.sourceUrl,
            video.publishedAt,
          ]
        );
        if (insert.rows[0].ingestion_status === "pending") queued += 1;
      }
    } else if (platform === "instagram") {
      queued = await insertPlaceholder(creator);
    }

    const processed = await processPendingItems(creatorId);

    await pool.query(
      `UPDATE creators SET sync_status = 'idle', last_synced_at = NOW(), updated_at = NOW() WHERE id = $1`,
      [creatorId]
    );
    emit({ type: "sync", creatorId, status: "idle" });

    return { queued, processed };
  } catch (error) {
    await setCreatorSyncStatus(creatorId, "error");
    throw error;
  }
}

export async function runYouTubeIngestion(creatorId: string) {
  return runIngestion(creatorId, "youtube", async (creator) => {
    const videos = await fetchChannelVideos(creator.platform_id, 20);
    return videos.map((v) => ({
      platformContentId: v.platformContentId,
      title: v.title,
      description: v.description,
      sourceUrl: v.sourceUrl,
      publishedAt: v.publishedAt,
    }));
  }, async () => 0);
}

export async function runInstagramIngestion(creatorId: string) {
  return runIngestion(creatorId, "instagram", async () => [], async (creator) => {
    const insert = await pool.query(
      `INSERT INTO content_items (
         creator_id, platform, platform_content_id, content_type,
         title, description, source_url, ingestion_status
       )
       VALUES ($1, 'instagram', $2, 'post', $3, $4, $5, 'pending')
       ON CONFLICT (platform, platform_content_id) DO NOTHING
       RETURNING id`,
      [
        creatorId,
        `ig-sync-${Date.now()}`,
        "Instagram sync placeholder",
        "Full Instagram media ingestion runs after Graph API integration.",
        creator.platform_url ?? "https://instagram.com",
      ]
    );
    return insert.rowCount ?? 0;
  });
}

/**
 * Retry processing for a single content item starting from `step`.
 * Validates step and content_item ownership; emits events the same way
 * a fresh run does.
 */
export async function retryFromStep(
  contentItemId: string,
  step: IngestionStep
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!isValidStep(step)) {
    return { ok: false, error: `Invalid step: ${step}` };
  }

  await ensureIngestionSchema();

  const itemRes = await pool.query(
    `SELECT creator_id FROM content_items WHERE id = $1`,
    [contentItemId]
  );
  if (itemRes.rowCount === 0) {
    return { ok: false, error: "Content item not found" };
  }
  const creatorId: string = itemRes.rows[0].creator_id;

  await processContentItem(creatorId, contentItemId, step);
  return { ok: true };
}

export async function getIngestionStatus(creatorIds?: string[]) {
  await ensureIngestionSchema();

  const creatorsQuery = creatorIds?.length
    ? `SELECT id, platform_type, display_name, platform_url, sync_status, last_synced_at
       FROM creators WHERE id = ANY($1::uuid[]) ORDER BY platform_type`
    : `SELECT id, platform_type, display_name, platform_url, sync_status, last_synced_at
       FROM creators ORDER BY created_at DESC`;

  const creatorsRes = await pool.query(
    creatorsQuery,
    creatorIds?.length ? [creatorIds] : []
  );

  const platforms = await Promise.all(
    creatorsRes.rows.map(async (creator) => {
      const statsRes = await pool.query(
        `SELECT
           COUNT(*) FILTER (WHERE ingestion_status = 'done') AS done_count,
           COUNT(*) FILTER (WHERE ingestion_status = 'pending') AS pending_count,
           COUNT(*) FILTER (WHERE ingestion_status = 'processing') AS processing_count,
           COUNT(*) FILTER (WHERE ingestion_status = 'failed') AS failed_count,
           COUNT(*) AS total_count
         FROM content_items WHERE creator_id = $1`,
        [creator.id]
      );

      const chunksRes = await pool.query(
        `SELECT COUNT(*) AS chunk_count FROM content_chunks WHERE creator_id = $1`,
        [creator.id]
      );

      const logsRes = await pool.query(
        `SELECT il.id, il.step, il.status, il.error_message, il.details, il.created_at,
                ci.title AS content_title
         FROM ingestion_log il
         LEFT JOIN content_items ci ON ci.id = il.content_item_id
         WHERE il.creator_id = $1
         ORDER BY il.created_at DESC
         LIMIT 30`,
        [creator.id]
      );

      const stats = statsRes.rows[0];
      const total = parseInt(stats.total_count, 10) || 0;
      const done = parseInt(stats.done_count, 10) || 0;

      return {
        creatorId: creator.id,
        platformType: creator.platform_type,
        displayName: creator.display_name,
        platformUrl: creator.platform_url,
        syncStatus: creator.sync_status,
        lastSyncedAt: creator.last_synced_at,
        contentStats: {
          total,
          done,
          pending: parseInt(stats.pending_count, 10) || 0,
          processing: parseInt(stats.processing_count, 10) || 0,
          failed: parseInt(stats.failed_count, 10) || 0,
          progress: total > 0 ? Math.round((done / total) * 100) : 0,
          chunkCount: parseInt(chunksRes.rows[0].chunk_count, 10) || 0,
        },
        recentLogs: logsRes.rows.map((log) => ({
          id: log.id,
          step: log.step,
          status: log.status,
          errorMessage: log.error_message,
          contentTitle: log.content_title,
          createdAt: log.created_at,
        })),
      };
    })
  );

  return { platforms };
}

export { isValidStep };
