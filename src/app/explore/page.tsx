"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import PlatformStreamCanvas from "@/components/PlatformStreamCanvas";
import { getInitials, getUserProfile } from "@/lib/onboarding";

export default function ExplorePage() {
  const [name, setName] = useState<string | null>(null);

  useEffect(() => {
    const profile = getUserProfile();
    setName(profile?.displayName ?? null);
  }, []);

  const greeting = name ? `Hi, ${name.split(" ")[0]}` : "Explore creators";

  return (
    <>
      <PlatformStreamCanvas />

      <div className="explore-layout">
        <header className="explore-header">
          <Link href="/" className="explore-brand">
            <div className="brand-mark">OC</div>
            <span className="brand-name">OnlyContent</span>
          </Link>
          <div className="explore-header__right">
            <span className="role-badge role-badge--user">User</span>
            <div className="avatar-sm">{getInitials(name ?? "User")}</div>
          </div>
        </header>

        <main className="explore-main">
          <div className="explore-hero explore-hero--enter">
            <h1 className="explore-hero__title">{greeting}</h1>
            <p className="explore-hero__desc">
              Open Claude with the OnlyContent MCP connected, add a creator, and start asking questions.
            </p>
          </div>

          <section className="explore-section explore-section--enter">
            <h2 className="explore-section__title">Quick start in Claude</h2>
            <div className="command-list">
              <div className="command-item">
                <span className="command-item__label">Add a creator</span>
                <code className="command-item__code">add_creator @channelhandle</code>
              </div>
              <div className="command-item">
                <span className="command-item__label">List your creators</span>
                <code className="command-item__code">list_my_creators</code>
              </div>
              <div className="command-item">
                <span className="command-item__label">Search content</span>
                <code className="command-item__code">search_creator_content</code>
              </div>
            </div>
          </section>

          <section className="explore-section explore-section--enter">
            <h2 className="explore-section__title">Example questions</h2>
            <div className="prompt-grid">
              {[
                "What's their recommended weekly split?",
                "Summarize diet advice from their last 5 videos",
                "Which post covers mobility for runners?",
              ].map((q) => (
                <div key={q} className="prompt-chip prompt-chip--static">
                  {q}
                </div>
              ))}
            </div>
          </section>

          <div className="explore-actions explore-actions--enter">
            <Link href="/onboarding/user" className="btn btn--ghost">
              Replay setup
            </Link>
            <a
              href="https://claude.ai"
              target="_blank"
              rel="noopener noreferrer"
              className="btn btn--primary"
            >
              Open Claude
            </a>
          </div>
        </main>
      </div>
    </>
  );
}
