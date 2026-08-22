"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import OnboardingShell from "@/components/onboarding/OnboardingShell";
import {
  getUserProfile,
  saveUserProfile,
  setSelectedRole,
} from "@/lib/onboarding";

const TOTAL_STEPS = 4;

const EXAMPLE_PROMPTS = [
  "What's the leg day routine they posted last month?",
  "Summarize their meal prep approach from recent videos",
  "Which video covers beginner form for deadlifts?",
];

export default function UserOnboardingFlow() {
  const router = useRouter();
  const existing = getUserProfile();

  const [step, setStep] = useState(0);
  const [displayName, setDisplayName] = useState(existing?.displayName ?? "");
  const [copied, setCopied] = useState(false);

  const mcpConfig = `{
  "mcpServers": {
    "onlycontent": {
      "url": "http://localhost:3001/mcp",
      "headers": {
        "Authorization": "Bearer YOUR_API_KEY"
      }
    }
  }
}`;

  function goNext() {
    setStep((s) => Math.min(s + 1, TOTAL_STEPS - 1));
  }

  function goBack() {
    setStep((s) => Math.max(s - 1, 0));
  }

  function handleNameContinue() {
    if (!displayName.trim()) return;
    saveUserProfile({
      displayName: displayName.trim(),
      onboardingComplete: false,
    });
    goNext();
  }

  function handleCopyConfig() {
    navigator.clipboard.writeText(mcpConfig);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  function handleFinish() {
    saveUserProfile({
      displayName: displayName.trim(),
      onboardingComplete: true,
    });
    setSelectedRole("user");
    router.push("/explore");
  }

  const titles = [
    `Welcome${displayName ? `, ${displayName.split(" ")[0]}` : ""} — ask creators anything`,
    "Three steps to cited answers",
    "Connect via MCP",
    "You're ready to explore",
  ];

  const subtitles = [
    "OnlyContent lets you query a creator's public content through Claude or any MCP host — with sources attached.",
    "No separate app to learn. Everything happens inside the AI you already use.",
    "Add the OnlyContent MCP server to Claude Desktop or your preferred host.",
    "Add creators by handle, then ask natural questions. Answers stay grounded in what they actually published.",
  ];

  return (
    <OnboardingShell
      role="user"
      step={step}
      totalSteps={TOTAL_STEPS}
      title={titles[step]}
      subtitle={subtitles[step]}
      onBack={step > 0 ? goBack : undefined}
    >
      {step === 0 && (
        <div className="onboarding-step onboarding-step--enter">
          <label htmlFor="user-name" className="label">
            What should we call you?
          </label>
          <input
            id="user-name"
            type="text"
            className="input input--lg"
            placeholder="Jordan"
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && handleNameContinue()}
            autoFocus
          />
          <p className="hint">Optional — used to personalize this setup.</p>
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
          <div className="flow-steps">
            <div className="flow-step">
              <div className="flow-step__icon">1</div>
              <div className="flow-step__content">
                <div className="flow-step__title">Add a creator</div>
                <div className="flow-step__desc">
                  In Claude, use <code className="inline-code">add_creator</code> with their YouTube or Instagram handle.
                </div>
              </div>
            </div>
            <div className="flow-connector" />
            <div className="flow-step">
              <div className="flow-step__icon">2</div>
              <div className="flow-step__content">
                <div className="flow-step__title">Ask a question</div>
                <div className="flow-step__desc">
                  The AI searches that creator&apos;s indexed content — workouts, recipes, tutorials, whatever they publish.
                </div>
              </div>
            </div>
            <div className="flow-connector" />
            <div className="flow-step">
              <div className="flow-step__icon">3</div>
              <div className="flow-step__content">
                <div className="flow-step__title">Get cited answers</div>
                <div className="flow-step__desc">
                  Every answer links back to the original video or post. Summaries only — not personalized advice.
                </div>
              </div>
            </div>
          </div>

          <div className="onboarding-actions">
            <button type="button" className="btn btn--primary btn--lg" onClick={goNext}>
              Continue
            </button>
          </div>
        </div>
      )}

      {step === 2 && (
        <div className="onboarding-step onboarding-step--enter">
          <div className="mcp-panel">
            <div className="mcp-panel__header">
              <span>Claude Desktop config</span>
              <button type="button" className="btn btn--ghost btn--sm" onClick={handleCopyConfig}>
                {copied ? "Copied" : "Copy"}
              </button>
            </div>
            <pre className="mcp-panel__code">{mcpConfig}</pre>
          </div>

          <p className="hint">
            Replace <code className="inline-code">YOUR_API_KEY</code> with your OnlyContent key once the MCP server is running.
          </p>

          <div className="onboarding-actions onboarding-actions--split">
            <button type="button" className="btn btn--ghost" onClick={goNext}>
              Skip for now
            </button>
            <button type="button" className="btn btn--primary" onClick={goNext}>
              I&apos;ve added it
            </button>
          </div>
        </div>
      )}

      {step === 3 && (
        <div className="onboarding-step onboarding-step--enter">
          <div className="prompt-examples">
            <div className="prompt-examples__label">Try asking</div>
            {EXAMPLE_PROMPTS.map((prompt) => (
              <div key={prompt} className="prompt-chip">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
                </svg>
                {prompt}
              </div>
            ))}
          </div>

          <div className="disclaimer">
            Answers reflect public creator content only — not medical, fitness, or nutritional advice tailored to you.
          </div>

          <div className="onboarding-actions">
            <button type="button" className="btn btn--primary btn--lg" onClick={handleFinish}>
              Start exploring
            </button>
          </div>
        </div>
      )}
    </OnboardingShell>
  );
}
