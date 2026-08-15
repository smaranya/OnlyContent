"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  CREATOR_NICHES,
  type CreatorProfile,
} from "@/lib/onboarding";

interface FailedItem {
  logId: string;
  contentItemId: string;
  creatorId: string;
  platform: string;
  title: string;
  sourceUrl: string | null;
  failedStep: "extract" | "chunk" | "embed" | "upsert";
  rawError: string | null;
  failedAt: string;
  category: string;
  categoryLabel: string;
  message: string;
  suggestedAction: string;
}

interface HistoryRow {
  id: string;
  step: string;
  status: string;
  errorMessage: string | null;
  details: Record<string, unknown>;
  createdAt: string;
  contentItemId: string | null;
  contentTitle: string | null;
  sourceUrl: string | null;
  platform: string | null;
}

interface ConnectedPlatform {
  creatorId: string;
  platform: "youtube" | "instagram";
  displayName: string;
}

interface IngestionLogsProps {
  profile: CreatorProfile | null;
}

const PIPELINE_STEPS = ["extract", "chunk", "embed", "upsert"] as const;
type Step = (typeof PIPELINE_STEPS)[number];

const STEPS_DISPLAY: Record<Step, string> = {
  extract: "Extract",
  chunk: "Chunk",
  embed: "Embed",
  upsert: "Upsert",
};

const STEP_STATUSES = ["started", "completed", "failed"] as const;
type StepStatus = (typeof STEP_STATUSES)[number];

interface LiveStepState {
  status: "idle" | StepStatus;
  contentTitle: string | null;
  logId: string;
  errorMessage: string | null;
  at: string;
}

interface LiveEvent {
  id: string;
  creatorId: string;
  contentItemId: string | null;
  step: Step;
  status: StepStatus;
  errorMessage: string | null;
  details: Record<string, unknown>;
  contentTitle: string | null;
  createdAt: string;
}

function formatTime(iso: string): string {
  return new Date(iso).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

function isStep(value: string): value is Step {
  return (PIPELINE_STEPS as readonly string[]).includes(value);
}

function isStatus(value: string): value is StepStatus {
  return (STEP_STATUSES as readonly string[]).includes(value);
}

const DEV_MODE_KEY = "oc_ingestion_dev_mode";

export default function IngestionLogs({ profile }: IngestionLogsProps) {
  const connectedPlatforms = useMemo<ConnectedPlatform[]>(() => {
    const list: ConnectedPlatform[] = [];
    if (profile?.youtubeCreatorId) {
      list.push({
        creatorId: profile.youtubeCreatorId,
        platform: "youtube",
        displayName: profile.displayName ?? "YouTube",
      });
    }
    if (profile?.instagramCreatorId) {
      list.push({
        creatorId: profile.instagramCreatorId,
        platform: "instagram",
        displayName: profile.displayName ?? "Instagram",
      });
    }
    return list;
  }, [profile]);

  const primary = connectedPlatforms[0];

  const [activePlatform, setActivePlatform] = useState<"youtube" | "instagram" | null>(
    primary?.platform ?? null
  );
  useEffect(() => {
    if (!activePlatform && primary) setActivePlatform(primary.platform);
  }, [activePlatform, primary]);

  const activeCreator = useMemo(
    () => connectedPlatforms.find((p) => p.platform === activePlatform) ?? null,
    [connectedPlatforms, activePlatform]
  );

  const [liveSteps, setLiveSteps] = useState<Record<Step, LiveStepState>>({
    extract: emptyStep(),
    chunk: emptyStep(),
    embed: emptyStep(),
    upsert: emptyStep(),
  });
  const [stream, setStream] = useState<LiveEvent[]>([]);
  const [failed, setFailed] = useState<FailedItem[]>([]);
  const [history, setHistory] = useState<HistoryRow[]>([]);
  const [historyTotal, setHistoryTotal] = useState(0);
  const [historyPage, setHistoryPage] = useState(1);
  const [historyTotalPages, setHistoryTotalPages] = useState(1);
  const [syncStatus, setSyncStatus] = useState<"idle" | "syncing" | "error">("idle");
  const [error, setError] = useState<string | null>(null);
  const [retryingId, setRetryingId] = useState<string | null>(null);
  const [filtersOnlyFailures, setFiltersOnlyFailures] = useState(false);
  const [panelEvent, setPanelEvent] = useState<LiveEvent | FailedItem | HistoryRow | null>(null);
  const [devMode, setDevMode] = useState(false);
  const [historyFilters, setHistoryFilters] = useState({
    platform: "all",
    status: "all",
    step: "all",
    range: "7d",
    q: "",
  });
  const [starting, setStarting] = useState(false);

  const eventSourceRef = useRef<EventSource | null>(null);

  // Dev mode: hydrate from localStorage once.
  useEffect(() => {
    if (typeof window === "undefined") return;
    const stored = window.localStorage.getItem(DEV_MODE_KEY);
    if (stored === "1") setDevMode(true);
  }, []);
  useEffect(() => {
    if (typeof window === "undefined") return;
    window.localStorage.setItem(DEV_MODE_KEY, devMode ? "1" : "0");
  }, [devMode]);

  // Fetch failed items on creator change.
  const fetchFailed = useCallback(async () => {
    if (!activeCreator) {
      setFailed([]);
      return;
    }
    try {
      const res = await fetch(
        `/api/ingestion/failed?creatorId=${encodeURIComponent(activeCreator.creatorId)}`
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to load failures");
      setFailed(Array.isArray(data.failed) ? data.failed : []);
    } catch (err) {
      console.error("[ingestion-logs] fetchFailed error:", err);
    }
  }, [activeCreator]);

  // Fetch history page.
  const fetchHistory = useCallback(
    async (page: number) => {
      if (!activeCreator) {
        setHistory([]);
        setHistoryTotal(0);
        setHistoryTotalPages(1);
        return;
      }
      const params = new URLSearchParams();
      params.set("creatorId", activeCreator.creatorId);
      if (historyFilters.platform !== "all") params.set("platform", historyFilters.platform);
      if (historyFilters.status !== "all") params.set("status", historyFilters.status);
      if (historyFilters.step !== "all") params.set("step", historyFilters.step);
      if (historyFilters.q) params.set("q", historyFilters.q);
      if (historyFilters.range !== "all") {
        const now = new Date();
        const from = new Date(now);
        if (historyFilters.range === "24h") from.setDate(from.getDate() - 1);
        else if (historyFilters.range === "7d") from.setDate(from.getDate() - 7);
        else if (historyFilters.range === "30d") from.setDate(from.getDate() - 30);
        params.set("from", from.toISOString());
      }
      params.set("page", String(page));
      params.set("pageSize", "25");
      try {
        const res = await fetch(`/api/ingestion/history?${params.toString()}`);
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Failed to load history");
        setHistory(Array.isArray(data.rows) ? data.rows : []);
        setHistoryTotal(data.total ?? 0);
        setHistoryTotalPages(data.totalPages ?? 1);
        setHistoryPage(data.page ?? page);
      } catch (err) {
        console.error("[ingestion-logs] fetchHistory error:", err);
      }
    },
    [activeCreator, historyFilters]
  );

  // Initial loads + refetch when creator or filters change.
  useEffect(() => {
    fetchFailed();
  }, [fetchFailed]);
  useEffect(() => {
    setHistoryPage(1);
    fetchHistory(1);
  }, [fetchHistory]);

  // SSE subscription.
  useEffect(() => {
    if (!activeCreator) return;
    if (typeof window === "undefined") return;
    const url = `/api/ingestion/stream?creatorId=${encodeURIComponent(activeCreator.creatorId)}`;
    const es = new EventSource(url);
    eventSourceRef.current = es;

    es.onmessage = (msg) => {
      try {
        const event = JSON.parse(msg.data) as
          | { type: "log"; creatorId: string; contentItemId: string | null; step: string; status: string; errorMessage: string | null; details: Record<string, unknown>; contentTitle: string | null; createdAt: string }
          | { type: "sync"; creatorId: string; status: "idle" | "syncing" | "error" };

        if (event.type === "sync") {
          setSyncStatus(event.status);
          if (event.status === "idle" || event.status === "error") {
            // Refresh derived state when a run finishes.
            void fetchFailed();
            void fetchHistory(historyPage);
          }
          return;
        }

        if (!isStep(event.step) || !isStatus(event.status)) return;

        const stepKey: Step = event.step;
        const statusKey: StepStatus = event.status;

        const liveEvent: LiveEvent = {
          id: `${event.creatorId}:${event.contentItemId ?? "creator"}:${stepKey}:${event.createdAt}`,
          creatorId: event.creatorId,
          contentItemId: event.contentItemId,
          step: stepKey,
          status: statusKey,
          errorMessage: event.errorMessage,
          details: event.details ?? {},
          contentTitle: event.contentTitle,
          createdAt: event.createdAt,
        };

        setStream((prev) => [liveEvent, ...prev].slice(0, 30));

        // Update step track state for the content_item currently being processed.
        // Use the most recent event per step as the source of truth.
        setLiveSteps((prev) => ({
          ...prev,
          [stepKey]: {
            status: statusKey,
            contentTitle: event.contentTitle,
            logId: liveEvent.id,
            errorMessage: event.errorMessage,
            at: event.createdAt,
          },
        }));
      } catch (err) {
        console.error("[ingestion-logs] bad SSE payload:", err);
      }
    };

    es.onerror = () => {
      // Browser will auto-reconnect; do not surface as user error.
    };

    return () => {
      es.close();
      eventSourceRef.current = null;
    };
  }, [activeCreator, fetchFailed, fetchHistory, historyPage]);

  async function handleStartSync() {
    if (!activeCreator) return;
    setStarting(true);
    setError(null);
    try {
      const res = await fetch("/api/ingest/start", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          creatorId: activeCreator.creatorId,
          platform: activeCreator.platform,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to start");
      setSyncStatus("syncing");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to start ingestion");
    } finally {
      setStarting(false);
    }
  }

  async function handleRetry(failedItem: FailedItem) {
    if (!activeCreator) return;
    setRetryingId(failedItem.contentItemId);
    setError(null);

    // Optimistic UI: mark "retrying" by replacing in the failed list.
    const previous = failed;
    setFailed((prev) =>
      prev.map((f) =>
        f.contentItemId === failedItem.contentItemId
          ? { ...f, categoryLabel: "Retrying…" }
          : f
      )
    );

    try {
      const res = await fetch("/api/ingestion/retry-from-step", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contentItemId: failedItem.contentItemId,
          step: failedItem.failedStep,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Retry failed");

      // Refresh derived state; SSE will also emit the new run events.
      setTimeout(() => {
        void fetchFailed();
      }, 500);
    } catch (err) {
      // Restore the failed item if the API rejected.
      setFailed(previous);
      setError(err instanceof Error ? err.message : "Retry failed");
    } finally {
      setRetryingId(null);
    }
  }

  const visibleStream = filtersOnlyFailures
    ? stream.filter((e) => e.status === "failed")
    : stream;

  const isLive = syncStatus === "syncing";
  const nicheLabel = CREATOR_NICHES.find((n) => n.id === profile?.niche)?.label;
  const firstName = profile?.displayName?.split(" ")[0];

  return (
    <div className="ingestion-logs-page">
      {/* ── Header ── */}
      <header className="logs-header">
        <div>
          <h1 className="logs-header__title">Ingestion logs</h1>
          <p className="logs-header__desc">
            Real-time view of the content pipeline
            {nicheLabel ? ` for ${nicheLabel.toLowerCase()}` : ""}
            {firstName ? ` · ${firstName}'s workspace` : ""}.
          </p>
        </div>
        <div className="logs-header__actions">
          <label className="dev-toggle">
            <input
              type="checkbox"
              checked={devMode}
              onChange={(e) => setDevMode(e.target.checked)}
              aria-label="Show developer details"
            />
            <span>Dev details</span>
          </label>
          <span
            className={`pill ${isLive ? "pill--green" : "pill--muted"}`}
            aria-live="polite"
          >
            {isLive ? (
              <>
                <span className="live-indicator__dot" style={{ marginRight: 6 }} />
                Live
              </>
            ) : (
              "Idle"
            )}
          </span>
          <button
            type="button"
            className="btn btn--primary btn--sm"
            onClick={handleStartSync}
            disabled={!activeCreator || starting || isLive}
          >
            {starting || isLive ? (
              <>
                <span className="spinner" />
                Syncing…
              </>
            ) : (
              "Start sync"
            )}
          </button>
        </div>
      </header>

      {/* ── Platform selector (when multiple) ── */}
      {connectedPlatforms.length > 1 && (
        <div className="logs-platform-picker">
          {connectedPlatforms.map((p) => (
            <button
              key={p.platform}
              type="button"
              className={`logs-platform-tab ${activePlatform === p.platform ? "logs-platform-tab--on" : ""}`}
              onClick={() => setActivePlatform(p.platform)}
            >
              {p.platform}
            </button>
          ))}
        </div>
      )}

      {error && (
        <div className="msg msg--err" style={{ marginBottom: 24 }}>
          <span>✕</span>
          <span>{error}</span>
        </div>
      )}

      {!activeCreator && (
        <div className="logs-empty">
          <div className="logs-empty__title">No platform connected</div>
          <div className="logs-empty__desc">
            Connect a platform to start ingesting content.
          </div>
          <a href="/onboarding/creator" className="btn btn--primary btn--sm">
            Connect a platform
          </a>
        </div>
      )}

      {activeCreator && (
        <>
          {/* ── Live pipeline region ── */}
          <section className="logs-region logs-region--live" aria-label="Live pipeline">
            <div className="logs-region__header">
              <h2 className="logs-region__title">Live pipeline</h2>
              <label className="logs-filter-toggle">
                <input
                  type="checkbox"
                  checked={filtersOnlyFailures}
                  onChange={(e) => setFiltersOnlyFailures(e.target.checked)}
                />
                <span>Show only failures</span>
              </label>
            </div>

            <div className="pipeline-track" role="list">
              {PIPELINE_STEPS.map((step) => {
                const s = liveSteps[step];
                const active = s.status === "started";
                const done = s.status === "completed";
                const failed = s.status === "failed";
                return (
                  <div
                    key={step}
                    role="listitem"
                    className={`pipeline-step ${active ? "pipeline-step--active" : ""} ${done ? "pipeline-step--done" : ""} ${failed ? "pipeline-step--failed" : ""}`}
                  >
                    <div className="pipeline-step__dot" />
                    <span className="pipeline-step__label">{STEPS_DISPLAY[step]}</span>
                  </div>
                );
              })}
            </div>

            <ul
              className="log-stream"
              aria-live="polite"
              aria-relevant="additions"
            >
              {visibleStream.length === 0 ? (
                <li className="logs-empty logs-empty--inline">
                  {isLive
                    ? "Waiting for events…"
                    : "No events yet. Click Start sync to begin."}
                </li>
              ) : (
                visibleStream.map((evt) => (
                  <li
                    key={evt.id}
                    className={`log-entry log-entry--${evt.status}`}
                    onClick={() => setPanelEvent(evt)}
                    style={{ cursor: "pointer" }}
                  >
                    <span className="log-entry__time">{formatTime(evt.createdAt)}</span>
                    <span className="log-entry__step">{evt.step}</span>
                    <span className="log-entry__status">{evt.status}</span>
                    <span className="log-entry__title">
                      {evt.contentTitle ?? "—"}
                    </span>
                  </li>
                ))
              )}
            </ul>
          </section>

          {/* ── Failed items region ── */}
          {failed.length > 0 && (
            <section className="logs-region logs-region--failed" aria-label="Failed items">
              <div className="logs-region__header">
                <h2 className="logs-region__title">
                  Failed items ({failed.length}){" "}
                  <span className="logs-region__hint">
                    — Retry from step to recover
                  </span>
                </h2>
              </div>
              <ul className="failed-list">
                {failed.map((f) => (
                  <li key={f.contentItemId} className="failed-card">
                    <div className="failed-card__head">
                      <div>
                        <div className="failed-card__title">{f.title}</div>
                        <div className="failed-card__meta">
                          <span className={`pill pill--muted`}>
                            {f.platform}
                          </span>
                          <span>failed at</span>
                          <strong>{STEPS_DISPLAY[f.failedStep]}</strong>
                          <span>·</span>
                          <span>{formatTime(f.failedAt)}</span>
                        </div>
                      </div>
                      <span className="failed-card__category">{f.categoryLabel}</span>
                    </div>
                    <p className="failed-card__msg">{f.message}</p>
                    <p className="failed-card__action">{f.suggestedAction}</p>
                    {devMode && f.rawError && (
                      <pre className="failed-card__raw">
                        {f.rawError}
                      </pre>
                    )}
                    <div className="failed-card__actions">
                      <button
                        type="button"
                        className="btn btn--primary btn--sm"
                        onClick={() => handleRetry(f)}
                        disabled={retryingId === f.contentItemId}
                      >
                        {retryingId === f.contentItemId ? (
                          <>
                            <span className="spinner" />
                            Retrying…
                          </>
                        ) : (
                          `Retry from ${STEPS_DISPLAY[f.failedStep]}`
                        )}
                      </button>
                      {f.sourceUrl && (
                        <a
                          className="btn btn--ghost btn--sm"
                          href={f.sourceUrl}
                          target="_blank"
                          rel="noreferrer"
                        >
                          Open source
                        </a>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {/* ── History region ── */}
          <section className="logs-region logs-region--history" aria-label="History">
            <div className="logs-region__header">
              <h2 className="logs-region__title">History</h2>
            </div>
            <div className="history-filters">
              <select
                value={historyFilters.platform}
                onChange={(e) =>
                  setHistoryFilters((f) => ({ ...f, platform: e.target.value }))
                }
                aria-label="Filter by platform"
              >
                <option value="all">All platforms</option>
                <option value="youtube">YouTube</option>
                <option value="instagram">Instagram</option>
              </select>
              <select
                value={historyFilters.status}
                onChange={(e) =>
                  setHistoryFilters((f) => ({ ...f, status: e.target.value }))
                }
                aria-label="Filter by status"
              >
                <option value="all">All statuses</option>
                <option value="started">Started</option>
                <option value="completed">Completed</option>
                <option value="failed">Failed</option>
              </select>
              <select
                value={historyFilters.step}
                onChange={(e) =>
                  setHistoryFilters((f) => ({ ...f, step: e.target.value }))
                }
                aria-label="Filter by step"
              >
                <option value="all">All steps</option>
                {PIPELINE_STEPS.map((s) => (
                  <option key={s} value={s}>
                    {STEPS_DISPLAY[s]}
                  </option>
                ))}
              </select>
              <select
                value={historyFilters.range}
                onChange={(e) =>
                  setHistoryFilters((f) => ({ ...f, range: e.target.value }))
                }
                aria-label="Filter by date range"
              >
                <option value="24h">Last 24 hours</option>
                <option value="7d">Last 7 days</option>
                <option value="30d">Last 30 days</option>
                <option value="all">All time</option>
              </select>
              <input
                type="search"
                placeholder="Search title…"
                value={historyFilters.q}
                onChange={(e) =>
                  setHistoryFilters((f) => ({ ...f, q: e.target.value }))
                }
                aria-label="Search content title"
              />
            </div>

            <div className="history-table-wrap">
              <table className="history-table">
                <thead>
                  <tr>
                    <th>Time</th>
                    <th>Platform</th>
                    <th>Step</th>
                    <th>Status</th>
                    <th>Content</th>
                    <th>Error</th>
                  </tr>
                </thead>
                <tbody>
                  {history.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="history-table__empty">
                        No runs match these filters.
                      </td>
                    </tr>
                  ) : (
                    history.map((row) => (
                      <tr
                        key={row.id}
                        onClick={() => setPanelEvent(row)}
                        className={`history-row history-row--${row.status}`}
                      >
                        <td className="history-row__time">{formatTime(row.createdAt)}</td>
                        <td>
                          {row.platform && (
                            <span
                              className={`log-entry__platform log-entry__platform--${row.platform}`}
                            >
                              {row.platform}
                            </span>
                          )}
                        </td>
                        <td>{row.step}</td>
                        <td className={`history-row__status history-row__status--${row.status}`}>
                          {row.status}
                        </td>
                        <td className="history-row__title">
                          {row.contentTitle ?? "—"}
                        </td>
                        <td className="history-row__error">
                          {row.errorMessage ?? ""}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            <div className="history-pagination">
              <span>
                Page {historyPage} of {historyTotalPages} · {historyTotal} total
              </span>
              <button
                type="button"
                className="btn btn--ghost btn--sm"
                disabled={historyPage >= historyTotalPages}
                onClick={() => fetchHistory(historyPage + 1)}
              >
                Load more
              </button>
            </div>
          </section>
        </>
      )}

      {/* ── Side panel ── */}
      {panelEvent && (
        <SidePanel event={panelEvent} onClose={() => setPanelEvent(null)} devMode={devMode} />
      )}
    </div>
  );
}

function emptyStep(): LiveStepState {
  return { status: "idle", contentTitle: null, logId: "", errorMessage: null, at: "" };
}

function SidePanel({
  event,
  onClose,
  devMode,
}: {
  event: LiveEvent | FailedItem | HistoryRow;
  onClose: () => void;
  devMode: boolean;
}) {
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", handler);
    return () => document.removeEventListener("keydown", handler);
  }, [onClose]);

  return (
    <div className="logs-panel-backdrop" onClick={onClose}>
      <aside
        className="logs-panel"
        role="dialog"
        aria-modal="true"
        aria-label="Event details"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="logs-panel__header">
          <h3>Event details</h3>
          <button
            type="button"
            className="btn btn--ghost btn--sm"
            onClick={onClose}
            aria-label="Close panel"
          >
            ✕
          </button>
        </header>
        <dl className="logs-panel__dl">
          {"step" in event && (
            <>
              <dt>Step</dt>
              <dd>{event.step}</dd>
              <dt>Status</dt>
              <dd>{event.status}</dd>
              <dt>Title</dt>
              <dd>{event.contentTitle ?? "—"}</dd>
              <dt>Time</dt>
              <dd>{formatTime(event.createdAt)}</dd>
              {event.errorMessage && (
                <>
                  <dt>Error</dt>
                  <dd>{event.errorMessage}</dd>
                </>
              )}
            </>
          )}
          {"failedStep" in event && (
            <>
              <dt>Failed step</dt>
              <dd>{event.failedStep}</dd>
              <dt>Title</dt>
              <dd>{event.title}</dd>
              <dt>Category</dt>
              <dd>{event.categoryLabel}</dd>
              <dt>Message</dt>
              <dd>{event.message}</dd>
              <dt>Suggested action</dt>
              <dd>{event.suggestedAction}</dd>
              <dt>Time</dt>
              <dd>{formatTime(event.failedAt)}</dd>
              {event.rawError && (
                <>
                  <dt>Raw error</dt>
                  <dd>{event.rawError}</dd>
                </>
              )}
            </>
          )}
        </dl>
        {devMode && "details" in event && (
          <pre className="logs-panel__details">
            {JSON.stringify(event.details ?? {}, null, 2)}
          </pre>
        )}
      </aside>
    </div>
  );
}
