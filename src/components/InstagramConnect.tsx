"use client";

import { useState } from "react";

export interface ConnectedCreator {
  id: string;
  platformType: string;
  platformId: string;
  displayName: string;
  platformUrl: string;
  syncStatus: string;
  oauthPending?: boolean;
}

interface InstagramConnectProps {
  onConnected?: (creator: ConnectedCreator) => void;
  compact?: boolean;
}

export default function InstagramConnect({
  onConnected,
  compact = false,
}: InstagramConnectProps) {
  const [username, setUsername] = useState("");
  const [loading, setLoading] = useState(false);
  const [oauthLoading, setOauthLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ConnectedCreator | null>(null);

  async function handleOAuth() {
    setOauthLoading(true);
    setError(null);

    try {
      const res = await fetch("/api/instagram/connect");
      const data = await res.json();

      if (data.configured && data.authUrl) {
        window.location.href = data.authUrl;
        return;
      }

      setError(
        data.message ??
          "Meta OAuth is not configured. Connect with your username below, then complete OAuth from the dashboard."
      );
    } catch {
      setError("Could not start Meta authentication.");
    } finally {
      setOauthLoading(false);
    }
  }

  async function handleUsernameConnect() {
    if (!username.trim()) return;

    setLoading(true);
    setError(null);
    setResult(null);

    try {
      const res = await fetch("/api/instagram/connect", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: username.trim() }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Connection failed");

      setResult(data.creator);
      onConnected?.(data.creator);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "An unexpected error occurred");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div>
      {!compact && (
        <div className="notice" style={{ marginBottom: 20 }}>
          <div className="notice-title">Business or Creator account</div>
          Instagram Graph API requires a Meta-linked Business/Creator account. Revoking access triggers full data deletion.
        </div>
      )}

      <button
        type="button"
        className="btn btn--primary"
        onClick={handleOAuth}
        disabled={oauthLoading}
        style={{ marginBottom: compact ? 16 : 20 }}
      >
        {oauthLoading ? <span className="spinner" /> : "Authenticate with Meta"}
      </button>

      {!compact && (
        <div className="connect-divider">
          <span>or link your handle</span>
        </div>
      )}

      <div className="row">
        <div className="field">
          {!compact && (
            <label htmlFor="ig-input" className="label">
              Instagram username
            </label>
          )}
          <input
            id="ig-input"
            type="text"
            className="input"
            placeholder="@yourhandle"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            disabled={loading}
            onKeyDown={(e) => e.key === "Enter" && handleUsernameConnect()}
          />
        </div>
        <button
          type="button"
          className="btn btn--ghost"
          disabled={loading || !username.trim()}
          onClick={handleUsernameConnect}
        >
          {loading ? <span className="spinner" /> : "Save"}
        </button>
      </div>

      {error && (
        <div className="msg msg--err">
          <span>✕</span>
          <span>{error}</span>
        </div>
      )}

      {result && (
        <div className="result">
          <div className="result-row">
            <div className="platform-icon platform-icon--instagram">
              <svg viewBox="0 0 24 24" width="18" height="18" stroke="currentColor" strokeWidth="2" fill="none">
                <rect x="2" y="2" width="20" height="20" rx="5" ry="5" />
                <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
                <line x1="17.5" y1="6.5" x2="17.51" y2="6.5" />
              </svg>
            </div>
            <div>
              <div className="result-name">@{result.platformId.replace(/^ig_/, "")}</div>
              <div className="result-id">{result.displayName}</div>
            </div>
          </div>

          {result.oauthPending && (
            <p className="hint" style={{ marginTop: 12 }}>
              Handle saved. Complete Meta OAuth from the dashboard to enable ingestion.
            </p>
          )}

          <div className="saved-badge">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="20 6 9 17 4 12" />
            </svg>
            Saved to database · {result.id.slice(0, 8)}…
          </div>
        </div>
      )}
    </div>
  );
}
