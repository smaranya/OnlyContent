"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import OnboardingShell from "@/components/onboarding/OnboardingShell";
import YouTubeConnect from "@/components/YouTubeConnect";
import InstagramConnect from "@/components/InstagramConnect";
import {
  CREATOR_NICHES,
  getCreatorProfile,
  saveCreatorProfile,
  setSelectedRole,
  type CreatorProfile,
} from "@/lib/onboarding";

const TOTAL_STEPS = 5;

export default function CreatorOnboardingFlow() {
  const router = useRouter();
  const existing = getCreatorProfile();

  const [step, setStep] = useState(0);
  const [displayName, setDisplayName] = useState(existing?.displayName ?? "");
  const [niche, setNiche] = useState(existing?.niche ?? "");
  const [youtubeConnected, setYoutubeConnected] = useState(!!existing?.youtubeCreatorId);
  const [instagramConnected, setInstagramConnected] = useState(!!existing?.instagramCreatorId);
  const [youtubeCreatorId, setYoutubeCreatorId] = useState(existing?.youtubeCreatorId ?? "");
  const [instagramCreatorId, setInstagramCreatorId] = useState(existing?.instagramCreatorId ?? "");

  function persist(partial: Partial<CreatorProfile>) {
    saveCreatorProfile({
      displayName,
      niche,
      onboardingComplete: false,
      youtubeCreatorId: youtubeCreatorId || undefined,
      instagramCreatorId: instagramCreatorId || undefined,
      ...partial,
    });
  }

  function goNext() {
    setStep((s) => Math.min(s + 1, TOTAL_STEPS - 1));
  }

  function goBack() {
    setStep((s) => Math.max(s - 1, 0));
  }

  function handleNameContinue() {
    if (!displayName.trim()) return;
    persist({ displayName: displayName.trim() });
    goNext();
  }

  function handleNicheSelect(id: string) {
    setNiche(id);
    persist({ niche: id });
    setTimeout(goNext, 280);
  }

  function handleYouTubeConnected(creator: { id: string }) {
    setYoutubeConnected(true);
    setYoutubeCreatorId(creator.id);
    persist({ youtubeCreatorId: creator.id });
  }

  function handleInstagramConnected(creator: { id: string }) {
    setInstagramConnected(true);
    setInstagramCreatorId(creator.id);
    persist({ instagramCreatorId: creator.id });
  }

  function handleFinish() {
    saveCreatorProfile({
      displayName: displayName.trim(),
      niche,
      onboardingComplete: true,
      youtubeCreatorId: youtubeCreatorId || undefined,
      instagramCreatorId: instagramCreatorId || undefined,
    });
    setSelectedRole("creator");
    router.push("/dashboard");
  }

  const nicheLabel =
    CREATOR_NICHES.find((n) => n.id === niche)?.label ?? "your niche";

  const titles = [
    `Hey${displayName ? `, ${displayName.split(" ")[0]}` : ""} — let's personalize your workspace`,
    "What kind of content do you create?",
    "Connect YouTube",
    "Connect Instagram",
    "Your knowledge base is taking shape",
  ];

  const subtitles = [
    "We'll tailor your dashboard and ingestion around how you publish.",
    "This helps us prioritize the right content types during sync.",
    "Paste your channel URL or @handle — we'll pull public metadata to start indexing.",
    "Link your Business or Creator account. OAuth keeps you in control of what's shared.",
    "Review your setup, then head to the dashboard to start ingestion.",
  ];

  return (
    <OnboardingShell
      role="creator"
      step={step}
      totalSteps={TOTAL_STEPS}
      title={titles[step]}
      subtitle={subtitles[step]}
      onBack={step > 0 ? goBack : undefined}
    >
      {step === 0 && (
        <div className="onboarding-step onboarding-step--enter">
          <label htmlFor="creator-name" className="label">
            What should we call you?
          </label>
          <input
            id="creator-name"
            type="text"
            className="input input--lg"
            placeholder="Alex Rivera"
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && handleNameContinue()}
            autoFocus
          />
          <p className="hint">Your name appears in the dashboard — not shown to fans.</p>
          <div className="onboarding-actions">
            <button
              type="button"
              className="btn btn--primary btn--lg"
              disabled={!displayName.trim()}
              onClick={handleNameContinue}
            >
              Continue
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <path d="M5 12h14" />
                <path d="M12 5l7 7-7 7" />
              </svg>
            </button>
          </div>
        </div>
      )}

      {step === 1 && (
        <div className="onboarding-step onboarding-step--enter">
          <div className="niche-grid">
            {CREATOR_NICHES.map((item) => (
              <button
                key={item.id}
                type="button"
                className={`niche-option ${niche === item.id ? "niche-option--selected" : ""}`}
                onClick={() => handleNicheSelect(item.id)}
              >
                <span className="niche-option__emoji">{item.emoji}</span>
                <span className="niche-option__label">{item.label}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {step === 2 && (
        <div className="onboarding-step onboarding-step--enter">
          <div className="connect-panel">
            <div className="connect-panel__platform">
              <div className="platform-icon platform-icon--youtube">
                <svg viewBox="0 0 24 24" width="18" height="18" stroke="currentColor" strokeWidth="2" fill="none">
                  <path d="M22.54 6.42a2.78 2.78 0 0 0-1.94-2C18.88 4 12 4 12 4s-6.88 0-8.6.46a2.78 2.78 0 0 0-1.94 2A29 29 0 0 0 1 11.75a29 29 0 0 0 .46 5.33A2.78 2.78 0 0 0 3.4 19c1.72.46 8.6.46 8.6.46s6.88 0 8.6-.46a2.78 2.78 0 0 0 1.94-2 29 29 0 0 0 .46-5.25 29 29 0 0 0-.46-5.33z" />
                  <polygon points="9.75 15.02 15.5 11.75 9.75 8.48 9.75 15.02" />
                </svg>
              </div>
              <div>
                <div className="connect-panel__title">YouTube</div>
                <div className="connect-panel__desc">Channel URL, @handle, or ID</div>
              </div>
            </div>
            <YouTubeConnect onConnected={handleYouTubeConnected} />
          </div>

          <div className="onboarding-actions onboarding-actions--split">
            <button type="button" className="btn btn--ghost" onClick={goNext}>
              Skip for now
            </button>
            <button type="button" className="btn btn--primary" onClick={goNext}>
              {youtubeConnected ? "Continue" : "Continue without YouTube"}
            </button>
          </div>
        </div>
      )}

      {step === 3 && (
        <div className="onboarding-step onboarding-step--enter">
          <div className="connect-panel">
            <div className="connect-panel__platform">
              <div className="platform-icon platform-icon--instagram">
                <svg viewBox="0 0 24 24" width="18" height="18" stroke="currentColor" strokeWidth="2" fill="none">
                  <rect x="2" y="2" width="20" height="20" rx="5" ry="5" />
                  <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
                  <line x1="17.5" y1="6.5" x2="17.51" y2="6.5" />
                </svg>
              </div>
              <div>
                <div className="connect-panel__title">Instagram</div>
                <div className="connect-panel__desc">Meta OAuth or username</div>
              </div>
            </div>
            <InstagramConnect compact onConnected={handleInstagramConnected} />
          </div>

          <div className="onboarding-actions onboarding-actions--split">
            <button type="button" className="btn btn--ghost" onClick={goNext}>
              Skip for now
            </button>
            <button type="button" className="btn btn--primary" onClick={goNext}>
              {instagramConnected ? "Continue" : "Continue without Instagram"}
            </button>
          </div>
        </div>
      )}

      {step === 4 && (
        <div className="onboarding-step onboarding-step--enter">
          <div className="summary-card">
            <div className="summary-row">
              <span className="summary-label">Creator</span>
              <span className="summary-value">{displayName}</span>
            </div>
            <div className="summary-row">
              <span className="summary-label">Focus</span>
              <span className="summary-value">{nicheLabel}</span>
            </div>
            <div className="summary-row">
              <span className="summary-label">YouTube</span>
              <span className={`summary-value ${youtubeConnected ? "summary-value--ok" : ""}`}>
                {youtubeConnected ? "Connected" : "Skipped"}
              </span>
            </div>
            <div className="summary-row">
              <span className="summary-label">Instagram</span>
              <span className={`summary-value ${instagramConnected ? "summary-value--ok" : ""}`}>
                {instagramConnected ? "Connected" : "Skipped"}
              </span>
            </div>
          </div>

          <ul className="next-steps">
            <li>
              <span className="next-steps__num">1</span>
              <span>Start ingestion from your dashboard — YouTube videos sync first</span>
            </li>
            <li>
              <span className="next-steps__num">2</span>
              <span>Watch the pipeline live as content is extracted, chunked, and stored</span>
            </li>
            <li>
              <span className="next-steps__num">3</span>
              <span>Fans query your corpus through AI — always cited to your posts</span>
            </li>
          </ul>

          <div className="onboarding-actions">
            <button type="button" className="btn btn--primary btn--lg" onClick={handleFinish}>
              Open your dashboard
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <path d="M5 12h14" />
                <path d="M12 5l7 7-7 7" />
              </svg>
            </button>
          </div>
        </div>
      )}
    </OnboardingShell>
  );
}
