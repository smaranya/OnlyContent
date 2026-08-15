"use client";

import Link from "next/link";
import { ReactNode } from "react";
import PlatformStreamCanvas from "@/components/PlatformStreamCanvas";

interface OnboardingShellProps {
  role: "creator" | "user";
  step: number;
  totalSteps: number;
  title: string;
  subtitle?: string;
  children: ReactNode;
  onBack?: () => void;
  backHref?: string;
}

export default function OnboardingShell({
  role,
  step,
  totalSteps,
  title,
  subtitle,
  children,
  onBack,
  backHref = "/",
}: OnboardingShellProps) {
  const progress = ((step + 1) / totalSteps) * 100;

  return (
    <>
      <PlatformStreamCanvas />

      <div className="onboarding-flow">
        <header className="onboarding-flow__header">
          <Link href="/" className="onboarding-flow__brand">
            <div className="brand-mark">OC</div>
            <span className="brand-name">OnlyContent</span>
          </Link>

          <div className="onboarding-flow__meta">
            <span className={`role-badge role-badge--${role}`}>
              {role === "creator" ? "Creator setup" : "User setup"}
            </span>
            <span className="step-counter">
              {step + 1} / {totalSteps}
            </span>
          </div>
        </header>

        <div className="onboarding-flow__progress" aria-hidden="true">
          <div
            className="onboarding-flow__progress-fill"
            style={{ width: `${progress}%` }}
          />
        </div>

        <main className="onboarding-flow__main">
          {(onBack || backHref) && step > 0 && (
            <button
              type="button"
              className="onboarding-flow__back"
              onClick={onBack}
              aria-label="Go back"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M19 12H5" />
                <path d="M12 19l-7-7 7-7" />
              </svg>
              Back
            </button>
          )}

          {step === 0 && backHref && (
            <Link href={backHref} className="onboarding-flow__back">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M19 12H5" />
                <path d="M12 19l-7-7 7-7" />
              </svg>
              Choose a path
            </Link>
          )}

          <div className="onboarding-flow__content" key={step}>
            <h1 className="onboarding-flow__title">{title}</h1>
            {subtitle && <p className="onboarding-flow__subtitle">{subtitle}</p>}
            <div className="onboarding-flow__body">{children}</div>
          </div>
        </main>
      </div>
    </>
  );
}
