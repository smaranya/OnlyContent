"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import CreatorDashboard from "@/components/CreatorDashboard";
import {
  CREATOR_NICHES,
  getCreatorProfile,
  getInitials,
  type CreatorProfile,
} from "@/lib/onboarding";

export default function DashboardPage() {
  const [profile, setProfile] = useState<CreatorProfile | null>(null);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setProfile(getCreatorProfile());
    setMounted(true);
  }, []);

  const nicheLabel = CREATOR_NICHES.find((n) => n.id === profile?.niche)?.label;
  const showOnboardingBanner = mounted && profile && !profile.onboardingComplete;
  const showNewUserBanner = mounted && !profile;

  return (
    <div className="app-layout">
      <aside className="sidebar">
        <Link href="/" className="brand">
          <div className="brand-mark">OC</div>
          <span className="brand-name">OnlyContent</span>
        </Link>

        <nav className="nav-menu">
          <div className="nav-group">
            <div className="nav-label">Workspace</div>
            <Link href="/dashboard" className="nav-item nav-item--active">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <rect x="3" y="3" width="7" height="9"></rect>
                <rect x="14" y="3" width="7" height="5"></rect>
                <rect x="14" y="12" width="7" height="9"></rect>
                <rect x="3" y="16" width="7" height="5"></rect>
              </svg>
              Overview
            </Link>
            <Link href="/dashboard/logs" className="nav-item">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path>
                <polyline points="17 8 12 3 7 8"></polyline>
                <line x1="12" y1="3" x2="12" y2="15"></line>
              </svg>
              Ingestion Logs
            </Link>
          </div>

          <div className="nav-group">
            <div className="nav-label">Platforms</div>
            {profile?.youtubeCreatorId ? (
              <div className="nav-item nav-item--platform">
                <svg viewBox="0 0 24 24" width="16" height="16" stroke="#ef4444" strokeWidth="2" fill="none">
                  <path d="M22.54 6.42a2.78 2.78 0 0 0-1.94-2C18.88 4 12 4 12 4s-6.88 0-8.6.46a2.78 2.78 0 0 0-1.94 2A29 29 0 0 0 1 11.75a29 29 0 0 0 .46 5.33A2.78 2.78 0 0 0 3.4 19c1.72.46 8.6.46 8.6.46s6.88 0 8.6-.46a2.78 2.78 0 0 0 1.94-2 29 29 0 0 0 .46-5.25 29 29 0 0 0-.46-5.33z" />
                  <polygon points="9.75 15.02 15.5 11.75 9.75 8.48 9.75 15.02" />
                </svg>
                YouTube
                <span className="nav-item__badge nav-item__badge--green">●</span>
              </div>
            ) : (
              <Link href="/onboarding/creator" className="nav-item nav-item--muted">
                <svg viewBox="0 0 24 24" width="16" height="16" stroke="currentColor" strokeWidth="2" fill="none">
                  <path d="M22.54 6.42a2.78 2.78 0 0 0-1.94-2C18.88 4 12 4 12 4s-6.88 0-8.6.46a2.78 2.78 0 0 0-1.94 2A29 29 0 0 0 1 11.75a29 29 0 0 0 .46 5.33A2.78 2.78 0 0 0 3.4 19c1.72.46 8.6.46 8.6.46s6.88 0 8.6-.46a2.78 2.78 0 0 0 1.94-2 29 29 0 0 0 .46-5.25 29 29 0 0 0-.46-5.33z" />
                  <polygon points="9.75 15.02 15.5 11.75 9.75 8.48 9.75 15.02" />
                </svg>
                YouTube
                <span className="nav-item__badge">+</span>
              </Link>
            )}
            {profile?.instagramCreatorId ? (
              <div className="nav-item nav-item--platform">
                <svg viewBox="0 0 24 24" width="16" height="16" stroke="#e879f9" strokeWidth="2" fill="none">
                  <rect x="2" y="2" width="20" height="20" rx="5" ry="5" />
                  <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
                  <line x1="17.5" y1="6.5" x2="17.51" y2="6.5" />
                </svg>
                Instagram
                <span className="nav-item__badge nav-item__badge--green">●</span>
              </div>
            ) : (
              <Link href="/onboarding/creator" className="nav-item nav-item--muted">
                <svg viewBox="0 0 24 24" width="16" height="16" stroke="currentColor" strokeWidth="2" fill="none">
                  <rect x="2" y="2" width="20" height="20" rx="5" ry="5" />
                  <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
                  <line x1="17.5" y1="6.5" x2="17.51" y2="6.5" />
                </svg>
                Instagram
                <span className="nav-item__badge">+</span>
              </Link>
            )}
          </div>

          <div className="nav-group">
            <div className="nav-label">Settings</div>
            <Link href="/onboarding/creator" className="nav-item">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="12" cy="12" r="3"></circle>
                <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"></path>
              </svg>
              Account
            </Link>
          </div>
        </nav>

        {profile && (
          <div className="sidebar-profile">
            <div className="avatar-sm">
              {getInitials(profile.displayName ?? "Creator")}
            </div>
            <div className="sidebar-profile__info">
              <div className="sidebar-profile__name">{profile.displayName || "Creator"}</div>
              {nicheLabel && (
                <div className="sidebar-profile__niche">{nicheLabel}</div>
              )}
            </div>
          </div>
        )}
      </aside>

      <main className="main-content">
        <header className="topbar">
          <div className="breadcrumb">
            {profile?.displayName ? (
              <>
                <span className="breadcrumb-greeting">
                  {profile.displayName.split(" ")[0]}&apos;s workspace
                </span>
                {nicheLabel && (
                  <>
                    <span className="breadcrumb-sep">·</span>
                    <span className="breadcrumb-meta">{nicheLabel}</span>
                  </>
                )}
              </>
            ) : (
              <>Dashboard <span className="breadcrumb-sep">/</span> Overview</>
            )}
          </div>
          <div className="user-profile">
            <span className="role-badge role-badge--creator">Creator</span>
            <div className="avatar-sm">
              {getInitials(profile?.displayName ?? "Creator")}
            </div>
          </div>
        </header>

        <div className="workspace">
          {showOnboardingBanner && (
            <div className="onboarding-nudge onboarding-nudge--enter">
              <div>
                <div className="onboarding-nudge__title">Finish your setup</div>
                <div className="onboarding-nudge__desc">
                  Complete onboarding to personalize your workspace and connect your platforms.
                </div>
              </div>
              <Link href="/onboarding/creator" className="btn btn--primary btn--sm">
                Continue setup
              </Link>
            </div>
          )}

          {showNewUserBanner && (
            <div className="onboarding-nudge onboarding-nudge--enter">
              <div>
                <div className="onboarding-nudge__title">New here?</div>
                <div className="onboarding-nudge__desc">
                  A quick setup personalizes your dashboard and connection flow.
                </div>
              </div>
              <Link href="/onboarding/creator" className="btn btn--primary btn--sm">
                Start onboarding
              </Link>
            </div>
          )}

          {mounted && <CreatorDashboard profile={profile} />}
        </div>
      </main>
    </div>
  );
}
