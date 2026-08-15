# Content Creator Data Aggregator — Design Doc

**Author:** Raman Singh **Status:** Draft — ready for implementation **Last updated:** August 2, 2026 **Source:** Meeting notes, Aug 2, 2026 \+ design review

---

## 1\. Summary

A creator-cooperative system that aggregates a content creator's YouTube and Instagram output into a structured, queryable knowledge base. Creators opt in and connect their accous; end users then add creators to their own chatbot, which can answer questions about that creator's public content (e.g. workout routines, diet plans) with synthesized, cited answers.

## 2\. Goals / Non-Goals

**Goals**

- Let a creator connect their YouTube \+ Instagram accounts and have their content continuously ingested into a knowledge base.  
- Let any user add one or more connected creators and query a chatbot that answers from that creator's content only.  
- Answers are synthesized in natural language but grounded in and cited to specific source posts/videos.  
- Respect creator consent and platform terms; support full data deletion on request.

**Non-Goals (v1)**

- X/Twitter ingestion (descoped — see §4).  
- Personalized or extrapolated advice generation (see §8 — hard synthesis boundary).  
- Multi-tenant private knowledge bases per user (corpus is shared per creator, not duplicated).  
- Self-hosted GPU inference for OCR (using hosted OCR API instead).

## 3\. Background

Meeting notes (Aug 2, 2026\) identified three technical hurdles: YouTube extraction/storage, Instagram extraction/storage, and knowledge base architecture (structure, storage location, retrieval). This doc resolves all three, plus consent, legal, lifecycle, and safety questions surfaced during design review.

## 4\. Scope

| Platform | In v1? | Rationale |
| :---- | :---- | :---- |
| YouTube | Yes | Public API access, no per-read cost, transcript access available via OAuth since creators are cooperating |
| Instagram | Yes | Graph API supports OAuth-authorized Business/Creator accounts |
| X / Twitter | **No** | As of Feb 2026, X moved to pay-per-use pricing ($0.005/read, $0.015/post created, no free tier, 2M-read hard cap before Enterprise at \~$42K/mo). No bulk backfill without ongoing per-read cost. Revisit as a paid add-on per creator if demand justifies it. |

## 5\. Consent Model

- **Creator-cooperative, not scraping.** Creators explicitly connect their own accounts; users then discover and add creators to their personal chatbot.  
- **"Adding a handle" ≠ uniform flow across platforms:**  
  - **YouTube**: lightweight — creator (or system) pastes/confirms channel URL. Public channel data is retrievable via API key alone; no OAuth required for public metadata. OAuth is still used to unlock caption downloads (see §6).  
  - **Instagram**: real OAuth consent flow required. Creator authenticates via Facebook Login, authorizes the app, and the account must be (or becomes) a Business/Creator account linked to a Facebook Page — the Graph API has no path for personal accounts or unauthorized third-party access.  
- A completed OAuth grant is the system's proof of authorization (not a typed handle).

## 6\. Extraction Pipeline

### 6.1 YouTube

| Content type | Method | Notes |
| :---- | :---- | :---- |
| Video metadata (title, description, publish date) | YouTube Data API v3 | Standard, API-key based |
| Captions/transcripts (captioned videos) | Official `captions.download` (OAuth) | Works because the creator is the authenticated account owner — this is normally owner-only, but the cooperative model satisfies that requirement |
| Transcripts (uncaptioned videos) | Download audio via ffmpeg → Whisper transcription | Treated as standard pipeline work, not an edge case, per creator base's typical caption coverage |
| Video description text | Ingested as first-class content | Utility creators often put structured info (full routines, ingredient lists) directly in descriptions — treat with same retrieval priority as transcripts |

**Quota note:** YouTube Data API v3 has a 10,000 unit/day default quota (`search.list` \= 100 units/call). Avoid quota-heavy polling — see §7.

### 6.2 Instagram

| Content type | Method | Notes |
| :---- | :---- | :---- |
| Post/Reel metadata, captions | Instagram Graph API (OAuth) | Business/Creator account required |
| Reel audio/spoken content | ffmpeg \+ Whisper | Same approach as YouTube |
| Image/carousel text (infographics, typed-out plans) | Hosted OCR API | High-value content for fitness/diet creators — treated as standard pipeline, not edge case. Self-hosted GPU OCR (e.g. Unlimited-OCR) considered and deferred until GPU infra is otherwise justified (e.g. self-hosted Whisper at scale) |

## 7\. Sync Strategy

| Platform | Mechanism | Why |
| :---- | :---- | :---- |
| Instagram | Webhook subscription per connected creator | Push-based, near-instant, avoids polling cost entirely |
| YouTube | PubSubHubbub / WebSub feed subscription for new uploads | Avoids burning `search.list` quota (100 units/call against 10,000/day budget) across potentially hundreds of creators |

Both triggers feed the same async ingestion pipeline: transcript/caption pull → OCR if needed → chunk → embed → upsert. Never run inline with a user-facing request.

## 8\. Knowledge Base Architecture

### 8.1 Corpus model

- **Shared per creator**, not duplicated per user. Ingest, embed, and store a creator's content exactly once regardless of how many users add them.  
- Access control via a `user_creators` join table (`user_id`, `creator_id`); every retrieval query is filtered so a user's chatbot only searches creators they've added.

### 8.2 Storage

- **Postgres \+ pgvector**, assuming MVP-stage scale (tens to low hundreds of creators). One database for relational data (users, creators, content metadata) and embeddings — avoids running a separate vector DB service before scale demands it.  
- Migration path: move to a dedicated vector DB (Pinecone, Weaviate) only if query latency or corpus size actually requires it.

### 8.3 Chunking & metadata

Each content type is chunked separately, with metadata preserved per chunk:

- `creator_id`, `source_type` (transcript / description / caption / OCR), `source_url`, `post_date`  
- For video transcripts: `start_timestamp` of the segment, to support timestamped citation

### 8.4 Retrieval & answers

- Chatbot **synthesizes** an answer from retrieved chunks (not verbatim-only retrieval) but **must cite sources** for every answer (video/post \+ timestamp where applicable).  
- Citation is treated as the primary hallucination mitigation — cheaper and more reliable than prompt-engineering alone.

## 9\. Lifecycle & Deletion

- **Purge-on-revoke**: Instagram deauthorization callback triggers full deletion of that creator's embeddings, chunks, and raw stored content — not a soft "disabled" flag.  
- **Reconciliation job**: periodic check that previously-ingested posts still exist on-platform; remove orphaned entries for deleted posts.  
- **Manual removal path**: creators can request full removal independent of API signals, since revocation callbacks aren't 100% reliable. Relevant for GDPR Article 17 (right to erasure) exposure if any creator or audience member is EU/UK-based.

## 10\. Safety: Synthesis Boundary

Given the domain (workout routines, diet plans), synthesis risk is concentrated in the gap between "what the creator said" and "personalized advice."

**Hard constraint (v1):** the chatbot summarizes and combines only what a creator explicitly said. It does not extrapolate, personalize, or infer recommendations beyond stated content (e.g., answers "here's the routine they shared for X," never "here's what you should do for your knee").

Implementation:

- System prompt enforces summarize-only behavior, no extrapolation.  
- Standing disclaimer: not personalized medical/fitness/nutritional advice; reflects a creator's public content only.

## 11\. Evaluation

A pre-launch eval set (50–100 queries, mixing normal and adversarial phrasing — e.g. paraphrases designed to elicit personalized advice) is built alongside engineering, not deferred post-launch. Checks:

1. **Citation-groundedness** — every factual claim in an answer traces to a retrieved chunk.  
2. **Boundary adherence** — answers avoid personalized/extrapolated advice language (flagged via classifier or LLM-judge pass for phrases like "you should" / "for your condition").

Re-run periodically post-launch to catch drift.

## 12\. Open Items / Accepted Risks

| Item | Status |
| :---- | :---- |
| Meta Developer Platform Terms — formal review of AI/ML data-use clauses against RAG (retrieval, not model training) use case | **Deferred.** Accepted as risk for v1; RAG vs. training is a real legal distinction but has not been verified against Meta's current Platform Terms text. Recommend legal review before scaling past MVP. |
| X/Twitter ingestion | Deferred to a possible future paid add-on, contingent on demand. |

## 13\. Agentic Architecture

### 13.1 Ingestion vs. query-time split

Ingestion (extract → OCR → transcribe → chunk → embed → upsert) is a **fixed DAG**, not an agent. Every step has a known, deterministic next step — no branching decision requires LLM reasoning about "what happens next." Intelligence is used *inside* individual steps (Whisper, OCR), not to decide step order. Agentic behavior is reserved entirely for query time, where retrieval strategy and synthesis genuinely require reasoning.

Recommended tooling: Airflow / Dagster / Prefect / Temporal for the ingestion DAG (whatever the team already knows) — agent frameworks are not used here.

### 13.2 Product pivot: MCP server \+ SKILL.md, not a standalone chatbot

The product is reframed as a **knowledge-base MCP server** plus a **SKILL.md**, so any AI platform (Claude, or others) can query a creator's aggregated content directly, invoked via `/` or `@` commands in the host application.

Two designs were weighed for the MCP tool surface:

- **Option A (enforced):** one outcome-first tool (`ask_creator(creator_id, question) → {answer, citations}`) that runs a full server-side retrieve → synthesize → eval → retry loop internally, returning only the checked final answer. The host model just relays it.  
- **Option B (thin retrieval) — chosen:** a raw retrieval tool (`search_creator_content(creator_id, query) → chunks`). The calling host model (Claude or otherwise) does its own synthesis and reasoning. SKILL.md carries synthesis-boundary instructions as guidance, not enforcement.

**Decision: Option B**, deliberately trading guaranteed enforcement for platform portability and lower server complexity. This is an explicit trade-off, not an oversight — see §13.5.

### 13.3 Query-time loop (retained for prototyping / internal validation)

Even though Option B ships without server-side enforcement, the following loop was designed and is worth retaining as a prototyping/testing harness (and as the basis for a future Option A/hybrid if needed):

- **Framework:** LangGraph — chosen because the control flow is a cycle with conditional edges (retry after eval failure), which fixed DAG tools cannot express, but hand-rolled loops get unmanageable once retry caps and dual failure branches are added.  
- **Flow:** retrieve → synthesize → groundedness eval → (fail → **informed retry**: evaluator passes the specific ungrounded claim back to the retriever, which reformulates the query/widens `k`; capped at 2 attempts) → boundary eval → (fail → regenerate synthesis from the same chunks, not a new search) → on repeated groundedness failure, **fallback**: "I don't have enough information from this creator's content to answer that confidently — here's what I found that might help," followed by raw retrieved chunks (unsynthesized, source/timestamp-linked) — never a second synthesis pass, to avoid reintroducing the same failure mode one level down.  
- **Model tiering:** frontier/best model for synthesis only; cheaper/faster model for both groundedness and boundary eval steps (narrower, classification-shaped tasks).  
- **Deployment**: Local testing via `npm run dev`.
- **Note on Cloudflare Hosting**: If the web application is hosted on Cloudflare Pages/Workers, the **Ingestion Pipeline** CANNOT run on Cloudflare. The multimodal video processing engine requires system-level binaries (`ffmpeg`, `yt-dlp`), physical file system access for chunking, and long-running processes (minutes per video). Cloudflare edge runtimes do not support child processes or long-running heavy tasks. 
  - **Proposed Solution (Microservice Architecture)**: The application should be split. The Next.js frontend, Dashboard, and MCP Query Server can run efficiently on Cloudflare. The Ingestion Engine (handling `yt-dlp`, `ffmpeg`, and Gemini File API uploads) should be extracted into a dedicated microservice (e.g., a simple Node.js/Express server or Python FastAPI) hosted on a containerized platform like Google Cloud Run, Render, or AWS EC2. The Cloudflare frontend will simply trigger ingestion jobs on this microservice via API or webhooks.

## System Components

### 13.4 MCP tool design (Option B specifics)

- `search_creator_content(creator_id, query) → chunks`: returns a moderate `top_k` (8-12) of retrieved chunks per call, each tagged with source URL and timestamp.  
- SKILL.md instructs the calling model to decompose multi-part questions into separate refined tool calls (e.g. "workout and diet" → two calls, not one combined query) rather than relying on a single broad retrieval.  
- **Auth boundary \= the MCP connection itself.** Each user connects their own authenticated MCP server instance (API key/OAuth token tied to their account). `search_creator_content` is implicitly scoped server-side to creators that authenticated user has added (per the `user_creators` table, §8.1); a `creator_id` outside that set returns nothing, never falling through to the full shared corpus.

### 13.5 Explicit trade-off: what Option B gives up

Choosing the thin-retrieval design retires, as *server-enforced* mechanisms, three things designed earlier in this process:

- The **hard synthesis boundary** (§10) — becomes advisory text in SKILL.md, not code-enforced. Compliance depends on the host model's adherence, which may vary across platforms or under adversarial phrasing.  
- The **groundedness eval \+ informed retry loop** (§13.3) — has nothing to attach to in production, since synthesis happens inside the host model, outside this system's visibility.  
- The **fallback design** (raw chunks, no re-synthesis) — still applies naturally, since raw chunks is what Option B returns by default.

This was a deliberate choice (portability and simplicity over enforced safety), not an oversight. Flagged as worth revisiting if real usage surfaces boundary violations — at that point, a hybrid exposing both `ask_creator` (enforced) and `search_creator_content` (raw) is the natural next step, letting the calling platform choose.

## 15\. Team Split — 2-Person MVP (2-3 Weeks)

Both team members (Raman, Smaranya) are full-stack with no strong specialization, so work is split **by pipeline stage** rather than by layer or platform — ingestion and query-time have minimal code-level dependency and can be built in parallel, with query-time testable against seeded/sample data while ingestion is still being built.

**MVP scoping note:** the full LangGraph groundedness/boundary eval loop (§13.3) is not part of the Option B production path — for this window it is scoped as a validation harness ("prove it works"), not production-hardened.

### 15.1 Raman — Ingestion & Data Pipeline

| Feature | Notes |
| :---- | :---- |
| YouTube connect (channel URL, API-key metadata pull) | No OAuth needed for public data |
| YouTube OAuth flow (for `captions.download`) | Creator authorizes; unlocks official caption pull |
| Instagram OAuth flow (Business/Creator account, Graph API) | Highest external-dependency risk (Meta app review, account type requirements) — start first |
| Transcript extraction: captions (YouTube), ffmpeg \+ Whisper fallback (both platforms) | |
| OCR pipeline: hosted OCR API call on IG images/carousels | |
| Chunking \+ embedding \+ Postgres/pgvector upsert | Owns the schema (creator\_id, source\_type, source\_url, timestamp) |
| Webhook (Instagram) \+ WebSub (YouTube) sync jobs | Can stub as a manual "re-sync" trigger for MVP if webhook infra doesn't fit the timeline — flag explicitly if cut |
| Purge-on-revoke deletion path | Lower priority for MVP demo; keep the DB delete function ready |
| **Creator dashboard (app)**: connect UI for YouTube/Instagram (wraps the OAuth flows above), ingestion status view (what's been pulled, last sync time), revoke/disconnect button | New scope, added after initial split (§ this addendum). Natural fit on this track since it's UI around auth work already owned here — not a new discipline. Flagged as the most likely thing to trim if the 2-3 week window gets tight; a bare connect-form-only version is an acceptable fallback (see Q: "minimal" option not chosen, but worth keeping as a fallback plan) |

### 15.2 Smaranya — Query-time, MCP Server & Skill

| Feature | Notes |
| :---- | :---- |
| MCP server scaffold (tools/resources/prompts setup) | |
| `search_creator_content(creator_id, query)` tool — top\_k 8-12, source/timestamp-tagged | Buildable against Raman's Postgres schema as soon as it exists, even with seed data |
| `add_creator(creator_handle)` / `list_my_creators()` tools | Since Claude/MCP is the entire fan-facing surface (no separate user app), adding a creator happens conversationally inside Claude, not via a UI. Writes to `user_creators`, same auth-boundary logic as the read-side scoping |
| Auth boundary: per-user MCP connection, server-side creator scoping via `user_creators` | |
| SKILL.md authoring — tool usage guidance, query-decomposition instructions, synthesis-boundary guidance (advisory) | |
| LangGraph prototype loop (retrieve → synthesize → groundedness eval → boundary eval) as internal validation harness | Not shipped as enforcement in Option B |
| Cloudflare Workers AI setup for prototyping the above loop | |

### 15.3 Shared / integration points (not parallelized)

- **Postgres schema** — Raman owns it, but Smaranya signs off early (day 1-2), since the retrieval tool's query shape depends on it. Resolve before either track goes deep.  
- **End-to-end demo wiring** (final days) — a real ingested creator, queried live through the MCP tool in Claude.

### 15.5 Phased Plan (parallel tracks → combined)

The two tracks (§15.1, §15.2) run in parallel but aren't independent forever — each phase below marks where they must sync, and what breaks if a sync point is skipped.

**Phase 0 — Schema & Contract Alignment (Day 1-2, both together)** Not parallelized. Raman and Smaranya jointly finalize the Postgres/pgvector schema (creator\_id, source\_type, source\_url, timestamp, chunk text, embedding) and the shape of `search_creator_content`'s expected input/output before either track builds against it. Skipping this and building in isolation is the single most likely cause of a Week 2 integration break — Smaranya's tool and Raman's upsert logic must agree on field names and types from day one, not discover mismatches at integration time.

**Phase 1 — Parallel Build Against Stubs (Week 1\)**

- *Raman*: IG OAuth flow, YouTube connect \+ OAuth for captions. No embeddings yet — focus is getting authenticated content access working end-to-end for one test creator.  
- *Smaranya*: MCP server scaffold, `search_creator_content` tool built and tested against **manually seeded fake rows** in Postgres (matching the Phase 0 schema) — not waiting on real ingestion to exist. Auth boundary (per-user MCP connection) built in parallel.  
- *Sync point (end of Week 1\)*: Raman has real captions/captions-metadata pulled for one creator, unembedded. Smaranya's tool works against seed data. Nothing needs to touch yet — tracks stay independent.

**Phase 2 — First Real Integration (Week 2, early)**

- *Raman*: wires extraction output (captions/Whisper/OCR text) through chunking \+ embedding into the real Postgres table, replacing the need for seed data.  
- *Smaranya*: swaps the tool's seed data for Raman's real table — this is the first point the two tracks actually touch. If Phase 0's schema held, this should be close to a drop-in swap; if it didn't, this is where mismatches surface and cost time.  
- Both: run one real query end-to-end for the first time (real creator content → real tool call → raw chunks returned) as a checkpoint, not a demo.

**Phase 3 — Feature Completion (Week 2, rest of week)**

- *Raman*: second platform (whichever of YouTube/Instagram wasn't done first), sync jobs (webhook/WebSub) or their manual-trigger stub if time-constrained, **creator dashboard** (connect UI \+ status view \+ revoke).  
- *Smaranya*: SKILL.md authoring, LangGraph validation harness, refined query-decomposition instructions, **`add_creator`/`list_my_creators` MCP tools**.  
- Tracks stay mostly independent here — low coupling, safe to parallelize hard.  
- **Scope risk added here**: the dashboard is new scope layered onto an already-full 2-3 week window (added after the initial split was drafted). If Phase 3 runs long, trim the dashboard to a bare connect-form first — status view and polish are the parts to cut, not the OAuth connect flow itself, since that's required for ingestion regardless of UI quality.

**Phase 4 — End-to-End Integration & Demo Polish (Week 2.5-3)** Both together. Multiple real creators ingested, queried live through the MCP tool inside Claude, with SKILL.md guiding tool use. This phase is where cut corners from Phase 1/3 (manual re-sync stubs, skipped purge-on-revoke, thin eval harness) get triaged: fix now, or explicitly log as post-MVP debt (§15.6).

**Phase 5 — Post-MVP (not in the 2-3 week window, logged for later)** Deferred items surfaced across this design: real webhook/WebSub sync (if stubbed in Phase 3), purge-on-revoke hardening, Meta Platform Terms legal review (§12), and revisiting the Option A/hybrid enforced-answering design (§13.5) if real usage shows boundary violations under Option B.

### 15.6 Dependency Risk

The one hard blocking dependency in this plan is **Phase 0's schema agreement** — everything in Phase 1 is only safely parallel *because* both people already agreed on the contract between their pieces. If schema alignment slips past Day 2, treat that as a plan-level risk, not a normal task delay: it threatens the parallelism the entire split depends on.

## 16\. Decision Log (chronological)

1. Creator-cooperative build; users add creators, not the reverse.  
2. Platform-specific connect flows: lightweight for YouTube, real OAuth for Instagram.  
3. X/Twitter descoped for v1 (no viable free/OAuth-only path).  
4. OAuth caption access (owner-only endpoint) is viable because the creator is the authenticated owner.  
5. Video/post descriptions and captions ingested as primary content, not just metadata.  
6. OCR required for Instagram image/carousel content — hosted API, not self-hosted GPU, for v1.  
7. Shared corpus per creator, not per user.  
8. Postgres \+ pgvector at MVP scale.  
9. Synthesized answers with mandatory source citation.  
10. Webhook/WebSub-driven sync, not polling.  
11. RAG-vs-training legal distinction accepted as unverified risk for now.  
12. Purge-on-revoke as the default deletion behavior.  
13. Hard synthesis boundary: summarize-only, no extrapolation.  
14. Pre-launch \+ periodic eval set, built alongside engineering.  
15. Ingestion is a fixed DAG; agentic behavior reserved for query time only.  
16. Query-time loop built as a LangGraph cycle: retrieve → synthesize → groundedness eval → informed retry (capped, reason-passed) → boundary eval → regenerate-on-fail → raw-chunk fallback (no re-synthesis).  
17. Cheap/fast model for both eval steps; frontier model reserved for synthesis.  
18. Cloudflare Workers AI adopted for prototyping only — free tier (\~5-8 questions/day) explicitly not viable for production; Postgres+pgvector retained as the storage decision regardless of compute host.  
19. Product pivoted from standalone chatbot to **MCP server \+ SKILL.md**, usable by Claude or any AI platform.  
20. **Option B chosen**: thin retrieval tool (`search_creator_content`), not an enforced answering tool — host model does its own synthesis; SKILL.md carries boundary guidance as instruction, not enforcement. This deliberately retires server-side enforcement of the hard synthesis boundary and the eval/retry loop for production use.  
21. `top_k` 8-12 chunks per call, source/timestamp-tagged; SKILL.md instructs query decomposition for multi-part questions.  
22. Auth boundary \= the MCP connection itself — per-user authenticated instance, server-side creator scoping, no open `creator_id` parameter.  
23. 2-3 week MVP split by pipeline stage between two full-stack team members: Raman on ingestion, Smaranya on query-time/MCP/skill, with schema alignment and end-to-end integration as shared checkpoints.  
24. Phased plan adopted: Phase 0 schema alignment (blocking, both together) → Phase 1 parallel build against stubs → Phase 2 first real integration → Phase 3 remaining feature completion (parallel) → Phase 4 end-to-end integration/demo → Phase 5 post-MVP debt (sync hardening, purge-on-revoke, legal review, Option A/hybrid reconsideration).  
25. Creator-facing dashboard (connect UI, ingestion status, revoke) added to Raman's track as new scope layered on existing OAuth work. Fan-facing "add a creator" action moved into MCP as `add_creator`/`list_my_creators` tools on Smaranya's track, since Claude/MCP is the entire user-facing surface with no separate fan app. Flagged as added scope pressure on the 2-3 week window; dashboard status/polish identified as the first trim if time runs short.

---

*This document reflects a fully resolved decision tree as of the design review on Aug 2, 2026\. Implementation can proceed against it without further scoping ambiguity.*  
