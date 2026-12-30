# NewsForge Marketing / Growth Agent — Plan

> Prepared for review; not yet implemented.

## 1. Reality check

An agent only amplifies content. With few published articles, a marketing agent will not move the numbers until there is consistent, indexable content to promote. The work proceeds on two tracks:

- (A) Fix the low-hanging publishing/SEO gaps now.
- (B) Add the marketing agent to compound growth once content flows.

## 2. What the Marketing agent should do (its responsibilities)

Split into four sub-agents rather than one vague "marketing" agent:

| Agent | Responsibility | Output |
|---|---|---|
| Growth / Trend Analyst (pre-publish) | Find topics with search demand, emerging queries, information-gain angles, competitor gaps | Topic briefs that feed Story Selection priority |
| Technical SEO Guardian (post-publish, deterministic) | Verify sitemap, news sitemap, IndexNow ping, canonical, OG image (Discover needs >=1200px), structured data | Indexing/health checks, not prose |
| Distribution / Social (post-publish, human-gated) | Draft platform-native posts (pick 1-2 channels: X/LinkedIn/Bluesky/Reddit), newsletter digest, push/web-push | Ready-to-send social packs + newsletter drafts |
| Performance / Refresh (on schedule) | Pull Search Console/analytics, flag winning vs dying articles, recommend re-optimization and internal links | Refresh backlog + internal-link suggestions |

Key rule: AI proposes, humans approve. Marketing agents draft and queue; an editor approves anything that goes out publicly.

## 3. How each responsibility increases views

- Search/Discover discovery: technical SEO + IndexNow + news sitemap + large OG images + question-based H2s get content indexed and into Google Discover (the biggest early win for news).
- Internal linking + topic clusters: the most-underused news SEO lever; new article <-> background explainer <-> topic hub. It distributes authority and retains readers.
- First-72-hour distribution: push/email/share to engaged segments right after publish. Early real engagement is the strongest Discover signal.
- Owned audience capture: newsletter + web push convert Discover spikes into repeat traffic.
- Refresh loop: re-optimize the top percentage of already-ranking articles instead of only writing new ones.

## 4. What it should NOT do

- No auto-posting spam; no fake engagement or purchased low-quality traffic (hurts Discover).
- No fact changes, no headlines that contradict the Editor-in-Chief, no clickbait (Discover penalizes it).
- No publishing decisions; marketing only distributes already human-approved content.
- Do not chase every social platform; commit to 1-2 where the audience actually is.

## 5. Architecture in NewsForge

- Add new task types: `trend_analysis`, `technical_seo`, `distribution`, `refresh_audit`.
- Add agents + prompts under `backend/app/agents/`, wired into `agent_factory`.
- Add a post-publish trigger: when state becomes `published`, enqueue a `run_marketing_pipeline` Celery task (distribution + technical SEO).
- Add scheduled jobs: `trend_scan` (hourly/daily), `refresh_audit` (weekly), `newsletter_digest` (daily).
- Add new tables: `distribution_queue` (status: draft/approved/sent), `seo_checks`, `analytics_snapshots`.
- Add an admin tab Growth / Marketing (queue, metrics, approvals) + new settings (channels, budgets, approval toggle).
- Respect existing safety: distribution posts gated behind editor-style approval; budget via existing `record_llm_usage`.

## 6. Phased plan (with KPIs)

### Phase 0 — Foundations (before the agent)

Publish the approved backlog; enable/verify sitemap + news sitemap + robots + canonical + OG images >=1200px; add Search Console + GA4.

KPIs: pages indexed, crawl errors = 0.

### Phase 1 — Technical SEO Agent (deterministic)

IndexNow ping on publish, sitemap freshness, OG image validation, schema audit, broken-link check.

KPIs: indexed in <24h, Discover-eligible.

### Phase 2 — Trend/Topic Intelligence

Pre-publish demand scoring feeding story priority decision-making.

KPIs: percentage of stories matched to a tracked query; clicks per article.

### Phase 3 — Distribution + Newsletter

Human-gated social packs, engaged-segment email, optional web push.

KPIs: referral sessions, newsletter sign-ups, return visits.

### Phase 4 — Refresh & Learning Loop

Weekly refresh audit of top pages; A/B headlines (editors approve); shut off dead channels.

KPIs: organic sessions month-over-month, revisit rate, domain authority.

## 7. Budget & model advice

- Use cheap models (flash-tier) for technical SEO/audits; a stronger reasoning model only for trend analysis / social copy.
- Set a separate marketing LLM budget so it cannot consume the editorial budget.
- Track search impressions/clicks, return rate, and email engagement rather than raw views.

## 8. Recommendation

Start with Phase 0 + Phase 1 (deterministic technical SEO + publish the backlog), which is the highest ROI with zero risk, then build the Trend and Distribution agents.
