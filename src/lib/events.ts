import { EventEmitter } from "node:events";

/**
 * Module-level EventEmitter used by the ingestion pipeline to broadcast
 * step-level events to SSE subscribers. Lives in module scope so the
 * pipeline, SSE route, and any other consumer share one emitter instance
 * across the Next.js process lifetime.
 *
 * For multi-instance deployments, swap to Postgres LISTEN/NOTIFY.
 */

export type IngestionStep = "extract" | "chunk" | "embed" | "upsert";
export type LogStatus = "started" | "completed" | "failed";
export type SyncStatus = "idle" | "syncing" | "error";

export const STEP_ORDER: IngestionStep[] = ["extract", "chunk", "embed", "upsert"];

export function isIngestionStep(value: string): value is IngestionStep {
  return STEP_ORDER.includes(value as IngestionStep);
}

export interface LogEvent {
  type: "log";
  creatorId: string;
  contentItemId: string | null;
  step: IngestionStep;
  status: LogStatus;
  errorMessage: string | null;
  details: Record<string, unknown>;
  contentTitle: string | null;
  createdAt: string;
}

export interface SyncEvent {
  type: "sync";
  creatorId: string;
  status: SyncStatus;
}

export type PipelineEvent = LogEvent | SyncEvent;

declare global {
  // eslint-disable-next-line no-var
  var __oc_pipeline_emitter: EventEmitter | undefined;
}

function getEmitter(): EventEmitter {
  if (!globalThis.__oc_pipeline_emitter) {
    const emitter = new EventEmitter();
    // SSE connections + retries can pile up listeners during a long run.
    emitter.setMaxListeners(50);
    globalThis.__oc_pipeline_emitter = emitter;
  }
  return globalThis.__oc_pipeline_emitter;
}

/** Emit a pipeline event to all SSE subscribers. */
export function emit(event: PipelineEvent): void {
  getEmitter().emit("event", event);
}

/**
 * Subscribe to pipeline events. Returns an unsubscribe function.
 * The handler is called once per event; errors in the handler are
 * isolated so one bad subscriber doesn't break others.
 */
export function subscribe(handler: (event: PipelineEvent) => void): () => void {
  const emitter = getEmitter();
  const wrapped = (event: PipelineEvent) => {
    try {
      handler(event);
    } catch (err) {
      console.error("[pipeline-events] subscriber error:", err);
    }
  };
  emitter.on("event", wrapped);
  return () => emitter.off("event", wrapped);
}
