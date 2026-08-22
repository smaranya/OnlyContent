import { NextRequest, NextResponse } from "next/server";
import { retryFromStep } from "@/lib/pipeline";
import { STEP_ORDER, type IngestionStep } from "@/lib/events";

export const dynamic = "force-dynamic";

/**
 * POST /api/ingestion/retry-from-step
 * Body: { contentItemId: string, step: "extract" | "chunk" | "embed" | "upsert" }
 *
 * Re-runs the DAG starting from `step` for the given content_item.
 * Events are emitted via the same pipeline emitter, so SSE subscribers
 * see the new run in real time.
 */
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { contentItemId, step } = body;

    if (!contentItemId || typeof contentItemId !== "string") {
      return NextResponse.json({ error: "contentItemId is required" }, { status: 400 });
    }

    if (!step || !STEP_ORDER.includes(step as IngestionStep)) {
      return NextResponse.json(
        { error: `step must be one of ${STEP_ORDER.join(", ")}` },
        { status: 400 }
      );
    }

    const result = await retryFromStep(contentItemId, step as IngestionStep);
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: 404 });
    }

    return NextResponse.json(
      { ok: true, contentItemId, step },
      { status: 202 }
    );
  } catch (error: unknown) {
    console.error("Retry-from-step error:", error);
    const message = error instanceof Error ? error.message : "Internal server error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
