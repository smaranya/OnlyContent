import { NextRequest, NextResponse } from "next/server";
import { pool } from "@/lib/db";
import { resolveYouTubeChannel } from "@/lib/youtube";
import { fetchChannelVideos } from "@/lib/ingest";

export const dynamic = "force-dynamic";

/**
 * POST /api/youtube/connect
 *
 * Accepts a YouTube channel URL, @handle, or channel ID.
 * Fetches public metadata via YouTube Data API v3,
 * then upserts into the `creators` table in Neon.
 *
 * Request body: { "input": "https://youtube.com/@mkbhd" }
 */
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { input } = body;

    if (!input || typeof input !== "string") {
      return NextResponse.json(
        { error: "Missing or invalid 'input' field. Provide a YouTube channel URL, @handle, or channel ID." },
        { status: 400 }
      );
    }

    // 1. Resolve channel metadata from YouTube Data API
    const channel = await resolveYouTubeChannel(input);

    // 2. Upsert into creators table
    const result = await pool.query(
      `INSERT INTO creators (platform_type, platform_id, display_name, platform_url, sync_status, created_at, updated_at)
       VALUES ($1, $2, $3, $4, 'idle', NOW(), NOW())
       ON CONFLICT (platform_type, platform_id)
       DO UPDATE SET
         display_name = EXCLUDED.display_name,
         platform_url = EXCLUDED.platform_url,
         updated_at = NOW()
       RETURNING id, platform_type, platform_id, display_name, platform_url, sync_status, created_at`,
      [
        "youtube",
        channel.platformId,
        channel.displayName,
        channel.platformUrl,
      ]
    );

    const creator = result.rows[0];

    // 3. Immediately fetch recent videos and insert them as 'pending' 
    // so they show up in the preview UI for selection.
    try {
      const videos = await fetchChannelVideos(channel.platformId, 20);
      for (const video of videos) {
        await pool.query(
          `INSERT INTO content_items (
             creator_id, platform, platform_content_id, content_type,
             title, description, source_url, published_at, ingestion_status
           )
           VALUES ($1, 'youtube', $2, 'video', $3, $4, $5, $6, 'pending')
           ON CONFLICT (platform, platform_content_id) DO UPDATE SET
             title = EXCLUDED.title,
             description = EXCLUDED.description,
             source_url = EXCLUDED.source_url`,
          [
            creator.id,
            video.platformContentId,
            video.title,
            video.description,
            video.sourceUrl,
            video.publishedAt,
          ]
        );
      }
    } catch (e) {
      console.error("Failed to fetch initial videos for preview:", e);
    }

    return NextResponse.json({
      success: true,
      creator: {
        id: creator.id,
        platformType: creator.platform_type,
        platformId: creator.platform_id,
        displayName: creator.display_name,
        platformUrl: creator.platform_url,
        syncStatus: creator.sync_status,
      },
      channel: {
        description: channel.description,
        thumbnailUrl: channel.thumbnailUrl,
        subscriberCount: channel.subscriberCount,
        videoCount: channel.videoCount,
      },
    });
  } catch (error: unknown) {
    console.error("YouTube connect error:", error);

    const message = error instanceof Error ? error.message : "Internal server error";
    const status = message.includes("Could not parse")
      ? 400
      : message.includes("No YouTube channel found")
        ? 404
        : 500;

    return NextResponse.json({ error: message }, { status });
  }
}
