"use client";

import Link from "next/link";
import PlatformStreamCanvas from "@/components/PlatformStreamCanvas";

export default function RoleSelection() {
  return (
    <>
      <PlatformStreamCanvas />

      <div className="landing">
        <header className="landing__header">
          <div className="landing__brand">
            <div className="brand-mark brand-mark--lg">OC</div>
            <span className="brand-title">OnlyContent</span>
          </div>
        </header>

        <main className="landing__main">
          <div className="landing__intro landing__intro--enter">
            <h1 className="landing__headline">
              Your content,<br />their questions,<br />always cited.
            </h1>
            <p className="landing__lede">
              Creators build a knowledge base from YouTube and Instagram. Fans query it through AI — grounded in what was actually published.
            </p>
          </div>

          <div className="role-picker landing__roles--enter">
            <Link href="/onboarding/creator" className="role-card role-card--creator">
              <div className="role-card__glow" />
              <div className="role-card__icon">
                <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M12 20h9" />
                  <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z" />
                </svg>
              </div>
              <div className="role-card__content">
                <h2 className="role-card__title">I&apos;m a creator</h2>
                <p className="role-card__desc">
                  Connect your channels, sync your content, and let fans search what you&apos;ve already published.
                </p>
              </div>
              <div className="role-card__cta">
                Set up your workspace
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M5 12h14" />
                  <path d="M12 5l7 7-7 7" />
                </svg>
              </div>
            </Link>

            <Link href="/onboarding/user" className="role-card role-card--user">
              <div className="role-card__glow" />
              <div className="role-card__icon">
                <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
                </svg>
              </div>
              <div className="role-card__content">
                <h2 className="role-card__title">I want to explore creators</h2>
                <p className="role-card__desc">
                  Add creators in Claude, ask questions, and get answers with links back to the source.
                </p>
              </div>
              <div className="role-card__cta">
                See how it works
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M5 12h14" />
                  <path d="M12 5l7 7-7 7" />
                </svg>
              </div>
            </Link>
          </div>
        </main>

        <footer className="landing__footer">
          By continuing, you agree to our Terms of Service.
        </footer>
      </div>
    </>
  );
}
