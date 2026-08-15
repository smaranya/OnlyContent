import { NextRequest, NextResponse } from "next/server";
import { getIngestionStatus } from "@/lib/pipeline";

export const dynamic = "force-dynamic";

/**
 * GET /api/dashboard/status?youtubeId=&instagramId=
 * Returns platform stats + recent ingestion logs for dashboard polling.
 */
export async function GET(request: NextRequest) {
  try {
    const { searchParams } = request.nextUrl;
    const ids = [
      searchParams.get("youtubeId"),
      searchParams.get("instagramId"),
    ].filter(Boolean) as string[];

    const status = await getIngestionStatus(ids.length ? ids : undefined);
    return NextResponse.json(status);
  } catch (error: unknown) {
    console.error("Dashboard status error:", error);
    const message = error instanceof Error ? error.message : "Internal server error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
