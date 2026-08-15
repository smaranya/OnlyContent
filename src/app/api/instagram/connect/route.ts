import { NextRequest, NextResponse } from "next/server";
import { pool } from "@/lib/db";

export const dynamic = "force-dynamic";

/**
 * GET /api/instagram/connect
 * Returns Meta OAuth URL when configured.
 *
 * POST /api/instagram/connect
 * Stores a connected Instagram creator after OAuth (or demo connect).
 */
export async function GET() {
  const appId = process.env.META_APP_ID;
  const redirectUri =
    process.env.META_REDIRECT_URI ??
    `${process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000"}/api/instagram/callback`;

  if (!appId) {
    return NextResponse.json({
      configured: false,
      message: "Set META_APP_ID and META_APP_SECRET in .env.local to enable Instagram OAuth.",
    });
  }

  const scopes = [
    "instagram_basic",
    "instagram_manage_insights",
    "pages_show_list",
    "pages_read_engagement",
  ].join(",");

  const authUrl =
    `https://www.facebook.com/v21.0/dialog/oauth?` +
    `client_id=${appId}&redirect_uri=${encodeURIComponent(redirectUri)}` +
    `&scope=${encodeURIComponent(scopes)}&response_type=code`;

  return NextResponse.json({ configured: true, authUrl });
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { username, displayName } = body;

    if (!username || typeof username !== "string") {
      return NextResponse.json(
        { error: "Instagram username is required" },
        { status: 400 }
      );
    }

    const handle = username.replace(/^@/, "").trim();
    const platformId = `ig_${handle.toLowerCase()}`;

    const result = await pool.query(
      `INSERT INTO creators (platform_type, platform_id, display_name, platform_url, sync_status, created_at, updated_at)
       VALUES ($1, $2, $3, $4, 'idle', NOW(), NOW())
       ON CONFLICT (platform_type, platform_id)
       DO UPDATE SET
         display_name = EXCLUDED.display_name,
         platform_url = EXCLUDED.platform_url,
         updated_at = NOW()
       RETURNING id, platform_type, platform_id, display_name, platform_url, sync_status`,
      [
        "instagram",
        platformId,
        displayName ?? handle,
        `https://instagram.com/${handle}`,
      ]
    );

    const creator = result.rows[0];

    return NextResponse.json({
      success: true,
      creator: {
        id: creator.id,
        platformType: creator.platform_type,
        platformId: creator.platform_id,
        displayName: creator.display_name,
        platformUrl: creator.platform_url,
        syncStatus: creator.sync_status,
        oauthPending: !process.env.META_APP_ID,
      },
    });
  } catch (error: unknown) {
    console.error("Instagram connect error:", error);
    const message = error instanceof Error ? error.message : "Internal server error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
