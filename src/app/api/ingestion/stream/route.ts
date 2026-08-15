import { NextRequest } from "next/server";
import { subscribe, type PipelineEvent } from "@/lib/events";

export const dynamic = "force-dynamic";
// SSE responses must not be buffered or cached.
export const runtime = "nodejs";

/**
 * GET /api/ingestion/stream?creatorId=<id>
 *
 * Server-Sent Events stream of pipeline events (log rows + sync status changes).
 * Filters by creatorId if provided. Heartbeat every 25s to keep proxies alive.
 */
export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const creatorId = searchParams.get("creatorId");

  const encoder = new TextEncoder();
  let unsubscribe: (() => void) | null = null;
  let heartbeat: ReturnType<typeof setInterval> | null = null;
  let closed = false;

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const send = (data: string) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(data));
        } catch {
          // controller may already be closed; ignore
        }
      };

      // Initial comment so the client knows the stream is open.
      send(`: stream open\n\n`);

      unsubscribe = subscribe((event: PipelineEvent) => {
        if (creatorId && event.creatorId !== creatorId) return;
        send(`data: ${JSON.stringify(event)}\n\n`);
      });

      heartbeat = setInterval(() => {
        send(`: heartbeat ${Date.now()}\n\n`);
      }, 25000);

      // If the client aborts, close cleanly.
      const signal = request.signal;
      if (signal) {
        signal.addEventListener("abort", () => {
          if (closed) return;
          closed = true;
          if (unsubscribe) unsubscribe();
          if (heartbeat) clearInterval(heartbeat);
          try {
            controller.close();
          } catch {
            /* already closed */
          }
        });
      }
    },
    cancel() {
      closed = true;
      if (unsubscribe) unsubscribe();
      if (heartbeat) clearInterval(heartbeat);
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
