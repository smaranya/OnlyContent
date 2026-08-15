"use client";

import { useState, FormEvent } from "react";

interface CreatorResult {
  id: string;
  platformType: string;
  platformId: string;
  displayName: string;
  platformUrl: string;
  syncStatus: string;
}

interface ChannelMeta {
  description: string;
  thumbnailUrl: string;
  subscriberCount: string;
  videoCount: string;
}

interface ConnectResponse {
  success: boolean;
  creator: CreatorResult;
  channel: ChannelMeta;
}

function formatCount(count: string): string {
  const num = parseInt(count, 10);
  if (isNaN(num)) return count;
  if (num >= 1_000_000) return `${(num / 1_000_000).toFixed(1)}M`;
  if (num >= 1_000) return `${(num / 1_000).toFixed(1)}K`;
  return num.toString();
}

interface YouTubeConnectProps {
  onConnected?: (creator: CreatorResult) => void;
}

export default function YouTubeConnect({ onConnected }: YouTubeConnectProps) {
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ConnectResponse | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!input.trim()) return;

    setLoading(true);
    setError(null);
    setResult(null);

    try {
      const res = await fetch("/api/youtube/connect", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ input: input.trim() }),
      });

      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || `Request failed with status ${res.status}`);
      }

      setResult(data as ConnectResponse);
      onConnected?.(data.creator);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "An unexpected error occurred");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div>
      <form onSubmit={handleSubmit}>
        <div className="row">
          <div className="field">
            <label htmlFor="yt-input" className="label">Channel URL or Handle</label>
            <input
              id="yt-input"
              type="text"
              className="input"
              placeholder="https://youtube.com/@mkbhd  or  @mkbhd  or  UCBcRF18a7Qf58cCRy5xuWwQ"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              disabled={loading}
            />
          </div>
          <button
            type="submit"
            className="btn btn--primary"
            disabled={loading || !input.trim()}
            id="youtube-connect-btn"
          >
            {loading ? <span className="spinner" /> : "Connect"}
          </button>
        </div>
        <p className="hint">Supports channel URLs, @handles, and raw channel IDs starting with UC</p>
      </form>

      {error && (
        <div className="msg msg--err">
          <span>✕</span>
          <span>{error}</span>
        </div>
      )}

      {result && (
        <div className="result">
          <div className="result-row">
            {result.channel.thumbnailUrl && (
              <img
                src={result.channel.thumbnailUrl}
                alt={result.creator.displayName}
                className="result-avatar"
              />
            )}
            <div>
              <div className="result-name">{result.creator.displayName}</div>
              <div className="result-id">{result.creator.platformId}</div>
            </div>
          </div>

          <div className="result-stats">
            <div>
              <div className="stat-val">{formatCount(result.channel.subscriberCount)}</div>
              <div className="stat-lbl">Subscribers</div>
            </div>
            <div>
              <div className="stat-val">{formatCount(result.channel.videoCount)}</div>
              <div className="stat-lbl">Videos</div>
            </div>
          </div>

          {result.channel.description && (
            <div className="result-desc">{result.channel.description}</div>
          )}

          <div className="saved-badge">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="20 6 9 17 4 12" />
            </svg>
            Saved to database · {result.creator.id.slice(0, 8)}…
          </div>
        </div>
      )}
    </div>
  );
}
