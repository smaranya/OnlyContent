"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  CREATOR_NICHES,
  getCreatorProfile,
  saveCreatorProfile,
  type CreatorProfile,
} from "@/lib/onboarding";
import CreatorWorkspace from "@/components/CreatorWorkspace";

interface PlatformStatus {
  creatorId: string;
  platformType: string;
  displayName: string;
  platformUrl: string;
  syncStatus: string;
  lastSyncedAt: string | null;
  contentStats: {
    total: number;
    done: number;
    pending: number;
    processing: number;
    failed: number;
    progress: number;
    chunkCount: number;
  };
  recentLogs: Array<{
    id: string;
    step: string;
    status: string;
    errorMessage: string | null;
    contentTitle: string | null;
    createdAt: string;
  }>;
}

interface DashboardStatus {
  platforms: PlatformStatus[];
}

const PIPELINE_STEPS = ["extract", "chunk", "embed", "upsert"] as const;

function formatRelativeTime(iso: string | null): string {
  if (!iso) return "Never";
  const diff = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "Just now";
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
}

function syncStatusLabel(status: string): string {
  if (status === "syncing") return "Syncing";
  if (status === "error") return "Error";
  return "Idle";
}

interface CreatorDashboardProps {
  profile: CreatorProfile | null;
}

export default function CreatorDashboard({ profile }: CreatorDashboardProps) {
  const [status, setStatus] = useState<DashboardStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [ingesting, setIngesting] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [activeView, setActiveView] = useState<"overview" | "sources">("overview");
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const youtubeId = profile?.youtubeCreatorId;
  const instagramId = profile?.instagramCreatorId;
  const nicheLabel = CREATOR_NICHES.find((n) => n.id === profile?.niche)?.label;
  const firstName = profile?.displayName?.split(" ")[0];

  const fetchStatus = useCallback(async () => {
    const params = new URLSearchParams();
    if (youtubeId) params.set("youtubeId", youtubeId);
    if (instagramId) params.set("instagramId", instagramId);

    const res = await fetch(`/api/dashboard/status?${params.toString()}`);
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Failed to load status");
    setStatus(data);
    return data as DashboardStatus;
  }, [youtubeId, instagramId]);

  useEffect(() => {
    let cancelled = false;
    let eventSource: EventSource | null = null;
    let fallbackPoll: ReturnType<typeof setInterval> | null = null;

    const cleanup = () => {
      cancelled = true;
      if (eventSource) {
        eventSource.close();
        eventSource = null;
      }
      if (fallbackPoll) {
        clearInterval(fallbackPoll);
        fallbackPoll = null;
      }
    };

    const startStream = (cId: string) => {
      if (eventSource) eventSource.close();
      
      eventSource = new EventSource(`/api/ingestion/stream?creatorId=${cId}`);
      
      eventSource.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data);
          // If we receive any pipeline event, immediately fetch the latest
          // aggregated status to update the UI perfectly.
          if (data.type === 'log' || data.type === 'sync') {
             fetchStatus();
          }
        } catch (e) {
          // Ignore parse errors from heartbeat/comments
        }
      };

      eventSource.onerror = () => {
        eventSource?.close();
        // Fallback to polling if stream fails
        if (!fallbackPoll) {
          fallbackPoll = setInterval(async () => {
            try {
              const data = await fetchStatus();
              const stillSyncing = data.platforms.some((p) => p.syncStatus === "syncing");
              if (!stillSyncing && fallbackPoll) {
                clearInterval(fallbackPoll);
                fallbackPoll = null;
              }
            } catch { /* ignore */ }
          }, 5000);
        }
      };
    };

    (async () => {
      try {
        setLoading(true);
        const data = await fetchStatus();
        if (!cancelled) setError(null);
        
        // If we are actively syncing, pick a creator ID and start the stream
        if (!cancelled && data.platforms.some((p) => p.syncStatus === "syncing")) {
           const activePlatform = data.platforms.find(p => p.syncStatus === "syncing");
           if (activePlatform) {
             startStream(activePlatform.creatorId);
           }
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Could not load dashboard");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return cleanup;
  }, [fetchStatus]);

  // Keep these stubs for `startIngestion` compat, though we rely on
  // the SSE stream to automatically drive UI updates now.
  function stopPolling() {}
  function startPolling() {}

  async function startIngestion(platform: "youtube" | "instagram", creatorId: string) {
    setIngesting(`${platform}-${creatorId}`);
    setError(null);

    try {
      const res = await fetch("/api/ingest/start", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ creatorId, platform }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Ingestion failed");

      // Re-fetch immediately; the SSE stream will be opened by the useEffect
      // if the status is indeed 'syncing' now.
      await fetchStatus();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Ingestion failed");
    } finally {
      setIngesting(null);
    }
  }

  function handleCreatorLinked(
    platform: "youtube" | "instagram",
    creatorId: string
  ) {
    if (!profile) return;
    const updated = {
      ...profile,
      ...(platform === "youtube"
        ? { youtubeCreatorId: creatorId }
        : { instagramCreatorId: creatorId }),
    };
    saveCreatorProfile(updated);
    fetchStatus();
  }

  const youtubePlatform = status?.platforms.find((p) => p.platformType === "youtube");
  const instagramPlatform = status?.platforms.find((p) => p.platformType === "instagram");
  const allLogs = status?.platforms.flatMap((p) =>
    p.recentLogs.map((log) => ({ ...log, platformType: p.platformType }))
  ).sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()).slice(0, 12) ?? [];

  const isAnySyncing =
    status?.platforms.some((p) => p.syncStatus === "syncing") ?? false;

  return (
    <>
      <div className="dashboard-hero dashboard-hero--enter">
        <div>
          <h1 className="dashboard-hero__title">
            {firstName ? `${firstName}'s knowledge base` : "Your knowledge base"}
          </h1>
          <p className="dashboard-hero__desc">
            {nicheLabel
              ? `${nicheLabel} content, indexed and ready for cited AI queries.`
              : "Sync your platforms to build a searchable corpus from your public content."}
          </p>
        </div>
        <div className="dashboard-hero__stats">
          <div className="stat-block">
            <div className="stat-block__val">
              {(youtubePlatform?.contentStats.done ?? 0) +
                (instagramPlatform?.contentStats.done ?? 0)}
            </div>
            <div className="stat-block__lbl">Items indexed</div>
          </div>
          <div className="stat-block">
            <div className="stat-block__val">
              {(youtubePlatform?.contentStats.chunkCount ?? 0) +
                (instagramPlatform?.contentStats.chunkCount ?? 0)}
            </div>
            <div className="stat-block__lbl">Chunks stored</div>
          </div>
          <div className="stat-block">
            <div className={`stat-block__val ${isAnySyncing ? "stat-block__val--live" : ""}`}>
              {isAnySyncing ? "Live" : "Ready"}
            </div>
            <div className="stat-block__lbl">Pipeline</div>
          </div>
        </div>
      </div>

      <div className="dashboard-tabs">
        <button
          type="button"
          className={`dashboard-tab ${activeView === "overview" ? "dashboard-tab--on" : ""}`}
          onClick={() => setActiveView("overview")}
        >
          Overview
        </button>
        <button
          type="button"
          className={`dashboard-tab ${activeView === "sources" ? "dashboard-tab--on" : ""}`}
          onClick={() => setActiveView("sources")}
        >
          Sources
        </button>
      </div>

      {error && (
        <div className="msg msg--err" style={{ marginBottom: 24 }}>
          <span>✕</span>
          <span>{error}</span>
        </div>
      )}

      {activeView === "overview" && (
        <div className="dashboard-overview">
          <div className="platform-cards">
            <PlatformCard
              platform="youtube"
              connected={!!youtubeId}
              platformData={youtubePlatform}
              loading={loading}
              ingesting={ingesting === `youtube-${youtubeId}`}
              onStartSync={
                youtubeId
                  ? () => startIngestion("youtube", youtubeId)
                  : undefined
              }
              connectHref="/onboarding/creator"
            />
            <PlatformCard
              platform="instagram"
              connected={!!instagramId}
              platformData={instagramPlatform}
              loading={loading}
              ingesting={ingesting === `instagram-${instagramId}`}
              onStartSync={
                instagramId
                  ? () => startIngestion("instagram", instagramId)
                  : undefined
              }
              connectHref="/onboarding/creator"
            />
          </div>

          <section className="ingestion-monitor ingestion-monitor--enter">
            <div className="ingestion-monitor__header">
              <h2 className="ingestion-monitor__title">Ingestion activity</h2>
              {isAnySyncing && (
                <span className="live-indicator">
                  <span className="live-indicator__dot" />
                  Syncing
                </span>
              )}
            </div>

            {loading ? (
              <div className="ingestion-monitor__empty">Loading pipeline status…</div>
            ) : allLogs.length === 0 ? (
              <div className="ingestion-monitor__empty">
                No ingestion runs yet. Connect a platform and start a sync to see live progress here.
              </div>
            ) : (
              <>
                <div className="pipeline-track">
                  {PIPELINE_STEPS.map((step) => {
                    const latest = allLogs.find((l) => l.step === step);
                    const active = latest?.status === "started";
                    const done = latest?.status === "completed";
                    const failed = latest?.status === "failed";
                    return (
                      <div
                        key={step}
                        className={`pipeline-step ${active ? "pipeline-step--active" : ""} ${done ? "pipeline-step--done" : ""} ${failed ? "pipeline-step--failed" : ""}`}
                      >
                        <div className="pipeline-step__dot" />
                        <span className="pipeline-step__label">{step}</span>
                      </div>
                    );
                  })}
                </div>

                <ul className="log-stream">
                  {allLogs.map((log) => (
                    <li key={log.id} className={`log-entry log-entry--${log.status}`}>
                      <span className="log-entry__time">
                        {new Date(log.createdAt).toLocaleTimeString([], {
                          hour: "2-digit",
                          minute: "2-digit",
                          second: "2-digit",
                        })}
                      </span>
                      <span className={`log-entry__platform log-entry__platform--${log.platformType}`}>
                        {log.platformType}
                      </span>
                      <span className="log-entry__step">{log.step}</span>
                      <span className="log-entry__status">{log.status}</span>
                      <span className="log-entry__title">
                        {log.contentTitle ?? "—"}
                      </span>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </section>
        </div>
      )}

      {activeView === "sources" && (
        <CreatorWorkspace
          niche={profile?.niche}
          youtubeCreatorId={youtubeId}
          instagramCreatorId={instagramId}
          onCreatorLinked={handleCreatorLinked}
        />
      )}
    </>
  );
}

interface PlatformCardProps {
  platform: "youtube" | "instagram";
  connected: boolean;
  platformData?: PlatformStatus;
  loading: boolean;
  ingesting: boolean;
  onStartSync?: () => void;
  connectHref: string;
}

function PlatformCard({
  platform,
  connected,
  platformData,
  loading,
  ingesting,
  onStartSync,
  connectHref,
}: PlatformCardProps) {
  const label = platform === "youtube" ? "YouTube" : "Instagram";
  const progress = platformData?.contentStats.progress ?? 0;
  const syncStatus = platformData?.syncStatus ?? "idle";
  const isSyncing = syncStatus === "syncing" || ingesting;

  // Determine exactly what step is currently active by looking at the most recent log
  let liveStatusStr = "Syncing…";
  if (isSyncing && platformData?.recentLogs?.length) {
    const latestLog = platformData.recentLogs[0];
    if (latestLog.status === "started") {
      switch(latestLog.step) {
        case "extract": liveStatusStr = "Extracting text…"; break;
        case "chunk": liveStatusStr = "Chunking content…"; break;
        case "embed": liveStatusStr = "Generating embeddings…"; break;
        case "upsert": liveStatusStr = "Saving to vector DB…"; break;
      }
    }
  }

  return (
    <div className={`platform-card platform-card--${platform}`}>
      <div className="platform-card__header">
        <div className={`platform-icon platform-icon--${platform}`}>
          {platform === "youtube" ? (
            <svg viewBox="0 0 24 24" width="18" height="18" stroke="currentColor" strokeWidth="2" fill="none">
              <path d="M22.54 6.42a2.78 2.78 0 0 0-1.94-2C18.88 4 12 4 12 4s-6.88 0-8.6.46a2.78 2.78 0 0 0-1.94 2A29 29 0 0 0 1 11.75a29 29 0 0 0 .46 5.33A2.78 2.78 0 0 0 3.4 19c1.72.46 8.6.46 8.6.46s6.88 0 8.6-.46a2.78 2.78 0 0 0 1.94-2 29 29 0 0 0 .46-5.25 29 29 0 0 0-.46-5.33z" />
              <polygon points="9.75 15.02 15.5 11.75 9.75 8.48 9.75 15.02" />
            </svg>
          ) : (
            <svg viewBox="0 0 24 24" width="18" height="18" stroke="currentColor" strokeWidth="2" fill="none">
              <rect x="2" y="2" width="20" height="20" rx="5" ry="5" />
              <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
              <line x1="17.5" y1="6.5" x2="17.51" y2="6.5" />
            </svg>
          )}
        </div>
        <div>
          <div className="platform-card__name">{label}</div>
          <div className="platform-card__account">
            {connected
              ? platformData?.displayName ?? "Connected"
              : "Not connected"}
          </div>
        </div>
        <span
          className={`pill ${connected ? "pill--green" : "pill--muted"} platform-card__pill`}
        >
          {connected ? "Connected" : "Setup needed"}
        </span>
      </div>

      {connected && (
        <>
          <div className="platform-card__progress">
            <div className="platform-card__progress-meta">
              <span>{platformData?.contentStats.done ?? 0} indexed</span>
              <span>{progress}%</span>
            </div>
            <div className="progress-bar">
              <div
                className={`progress-bar__fill ${isSyncing ? "progress-bar__fill--animated" : ""}`}
                style={{ width: `${progress}%` }}
              />
            </div>
          </div>

          <div className="platform-card__meta">
            <span>Status: {syncStatusLabel(syncStatus)}</span>
            <span>Last sync: {formatRelativeTime(platformData?.lastSyncedAt ?? null)}</span>
          </div>
        </>
      )}

      <div className="platform-card__actions">
        {connected && onStartSync ? (
          <button
            type="button"
            className="btn btn--primary btn--sm"
            disabled={isSyncing}
            onClick={onStartSync}
          >
            {isSyncing ? (
              <>
                <span className="spinner" />
                {liveStatusStr}
              </>
            ) : (
              "Start ingestion"
            )}
          </button>
        ) : (
          <Link href={connectHref} className="btn btn--ghost btn--sm">
            Connect {label}
          </Link>
        )}
      </div>
    </div>
  );
}
