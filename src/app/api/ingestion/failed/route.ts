import { NextRequest, NextResponse } from "next/server";
import { pool } from "@/lib/db";
import { ensureIngestionSchema } from "@/lib/schema";
import { categorizeError, categoryMeta, type FailureCategory } from "@/lib/ingestion-failure";
import type { IngestionStep } from "@/lib/events";

export const dynamic = "force-dynamic";

/**
 * GET /api/ingestion/failed?creatorId=<id>
 *
 * Returns one row per content_item whose latest failed step is a `failed`
 * ingestion_log row, plus the categorized reason and suggested action
 * for the UI's recovery region.
 */
export async function GET(request: NextRequest) {
  try {
    await ensureIngestionSchema();

    const { searchParams } = request.nextUrl;
    const creatorId = searchParams.get("creatorId");

    // We want the *latest* failure per content_item. Use DISTINCT ON.
    const params: unknown[] = [];
    let where = "";
    if (creatorId) {
      params.push(creatorId);
      where = "WHERE il.creator_id = $1";
    }

    const res = await pool.query(
      `SELECT DISTINCT ON (il.content_item_id)
              il.id AS log_id,
              il.content_item_id,
              il.creator_id,
              il.step,
              il.error_message,
              il.details,
              il.created_at,
              ci.title,
              ci.source_url,
              ci.platform
       FROM ingestion_log il
       JOIN content_items ci ON ci.id = il.content_item_id
       ${where}
         AND il.status = 'failed'
       ORDER BY il.content_item_id, il.created_at DESC`,
      params
    );

    const failed = res.rows.map((row) => {
      const step = row.step as IngestionStep;
      const category: FailureCategory = categorizeError(step, row.error_message);
      const meta = categoryMeta[category];
      return {
        logId: row.log_id,
        contentItemId: row.content_item_id,
        creatorId: row.creator_id,
        platform: row.platform,
        title: row.title ?? "Untitled",
        sourceUrl: row.source_url,
        failedStep: step,
        rawError: row.error_message,
        details: row.details ?? {},
        failedAt: row.created_at,
        category,
        categoryLabel: meta.label,
        message: meta.message,
        suggestedAction: meta.suggestedAction,
      };
    });

    return NextResponse.json({ failed });
  } catch (error: unknown) {
    console.error("Ingestion failed error:", error);
    const message = error instanceof Error ? error.message : "Internal server error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
