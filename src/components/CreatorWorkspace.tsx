"use client";

import { useState, useEffect } from "react";
import YouTubeConnect from "@/components/YouTubeConnect";
import InstagramConnect from "@/components/InstagramConnect";

interface PreviewItem {
  id: string;
  platform: string;
  contentType: string;
  title: string;
  sourceUrl: string;
  publishedAt: string;
  thumbnailUrl: string;
}

interface CreatorWorkspaceProps {
  niche?: string;
  youtubeCreatorId?: string;
  instagramCreatorId?: string;
  onCreatorLinked?: (platform: "youtube" | "instagram", creatorId: string) => void;
}

const NICHE_HINTS: Record<string, string> = {
  fitness: "We'll prioritize workout transcripts, rep schemes, and training splits from your videos.",
  nutrition: "Recipe captions, macro breakdowns, and meal prep descriptions get indexed first.",
  tech: "Review scripts, spec lists, and tutorial walkthroughs feed your knowledge base.",
  education: "Lecture segments and structured explainers are chunked for precise retrieval.",
  lifestyle: "Vlogs, routines, and product mentions across posts become searchable.",
  business: "Frameworks, playbooks, and strategy breakdowns stay cited to your content.",
};

export default function CreatorWorkspace({
  niche,
  youtubeCreatorId,
  instagramCreatorId,
  onCreatorLinked,
}: CreatorWorkspaceProps) {
  const [tab, setTab] = useState<"youtube" | "instagram" | "other">("youtube");
  const [previewItems, setPreviewItems] = useState<PreviewItem[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [loadingPreview, setLoadingPreview] = useState(false);
  
  const nicheHint = niche ? NICHE_HINTS[niche] : null;
  const activeCreatorId = tab === "youtube" ? youtubeCreatorId : (tab === "instagram" ? instagramCreatorId : null);

  useEffect(() => {
    if (!activeCreatorId || tab === "other") {
      setPreviewItems([]);
      setSelectedIds(new Set());
      return;
    }

    let cancelled = false;
    setLoadingPreview(true);
    fetch(`/api/ingestion/preview?creatorId=${activeCreatorId}`)
      .then(res => res.json())
      .then(data => {
        if (!cancelled && data.items) {
          setPreviewItems(data.items);
          setSelectedIds(new Set(data.items.map((i: PreviewItem) => i.id)));
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingPreview(false);
      });

    return () => { cancelled = true; };
  }, [activeCreatorId, tab]);

  const toggleSelection = (id: string) => {
    const next = new Set(selectedIds);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSelectedIds(next);
  };

  const handleStartIngestion = async () => {
    if (selectedIds.size === 0 || !activeCreatorId) return;
    
    try {
      const res = await fetch("/api/ingest/start", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          creatorId: activeCreatorId,
          platform: tab,
          contentItemIds: Array.from(selectedIds),
        }),
      });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || "Failed to start ingestion");
      }
      
      // Successfully queued. In a real app we might switch tabs here, 
      // but for now we'll just clear selection.
      setPreviewItems(prev => prev.filter(p => !selectedIds.has(p.id)));
      setSelectedIds(new Set());
    } catch (e: any) {
      alert(`Error starting ingestion: ${e.message}`);
    }
  };

  return (
    <div className="workspace-content workspace-content--enter">
      <div className="workspace-header">
        <h1 className="section-title">Platform Sources</h1>
        <p className="section-desc">
          {nicheHint ?? "Connect your platforms to build a queryable knowledge base from your content."}
        </p>
      </div>

      <div className="tabs">
        <button className={`tab ${tab === "youtube" ? "tab--on" : ""}`} onClick={() => setTab("youtube")}>
          YouTube
          <span className={`pill ${youtubeCreatorId ? "pill--green" : "pill--muted"}`}>
            {youtubeCreatorId ? "Connected" : "Not connected"}
          </span>
        </button>
        <button className={`tab ${tab === "instagram" ? "tab--on" : ""}`} onClick={() => setTab("instagram")}>
          Instagram
          <span className={`pill ${instagramCreatorId ? "pill--green" : "pill--muted"}`}>
            {instagramCreatorId ? "Connected" : "Not connected"}
          </span>
        </button>
        <button className={`tab ${tab === "other" ? "tab--on" : ""}`} onClick={() => setTab("other")}>
          Other Sources
        </button>
      </div>

      <div className="tab-content">
        {/* YouTube */}
        {tab === "youtube" && (
          <div className="source-panel">
            <h2 className="panel-title">YouTube Channel</h2>
            {!youtubeCreatorId ? (
              <YouTubeConnect
                onConnected={(creator) => onCreatorLinked?.("youtube", creator.id)}
              />
            ) : (
              <div className="preview-section">
                <div className="msg msg--ok" style={{ marginBottom: 16 }}>
                  <span>✓</span>
                  <span>Channel connected — ID: <code>{youtubeCreatorId.slice(0, 12)}…</code></span>
                </div>
                
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
                  <h3 style={{ fontSize: 14, fontWeight: 500 }}>Select Content to Ingest</h3>
                  {previewItems.length > 0 && (
                    <button 
                      className="btn btn--primary btn--sm" 
                      onClick={handleStartIngestion}
                      disabled={selectedIds.size === 0}
                    >
                      Ingest Selected ({selectedIds.size})
                    </button>
                  )}
                </div>

                {loadingPreview ? (
                  <div style={{ padding: 40, textAlign: "center", color: "var(--text-3)" }}>Loading recent content...</div>
                ) : previewItems.length === 0 ? (
                  <div style={{ padding: 40, textAlign: "center", color: "var(--text-3)" }}>No pending content found.</div>
                ) : (
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(200px, 1fr))", gap: 16 }}>
                    {previewItems.map(item => (
                      <div 
                        key={item.id} 
                        onClick={() => toggleSelection(item.id)}
                        style={{
                          border: `1px solid ${selectedIds.has(item.id) ? "var(--accent)" : "var(--border)"}`,
                          borderRadius: 8,
                          overflow: "hidden",
                          cursor: "pointer",
                          background: selectedIds.has(item.id) ? "var(--bg-hover)" : "var(--bg-raised)",
                          transition: "all 0.15s"
                        }}
                      >
                        {item.thumbnailUrl ? (
                          <img src={item.thumbnailUrl} alt={item.title} style={{ width: "100%", height: 120, objectFit: "cover" }} />
                        ) : (
                          <div style={{ width: "100%", height: 120, background: "#27272a", display: "flex", alignItems: "center", justifyContent: "center" }}>
                            <span style={{ fontSize: 24 }}>{item.contentType === 'video' ? '🎥' : '📄'}</span>
                          </div>
                        )}
                        <div style={{ padding: 12 }}>
                          <div style={{ fontSize: 12, fontWeight: 500, color: "var(--text-1)", marginBottom: 4, display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" }}>
                            {item.title}
                          </div>
                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 10, color: "var(--text-3)" }}>
                            <span style={{ textTransform: "capitalize" }}>{item.contentType}</span>
                            <input 
                              type="checkbox" 
                              checked={selectedIds.has(item.id)} 
                              onChange={() => {}} // handled by parent onClick
                              style={{ accentColor: "var(--accent)" }}
                            />
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* Instagram */}
        {tab === "instagram" && (
          <div className="source-panel">
            <h2 className="panel-title">Instagram Account</h2>
            {instagramCreatorId && (
              <div className="msg msg--ok" style={{ marginBottom: 16 }}>
                <span>✓</span>
                <span>Account connected — ID: <code>{instagramCreatorId.slice(0, 12)}…</code></span>
              </div>
            )}
            <InstagramConnect
              onConnected={(creator) => onCreatorLinked?.("instagram", creator.id)}
            />
          </div>
        )}

        {/* Other */}
        {tab === "other" && (
          <div className="grid-2">
            <div className="source-panel">
              <div className="panel-title">X / Twitter</div>
              <p className="panel-desc">
                Descoped for v1 due to API pricing constraints ($0.005/read, no free bulk read).
              </p>
              <span className="pill pill--muted">Descoped v1</span>
            </div>
            <div className="source-panel">
              <div className="panel-title">Podcast / RSS</div>
              <p className="panel-desc">
                Provide an RSS feed URL to auto-transcribe episodes via Whisper.
              </p>
              <button className="btn btn--ghost btn--sm" style={{ marginTop: 12 }} onClick={() => alert("RSS available in Phase 3")}>
                Configure Feed
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
