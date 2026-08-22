import { NextRequest, NextResponse } from "next/server";
import { pool } from "@/lib/db";
import { ensureIngestionSchema } from "@/lib/schema";
import { emit } from "@/lib/events";
import { processContentItem } from "@/lib/pipeline";

export const dynamic = "force-dynamic";

interface BackgroundRun {
  creatorId: string;
  platform: "youtube" | "instagram";
  startedAt: number;
}

declare global {
  // eslint-disable-next-line no-var
  var __oc_ingest_runs: Set<BackgroundRun> | undefined;
  // eslint-disable-next-line no-var
  var __oc_ingest_completed: Map<string, BackgroundRun> | undefined;
}

const runs = (globalThis.__oc_ingest_runs ??= new Set<BackgroundRun>());
const completed = (globalThis.__oc_ingest_completed ??= new Map<string, BackgroundRun>());

function startKey(creatorId: string, platform: string): string {
  return `${creatorId}:${platform}`;
}

function isRunActive(creatorId: string, platform: string): boolean {
  for (const run of runs) {
    if (run.creatorId === creatorId && run.platform === platform) return true;
  }
  return false;
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { creatorId, platform, contentItemIds } = body;

    if (!creatorId || typeof creatorId !== "string") {
      return NextResponse.json({ error: "creatorId is required" }, { status: 400 });
    }

    let idsToProcess: string[] = Array.isArray(contentItemIds) ? contentItemIds : [];

    // If no specific IDs provided, default to all 'pending' items
    if (idsToProcess.length === 0) {
      await ensureIngestionSchema();
      const pendingRes = await pool.query(
        `SELECT id FROM content_items WHERE creator_id = $1 AND ingestion_status = 'pending'`,
        [creatorId]
      );
      idsToProcess = pendingRes.rows.map(r => r.id);
    }

    if (idsToProcess.length === 0) {
      return NextResponse.json({ error: "No pending content found to ingest." }, { status: 400 });
    }

    const key = startKey(creatorId, platform);
    if (isRunActive(creatorId, platform)) {
      return NextResponse.json(
        { error: "Ingestion already running for this creator/platform" },
        { status: 409 }
      );
    }

    const run: BackgroundRun = { creatorId, platform, startedAt: Date.now() };
    runs.add(run);

    // Run ingestion in the background for the selected items
    const work = (async () => {
      await ensureIngestionSchema();
      await pool.query(
        `UPDATE creators SET sync_status = 'syncing', updated_at = NOW() WHERE id = $1`,
        [creatorId]
      );
      emit({ type: "sync", creatorId, status: "syncing" });

      try {
        for (const itemId of idsToProcess) {
          // Process item (this handles downloading video, chunking, and Gemini embedding)
          await processContentItem(creatorId, itemId, "extract");
        }
      } finally {
        await pool.query(
          `UPDATE creators SET sync_status = 'idle', last_synced_at = NOW(), updated_at = NOW() WHERE id = $1`,
          [creatorId]
        );
        emit({ type: "sync", creatorId, status: "idle" });
      }
    })();

    void work
      .then(() => console.log(`[ingest] ${key} done`))
      .catch((err) => console.error(`[ingest] ${key} failed:`, err))
      .finally(() => {
        runs.delete(run);
        completed.set(key, run);
      });

    return NextResponse.json(
      { success: true, status: "started", creatorId, platform },
      { status: 202 }
    );
  } catch (error: unknown) {
    console.error("Ingest start error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
