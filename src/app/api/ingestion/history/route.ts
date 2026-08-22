import { NextRequest, NextResponse } from "next/server";
import { pool } from "@/lib/db";
import { ensureIngestionSchema } from "@/lib/schema";

export const dynamic = "force-dynamic";

/**
 * GET /api/ingestion/history
 * Query params:
 *   creatorId?: string
 *   platform?:  "youtube" | "instagram"
 *   status?:    "started" | "completed" | "failed"
 *   step?:      "extract" | "chunk" | "embed" | "upsert"
 *   from?:      ISO timestamp
 *   to?:        ISO timestamp
 *   q?:         free-text search on content title
 *   page?:      1-indexed page (default 1)
 *   pageSize?:  default 25, max 100
 */
export async function GET(request: NextRequest) {
  try {
    await ensureIngestionSchema();

    const { searchParams } = request.nextUrl;
    const creatorId = searchParams.get("creatorId");
    const platform = searchParams.get("platform");
    const status = searchParams.get("status");
    const step = searchParams.get("step");
    const from = searchParams.get("from");
    const to = searchParams.get("to");
    const q = searchParams.get("q");
    const page = Math.max(1, parseInt(searchParams.get("page") ?? "1", 10) || 1);
    const pageSize = Math.min(100, Math.max(1, parseInt(searchParams.get("pageSize") ?? "25", 10) || 25));

    const where: string[] = [];
    const params: unknown[] = [];

    if (creatorId) {
      params.push(creatorId);
      where.push(`il.creator_id = $${params.length}::uuid`);
    }
    if (platform) {
      params.push(platform);
      where.push(`ci.platform = $${params.length}`);
    }
    if (status) {
      params.push(status);
      where.push(`il.status = $${params.length}`);
    }
    if (step) {
      params.push(step);
      where.push(`il.step = $${params.length}`);
    }
    if (from) {
      params.push(from);
      where.push(`il.created_at >= $${params.length}`);
    }
    if (to) {
      params.push(to);
      where.push(`il.created_at <= $${params.length}`);
    }
    if (q) {
      params.push(`%${q}%`);
      where.push(`ci.title ILIKE $${params.length}`);
    }

    const whereClause = where.length ? `WHERE ${where.join(" AND ")}` : "";

    // Count first.
    const countRes = await pool.query(
      `SELECT COUNT(*) AS total
       FROM ingestion_log il
       LEFT JOIN content_items ci ON ci.id = il.content_item_id
       ${whereClause}`,
      params
    );
    const total = parseInt(countRes.rows[0]?.total ?? "0", 10) || 0;

    // Then page.
    const offset = (page - 1) * pageSize;
    const pageParams = [...params, pageSize, offset];
    const sizeIdx = params.length + 1;
    const offsetIdx = params.length + 2;

    const pageRes = await pool.query(
      `SELECT il.id, il.step, il.status, il.error_message, il.details, il.created_at,
              ci.id AS content_item_id, ci.title, ci.source_url, ci.platform
       FROM ingestion_log il
       LEFT JOIN content_items ci ON ci.id = il.content_item_id
       ${whereClause}
       ORDER BY il.created_at DESC
       LIMIT $${sizeIdx} OFFSET $${offsetIdx}`,
      pageParams
    );

    return NextResponse.json({
      total,
      page,
      pageSize,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
      rows: pageRes.rows.map((row) => ({
        id: row.id,
        step: row.step,
        status: row.status,
        errorMessage: row.error_message,
        details: row.details ?? {},
        createdAt: row.created_at,
        contentItemId: row.content_item_id,
        contentTitle: row.title,
        sourceUrl: row.source_url,
        platform: row.platform,
      })),
    });
  } catch (error: unknown) {
    console.error("Ingestion history error:", error);
    const message = error instanceof Error ? error.message : "Internal server error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
