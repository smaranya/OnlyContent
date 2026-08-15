import { NextRequest, NextResponse } from "next/server";
import { pool } from "@/lib/db";
import { ensureIngestionSchema } from "@/lib/schema";

export const dynamic = "force-dynamic";

/**
 * GET /api/ingestion/preview?creatorId=<id>
 * Fetches the latest 50 content items that are 'pending' ingestion.
 * Used by the UI to let the user select which items to actually ingest.
 */
export async function GET(request: NextRequest) {
  try {
    const { searchParams } = request.nextUrl;
    const creatorId = searchParams.get("creatorId");

    if (!creatorId) {
      return NextResponse.json({ error: "creatorId is required" }, { status: 400 });
    }

    await ensureIngestionSchema();

    const itemsRes = await pool.query(
      `SELECT id, platform, platform_content_id, content_type, title, source_url, published_at
       FROM content_items 
       WHERE creator_id = $1 AND ingestion_status = 'pending'
       ORDER BY published_at DESC NULLS LAST
       LIMIT 50`,
      [creatorId]
    );

    // Build thumbnail URLs based on platform and content_id
    const items = itemsRes.rows.map(item => {
      let thumbnailUrl = "";
      if (item.platform === "youtube") {
        thumbnailUrl = `https://img.youtube.com/vi/${item.platform_content_id}/mqdefault.jpg`;
      }

      return {
        id: item.id,
        platform: item.platform,
        contentType: item.content_type,
        title: item.title || "Untitled",
        sourceUrl: item.source_url,
        publishedAt: item.published_at,
        thumbnailUrl
      };
    });

    return NextResponse.json({ items });
  } catch (error) {
    console.error("Failed to fetch ingestion preview:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
