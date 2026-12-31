# Grey Box

**Grey Box Media** — independent news, researched and explained.

Grey Box Media is a full-stack, autonomous newsroom and publishing platform. It collects news from RSS/Atom feeds, clusters related items into candidate stories, runs those stories through a multi-agent editorial pipeline, records verifiable evidence, and delivers review-ready drafts to a human-controlled Mission Control dashboard.

The core editorial rule is deliberate and non-negotiable: **AI agents never approve or publish**. Every article must pass through a human approval step. By default, publishing is a separate human action available only after approval; an optional `auto_publish_after_approval` setting can publish immediately after a human approval, and it is **off by default**.

---

## Table of Contents

- [Overview](#overview)
- [System Architecture](#system-architecture)
- [Technology Stack](#technology-stack)
- [Repository Layout](#repository-layout)
- [Editorial Pipeline](#editorial-pipeline)
- [AI Agents, Tools and LLM Routing](#ai-agents-tools-and-llm-routing)
- [Phase 8: Animated Video Production](#phase-8-animated-video-production)
- [Data Model](#data-model)
- [API Reference](#api-reference)
- [Frontend](#frontend)
- [Security Model](#security-model)
- [Configuration](#configuration)
- [Getting Started](#getting-started)
- [Operations](#operations)
- [Observability and Health](#observability-and-health)
- [Deployment Checklist](#deployment-checklist)
- [Troubleshooting](#troubleshooting)
- [Current Constraints and Notes](#current-constraints-and-notes)

---

## Overview

### What the system does

1. **Collects news** from configured RSS/Atom sources, normalizes URLs, cleans HTML, removes tracking parameters, and deduplicates items.
2. **Discovers stories** by clustering recent items using token similarity, category compatibility, recency, source reliability and sensitive-topic detection.
3. **Selects stories** for editorial processing within budget, concurrency and daily-article limits.
4. **Runs six specialist agents**:
   - Researcher
   - Fact Checker
   - Journalist / Writer
   - Editorial QA Reviewer
   - SEO Specialist
   - Editor-in-Chief / Orchestrator
5. **Validates evidence** before accepting research claims, including public-URL and SSRF checks.
6. **Produces article drafts and revisions** with structured research/fact-check/QA records.
7. **Presents the package for human review** in Mission Control.
8. **Publishes only after explicit human approval**—by default through a separate publish action, or through the opt-in auto-publish setting (default off).
9. **Serves the public news site** with article pages, categories, search, RSS, sitemaps, structured data and editorial policy pages.
10. **Tracks all LLM usage**, estimated costs, agent runs, workflow transitions, audit logs and system events.

### Design principles

- **Human approval is mandatory.** The AI pipeline can prepare a package for review but cannot approve, reject or publish it. Auto-publish after approval is an explicit opt-in runtime setting, default off, and still requires a human to approve.
- **Evidence before prose.** Research claims are stored with claim/evidence records; fact-check decisions gate progression.
- **No silent provider fallback.** Each task type resolves to a configured provider and model. A missing provider key fails clearly instead of silently switching providers.
- **Auditable operations.** Admin logins, settings changes, model routing changes, prompt versions, approvals, edits, workflow transitions and scheduler actions create audit/event records.
- **Budget and concurrency guards.** LLM spend, parallel agent runs, daily articles and retries are bounded by runtime settings.
- **Safe public web access.** Agent research tools fetch only validated public URLs and block localhost, private networks, credentials in URLs and unsafe redirects.
- **Same-origin admin traffic.** The browser talks to a Next.js proxy; the FastAPI API remains internal to the container network.

---

## System Architecture

```mermaid
flowchart LR
    User[Public reader] --> Web[Next.js public site<br/>port 3000]
    Editor[Editor / Administrator] --> Admin[Mission Control<br/>Next.js admin UI]
    Admin --> Proxy[Next.js same-origin proxy<br/>/api/admin/*]
    Proxy --> API[FastAPI API<br/>port 8000]

    Web --> API
    API --> PG[(PostgreSQL 17)]
    API --> Redis[(Redis 7)]
    Redis --> Worker[Celery Worker<br/>concurrency 4]
    Redis --> Beat[Celery Beat]
    Worker --> PG
    Beat --> Redis
    Worker --> LLM[LLM providers<br/>DeepSeek / OpenCode]
    Worker --> Feeds[RSS feeds]
    Worker --> WebPages[Public web pages<br/>and search provider]
    API --> LLM
```

### Runtime components

| Component | Container / service | Responsibility |
|---|---|---|
| Public website and admin UI | `frontend` (`newsforge-frontend`) | Next.js 16 App Router; public pages and Mission Control; exposes same-origin admin API proxy and RSS/sitemap routes. |
| REST API | `api` (`newsforge-api`) | FastAPI application; public, ingestion, editorial and admin APIs; auth, settings, health, SSE. |
| Background worker | `celery-worker` (`newsforge-worker`) | Runs ingestion, story discovery, selection and editorial pipeline tasks. |
| Scheduler | `celery-beat` (`newsforge-beat`) | Emits heartbeat and scheduler tick tasks; the tick dispatches due jobs from `scheduled_job_configs`. |
| Video renderer (optional) | `video-renderer` (`newsforge-renderer`) | Remotion/Chromium/FFmpeg render service on port 3900; Compose profile `render`; started locally or on a dedicated render host. |
| Database | `postgres` (`newsforge-postgres`) | PostgreSQL 17; primary store for content, agents, workflow, auth, usage and audit data. |
| Broker / cache | `redis` (`newsforge-redis`) | Celery broker/results, public and admin rate limits, scheduler heartbeat, transient lock/rate-limit keys. |
| External services | Internet | RSS feeds, public web pages, search provider (`ddgs`), and the configured LLM provider (DeepSeek and/or OpenCode). |

### Request and data paths

- **Public browser → public site → API:** Next.js server components fetch public API endpoints using `NEWSFORGE_API_URL` (default `http://api:8000` in Docker).
- **Admin browser → Mission Control → Next.js proxy → API:** Mission Control uses `/api/admin/[...path]`, which forwards cookies, CSRF headers, request bodies and response cookies to the API. The browser never talks directly to port 8000.
- **API → Celery → Redis → Worker:** Manual API actions and scheduled ticks enqueue tasks; the Celery worker runs async SQLAlchemy services with `asyncio.run`.
- **Worker → LLM provider:** The worker creates an OpenAI-compatible client per agent run. Requests are routed by task type through `llm_model_configs` (database override) or environment defaults.
- **Worker → Postgres:** All agent outputs, evidence, usage, workflow transitions and events are committed through async SQLAlchemy sessions.

---

## Technology Stack

### Backend

| Area | Technology |
|---|---|
| Language / runtime | Python 3.12 (container image `python:3.12-slim`) |
| Web framework | FastAPI |
| ASGI server | Uvicorn |
| ORM | SQLAlchemy 2 async |
| Database driver | `asyncpg` |
| Migrations | Alembic |
| Validation/settings | Pydantic / `pydantic-settings` |
| Task queue | Celery with Redis broker and result backend |
| HTTP client | `httpx` |
| Feed parsing | `feedparser` |
| HTML parsing | BeautifulSoup |
| Web search | `ddgs` |
| AI SDK | `openai` Python client + OpenAI Agents SDK (`openai-agents`) |
| Video narration | Google Cloud TTS (Chirp 3 HD default, Studio selectable) with Edge TTS fallback |
| Video processing | FFmpeg / ffprobe |
| Video renderer | Remotion (`video-renderer/`, React + Node) |
| Image research | Openverse API + Wikimedia Commons API |
| Caching/rate limits | Redis async client |

### Frontend

| Area | Technology |
|---|---|
| Framework | Next.js 16.5.3 App Router |
| UI runtime | React 19.3.1 |
| Language | TypeScript 5.9 |
| Styling | Tailwind CSS 4.3, `clsx`, `tailwind-merge`, `class-variance-authority` |
| Icons | `lucide-react` |
| Linting | ESLint 9 with `eslint-config-next` |
| Rendering | Server components for public pages; client components for interactive Mission Control screens; production output is Next.js standalone |

### Infrastructure

- Docker Compose orchestration
- PostgreSQL 17 Alpine
- Redis 7 Alpine
- Local ports bound to `127.0.0.1` by default (`3000` frontend, `8000` API, `5432` Postgres, `6379` Redis)

---

## Repository Layout

```text
newsforge-ai/
├── backend/
│   ├── app/
│   │   ├── agents/              # Agent builders, prompt loader, prompt markdown files
│   │   │   └── video/           # Video Scriptwriter + Storyboard Director builders
│   │   ├── api/
│   │   │   ├── admin/           # Mission Control API, auth, deps, videos router
│   │   │   └── v1/              # Public, ingestion, editorial, media, health APIs
│   │   ├── core/                # Config, LLM settings, Celery, exceptions
│   │   ├── db/                  # SQLAlchemy engine/session/base
│   │   ├── ingestion/           # Feed fetch, normalization, categorization
│   │   ├── models/              # All database ORM entities
│   │   ├── orchestration/       # Pipeline stages, state machine, retries, transitions
│   │   ├── schemas/             # Pydantic request/response and agent output schemas (incl. video/)
│   │   ├── scripts/             # Admin/job bootstrap and cover-image backfill scripts
│   │   ├── services/            # Business logic: auth, workflow, budget, evidence, video/
│   │   ├── tasks/               # Celery ingestion, editorial, scheduler and video tasks
│   │   └── tools/               # Research search, image search, page fetch, extraction, validation
│   ├── media/                   # Runtime media directories (.gitkeep placeholders)
│   ├── migrations/              # Alembic environment and schema revisions
│   ├── requirements.txt
│   ├── Dockerfile
│   └── alembic.ini
├── frontend/
│   ├── app/                     # Next.js public pages, admin pages, API proxy, feeds/sitemaps
│   ├── components/              # UI, layout, article and admin components
│   ├── hooks/                   # Admin data fetching hook
│   ├── lib/                     # Public API client, admin API client, formatting, navigation
│   ├── public/                  # Static assets
│   ├── types/                   # TypeScript API/domain types
│   ├── package.json
│   ├── next.config.ts
│   └── Dockerfile
├── video-renderer/              # Remotion compositions, vector character/prop library, HTTP render service
│   ├── src/                     # Root, Video, illustrations, compositions, scenes, types
│   ├── render.mjs               # Standalone CLI renderer
│   ├── server.mjs               # HTTP render service (port 3900)
│   ├── package.json / package-lock.json
│   ├── tsconfig.json
│   └── Dockerfile
├── plan.md                      # Marketing/Growth agent plan (not yet implemented)
├── docker-compose.yml
├── .env.example                 # Documented configuration template (no real secrets)
├── .gitignore
└── README.md
```

Generated artifacts such as `.env`, `node_modules/`, `.next/`, `__pycache__/`, `celerybeat-schedule*`, logs, TypeScript build info and generated video media under `backend/media/videos/` are ignored by Git.

---

## Editorial Pipeline

### 1. News ingestion

Sources are stored in `sources` and managed through the authenticated ingestion API.

1. A source has a name, base URL, required RSS/Atom `feed_url`, source type (`rss`, `api`, `website`, `official`), language and reliability score.
2. `app/ingestion/fetcher.py` fetches the feed with a 20-second timeout and parses it with `feedparser`.
3. `app/ingestion/normalizer.py`:
   - removes `utm_*`, `fbclid`, `gclid`, `mc_cid` and `mc_eid` tracking parameters;
   - normalizes scheme/hostname/path/query;
   - strips HTML from titles/summaries;
   - computes a SHA-256 content hash from normalized title and summary.
4. `app/ingestion/categorizer.py` assigns a preliminary category using deterministic keyword rules.
5. Items are inserted with `ON CONFLICT DO NOTHING` on `canonical_url`, preventing duplicate raw items.
6. Every run is recorded in `ingestion_runs` with fetched/inserted/duplicate/error counts; source status and errors are updated on `sources`.

The current collector is sequential across active sources. `source_type` is retained as metadata; ingestion currently requires a `feed_url` and fetches RSS/Atom feeds.

### 2. Story discovery

`discover_story_candidates` in `app/services/story_service.py`:

- reads recent unlinked `raw_news_items` (default window: 48 hours, max 200 items);
- tokenizes titles using stopword filtering;
- clusters items when Jaccard similarity is sufficient, with category compatibility and sensitive-topic context;
- computes a base score from:
  - 25 base points;
  - recency (up to 30 points over 48 hours);
  - source reliability (20% of a 0–100 score);
  - cluster size (`min(cluster_size, 5) * 8`);
- maps score to priority 1–5 (higher score = lower numeric priority);
- detects sensitive topics such as elections, politics, war/conflict, crime/accusations, medical/health, financial claims and breaking news;
- stores the resulting story in `stories` with metadata including score, cluster size, source count and sensitive topics.

### 3. Story selection

`select_stories_for_pipeline` selects `discovered` stories for pipeline runs only when:

- at least one LLM provider API key is configured;
- daily/monthly budget limits are not exceeded;
- running agent count is below `max_concurrent_agent_runs`;
- active pipeline count leaves capacity;
- today's **published** article count is below `max_articles_per_day`.

Eligible stories are ordered by priority and discovery recency, marked with `metadata_json.queued_at`, and queued as `run_story_pipeline` Celery tasks.

### 4. Pipeline state machine

The orchestration state machine lives in `backend/app/orchestration/state_machine.py` and `transitions.py`. Every story transition is stored in `workflow_transitions` with actor, reason and details.

```mermaid
stateDiagram-v2
    [*] --> discovered
    discovered --> researching
    researching --> fact_checking
    researching --> needs_revision
    fact_checking --> writing
    fact_checking --> needs_revision
    writing --> qa_review
    writing --> needs_revision
    qa_review --> pending_approval
    qa_review --> needs_revision
    pending_approval --> approved
    pending_approval --> rejected
    pending_approval --> needs_revision
    pending_approval --> on_hold
    approved --> published
    approved --> needs_revision
    approved --> rejected
    needs_revision --> researching
    needs_revision --> writing
    needs_revision --> qa_review
    on_hold --> researching
    on_hold --> writing
    on_hold --> qa_review
    on_hold --> needs_revision
    failed --> researching
    failed --> writing
    failed --> qa_review
    published --> archived
    rejected --> archived
```

Important invariants:

- `approved -> published` is only permitted for the `publisher` actor type.
- AI/workflow actors cannot target `published`.
- Human actors can make review decisions but cannot directly publish without an approved state.
- Public queries require `Article.status == "published"` **and** a non-null `published_at`.

### 5. Editorial stages

| Order | Stage | Agent / task type | Main output | Advancement rule |
|---|---|---|---|---|
| 1 | Research | `researcher` / `research` | `ResearchReport`, validated `StoryClaim` and `ClaimEvidence` records | Must produce at least one validated, evidence-backed key fact; otherwise `needs_revision`. |
| 2 | Fact check | `fact_checker` / `fact_check` | `FactCheckReport`, claim status updates | Only `decision == "verified"` advances to writing; other decisions go to `needs_revision`. |
| 3 | Writing | `journalist` / `writing` | `Article` draft, `ArticleRevision`, `ArticleSource` links | Empty article bodies are rejected. Creates/updates the article and moves to `qa_review`. |
| 4 | Editorial QA | `editorial_qa` / `editorial_qa` | `QAReport`, `EditorialReview` | `approved_for_human_review` advances; other decisions go to `needs_revision` with feedback and resume at writing. |
| 5 | SEO | `seo` / `seo` | SEO title, description, slug, tags, category, social copy, internal links, schema type | Updates article metadata and continues to Editor-in-Chief. |
| 6 | Editor-in-Chief | `editor_in_chief` / `editor_in_chief` | `EditorInChiefReport`, latest QA review | `approve_for_human_review` moves to `pending_approval`; any other decision returns to `needs_revision`. |

### 6. Human review and publishing

Mission Control approval endpoints implement the human gate:

- **Approve:** allowed from `pending_approval`; records a `HumanApproval` and moves the story/article to `approved`.
- **Reject:** allowed from `pending_approval`, `needs_revision`, `on_hold` or `approved`; moves to `rejected`.
- **Request revision:** allowed from `pending_approval`, `approved` or `on_hold`; records reviewer feedback and moves to `needs_revision`.
- **Place on hold:** moves a non-terminal article/story to `on_hold` with a reason.
- **Publish:** separate action; only allowed when story and article are both `approved`. Sets `published_at`, transitions to `published`, and writes audit/event records.
- **Auto-publish after approval (optional, default off):** when runtime setting `auto_publish_after_approval` is enabled, a human `approve` decision immediately runs the same publish step and records `article.auto_published`. Existing approved articles are not published retroactively, and AI agents still cannot approve or publish on their own.
- **Edit article:** editors can update title, summary, content, category, SEO fields, featured image URL and source URLs in editable states. Each edit creates a new `ArticleRevision` and audit record.

Approval detail payloads combine the article, story, original sources, research report, fact-check report, claims and evidence, editorial reviews, agent runs, workflow transitions, revisions and human approvals.

### 7. Retries, holds and failures

- Each stage runs through `run_with_retries` using runtime `max_agent_retries`.
- Retries use exponential backoff: `min(20s, 1s * 2**attempt)`.
- `AgentControlError`, `BudgetExceededError` and `ConcurrencyLimitError` are not retried.
- Missing prerequisites pause a story into `on_hold`.
- Stage failures are routed through `_mark_hold_or_fail`, which applies hold/failure state with metadata used by retries and the workflow board.
- Workflow metadata retains `resume_stage`, `revision_stage`, revision feedback, QA issues, agent run IDs and last error.
- Mission Control flags stuck workflows: active states after 2 hours and review states after 24 hours.

---

## AI Agents, Tools and LLM Routing

### Agent roster

| Display / agent name | Task type | Responsibility | Output schema |
|---|---|---|---|
| Researcher | `research` | Investigate story with tools, find primary/corroborating sources and evidence. | `ResearchReport` |
| Fact Checker | `fact_check` | Challenge research claims against cited evidence and flag contradictions/unsupported claims. | `FactCheckReport` |
| Journalist / Writer | `writing` | Write an original article using only supported research and fact-check restrictions. | `ArticleDraft` |
| Editorial QA Reviewer | `editorial_qa` | Check accuracy, citations, originality, structure, legal/privacy/advertising policy and readability. | `QAReport` |
| SEO Specialist | `seo` | Produce discoverability metadata without altering factual claims. | `SEOResult` |
| Editor-in-Chief | `editor_in_chief` | Review the complete package and recommend human review or revision; cannot publish. | `EditorInChiefReport` |
| Video Scriptwriter | `video_script` (`video_scriptwriter`) | Convert approved articles + verified research into SHORT/LONG narration scripts with claim references. | `VideoScript` |
| Storyboard Director | `video_storyboard` (`storyboard_director`) | Convert scripts into timed animated scenes with validated illustration characters/props/settings. | `Storyboard` |
| Video Editor / Animation Director | `video_edit` (`video_editor`) | Read script + storyboard and direct shot-by-shot character staging, looks, timed actions, props, camera moves, effects and cuts. | `VideoEditPlan` |

The `classification` task slot exists in model routing; current ingestion categorization is deterministic keyword-based rather than an LLM call. Video agents are implemented in `backend/app/agents/video/`.

### Prompts and structured output

- Default prompts live as markdown files in `backend/app/agents/prompts/*.md`.
- Active prompts can be overridden in the database through `agent_prompts`. Creating a new prompt version deactivates older versions for that agent and records audit/event entries.
- For schemas, the factory appends the Pydantic JSON schema to the prompt and requires one JSON object. Agent outputs are parsed/validated server-side before being saved.
- Prompt loading resolves the latest active database prompt first, then falls back to the markdown file.

### Research tools and limits

Research stages use `ResearchToolset` (`backend/app/tools/research_tools.py`):

| Tool | Purpose |
|---|---|
| `search_web` | DuckDuckGo search (`ddgs`) for leads; snippets are explicitly not verified evidence. |
| `read_url` | Fetch a validated public page and return metadata plus extracted main text. |
| `extract_metadata` | Extract title, publisher, publication date, canonical URL, description and source type. |
| `extract_evidence` | Return passages relevant to a claim from a fetched page. |
| `search_database` | Search collected `raw_news_items` in Postgres. |
| `get_story_sources` | Load original source items linked to the current story. |

Limits and safeguards:

- `max_sources` comes from runtime `max_research_sources` (default 5).
- Web search calls are bounded by `max(4, max_research_sources)`.
- Page reads are bounded by `max_sources + 2` (cached URLs do not count again).
- Research agent `max_turns = 20`; fact-checker `max_turns = 12`; writing/QA/SEO/EIC use `max_turns = 4`.
- `fetch_page` allows at most 3 redirects, 2 MB response size, 12-second timeout, and only HTML/XHTML/text/JSON/XML/RSS/Atom content types.
- Every URL (including redirect targets) is validated before fetching:
  - only `http`/`https`;
  - no embedded username/password;
  - hostname must resolve to global public IP addresses;
  - blocks localhost, `.local`, `.localhost`, `.internal`, `.intranet`, `.home.arpa`, private, loopback, link-local, multicast, reserved and unspecified addresses.

### Evidence validation

- `validate_evidence` checks claim length, public URL syntax, DNS/IP safety, excerpt/source metadata and confidence normalization.
- Rejected evidence is recorded in the research report's `validation` payload; accepted facts become `StoryClaim` rows with `ClaimEvidence` rows.
- Fact-check outputs update claim statuses (`verified`, `unsupported`, `contradicted`, `needs_revision`, `unverified`) and add supporting/contradicting/contextual evidence entries where valid URLs are supplied.

### Cover image enrichment

Cover images are handled by a **deterministic service, not an AI agent**:

- `image_service.ensure_cover_image()` searches **Openverse** (license-safe filter) with a **Wikimedia Commons** fallback, downloads a permissible image to `backend/media/articles/`, sets `article.featured_image_url` and records creator/license/source under `seo_metadata.image_metadata`.
- It runs at the end of the **SEO stage** (`run_seo_stage`) when an article has no cover.
- `approval_service.publish_article()` runs the same guard again before publishing, so legacy/approved articles without a cover get one when published.
- Backfill all missing covers: `docker compose exec api python -m app.scripts.backfill_cover_images` (covers all non-rejected/archived articles).
- If no license-safe image is available, the pipeline logs a warning and continues without blocking; cover metadata remains in the static files and `seo_metadata`.

### LLM providers

The backend supports two provider families through one OpenAI-compatible interface:

| Provider ID | Default base URL | Notes |
|---|---|---|
| `deepseek` | `https://api.deepseek.com` | Requires `DEEPSEEK_API_KEY`. |
| `opencode` | `https://opencode.ai/inference/openai/v1` | Requires `OPENCODE_API_KEY`. Use `https://opencode.ai/inference/go/openai/v1` for OpenCode Go. |

Provider details:

- `app/core/llm_config.py` defines `SUPPORTED_PROVIDERS`, provider aliases, API-key/base-URL lookup, configuration checks, model defaults and pricing defaults.
- `app/agents/factory.py` builds `AsyncOpenAI` clients and `OpenAIChatCompletionsModel` instances.
- For OpenCode, requests include:
  - a stable per-client `x-opencode-session` header (from `OPENCODE_SESSION_ID`, or generated as `newsforge-<uuid>` per client);
  - `User-Agent: newsforge-ai/1.0`.
- OpenCode Go requires the session header and may restrict model access by region or plan. Model IDs available on DeepSeek are not necessarily the same IDs available on OpenCode; for OpenCode Go, fetch the model catalog from `https://opencode.ai/inference/go/v1/models`.
- The provider is normalized from the database task config (`llm_model_configs`). If a task has no active database override, environment model defaults and provider `deepseek` are used.
- `PUT /api/v1/admin/settings/models` validates supported providers and writes a database override per task type.
- A missing key for the selected provider fails the run explicitly with a clear configuration error.

### Model routing and task defaults

Environment defaults are defined by `MODEL_CLASSIFICATION`, `MODEL_RESEARCH`, `MODEL_FACT_CHECK`, `MODEL_WRITING`, `MODEL_EDITORIAL_QA`, `MODEL_SEO` and `MODEL_EDITOR_IN_CHIEF`.

Mission Control → Settings → Models shows: task type, active provider/model, env default, source (`env default` or `database override`), temperature, max output tokens, active flag and update timestamp. Changes affect future LLM requests; in-flight requests keep their current model.

### Usage, cost and limits

- Every completed or failed LLM attempt records `llm_usage` with provider, model, input tokens, output tokens, estimated cost and duration.
- Cost is estimated from configured per-million-token rates:
  - DeepSeek flash/pro rates;
  - OpenCode default/pro rates.
- These are estimates (not provider invoices). On OpenCode Go, usage within the subscription allowance may have zero marginal billing while still being estimated at list prices for budgeting.
- Failed runs may record conservative estimated usage based on default input/output token counts.
- Runtime limits are editable in Mission Control and stored in `system_settings`, overriding environment defaults:
  - `max_daily_llm_budget_usd`
  - `max_monthly_llm_budget_usd`
  - `max_concurrent_agent_runs`
  - `max_agent_retries`
  - `max_articles_per_day`
  - `max_research_sources`
  - `auto_publish_after_approval` (boolean, default `false`)

---

## Phase 8: Animated Video Production

Grey Box Media can turn approved or published articles into animated news videos in two independent formats:

| Format | Dimensions | Target duration | Composition |
|---|---|---|---|
| `SHORT` | 1080×1920 (9:16) | 30–60 seconds | `NewsShort` |
| `LONG` | 1920×1080 (16:9) | 3–5 minutes | `NewsExplainer` |

### Pipeline

1. Create video projects for an approved/published article (SHORT and/or LONG).
2. **Video Scriptwriter** agent (`video_scriptwriter` / `video_script`) turns verified research, claims and article content into a structured narration script.
3. **Storyboard Director** agent (`storyboard_director` / `video_storyboard`) converts the script into timed scenes.
4. **Video Editor / Animation Director** agent (`video_editor` / `video_edit`) reads the script and storyboard and writes a timed `edit_plan` into the storyboard: 1–4 shots per scene, character staging/looks, timed actions, prop placement and motion, camera moves, effects and transitions. This runs automatically before rendering in the automation pipeline and can be triggered manually with `POST /videos/{id}/generate-edit-plan`.
5. **Video narration** is generated per scene through a provider abstraction: Google Cloud TTS (Chirp 3 HD by default, with Studio voices selectable) using SSML pauses and pace, plus script-driven delivery cues. Google audio has no word timestamps, so captions use pause-aware silence detection; Edge TTS remains a fallback with word-boundary timing. SRT/VTT captions and combined narration audio are stored as assets and loudness-normalized.
6. **Remotion** executes the `edit_plan` with the DirectorScene renderer: full-screen character-driven animation, timed actions and props, camera moves, effects and shot cuts, with **no text, captions, titles, labels or cover images in the rendered video**.
7. **FFmpeg** muxes the narration audio into the video (H.264 + AAC, faststart) and **technical QA** probes duration, dimensions, audio and file integrity.
8. A **final render** moves the video to `PENDING_APPROVAL`. Approval is tied to the exact render ID/checksum; publishing is a separate human action, unless `video_auto_publish` is enabled for the scheduled video job.

### Workflow states

`PLANNED → SCRIPTING → SCRIPT_READY → STORYBOARDING → STORYBOARD_READY → NARRATION → ASSET_PREPARATION → RENDERING → QA → PENDING_APPROVAL → APPROVED → PUBLISHED`

Side states: `NEEDS_REVISION`, `REJECTED`, `FAILED`, `ON_HOLD`. Preview renders stop at `QA`; only final renders can be approved and published.

### Storage and renderer service

- Generated media is stored locally under `backend/media/videos/<video_id>/` (`narration/`, `subtitles/`, `renders/`) and served through `/api/v1/media/videos/...` + the frontend `/media/...` proxy.
- `video-renderer/` is a standalone Node project with Remotion compositions and an HTTP render service on port `3900`. It is behind the Compose profile `render`:
  - Start it locally/dedicated: `docker compose --profile render up -d video-renderer`
  - Render output is written into the shared `/media/videos/...` volume; the backend then runs FFmpeg and QA.
- The backend worker calls `VIDEO_RENDERER_URL` (default `http://video-renderer:3900`). If the renderer service is not running, render jobs fail with a clear error. The 1 GB Oracle server is suitable for API/DB/UI and previews, not long-form final rendering; use a local or dedicated render worker for production renders.
- Remotion Free License applies for the confirmed individual / ≤3-person team use case; no Remotion account or API key is required.
- **Scheduled video automation:** the `video_generation` scheduler job runs every 180 minutes. It selects published articles that have no video project, chooses SHORT or LONG from article length/structure (or a forced `video_auto_format`), then runs script → storyboard → narration → final render. With `video_auto_publish=true` (default) the automation records a system approval tied to the exact final render and publishes it; turn it off to leave videos at Pending approval. Runtime settings: `video_auto_max_per_run` (default 1, max 10), `video_auto_max_per_day` (default 3, max 50), `video_auto_format` (`auto`/`SHORT`/`LONG`) and `video_auto_publish`.
- TTS defaults to Google Cloud TTS Chirp 3 HD (`en-US-Chirp3-HD-Charon`) via `VIDEO_TTS_PROVIDER=google` and `VIDEO_TTS_GOOGLE_VOICE`; Studio voices (`en-US-Studio-O`, `en-US-Studio-Q`) are selectable in Mission Control → Settings → Video narration. Edge TTS (`VIDEO_TTS_VOICE`, default `en-US-AriaNeural`) is used only when fallback is enabled and Google is unavailable. Mount the service-account JSON in the `secrets/google-tts/` folder (ignored by Git); the provider uses `GOOGLE_APPLICATION_CREDENTIALS` or auto-detects a single `.json` key in that folder.
- Visuals use the article cover image plus deterministic animated typography, timelines, charts, maps, quote/text scenes and a built-in **vector character/prop library** (presenter, reporter, engineer, voter, official, scientist, analyst, robot; laptop, desktop, server, phone, ballot box, chart, document, microphone, camera, globe, shield, chip, cloud/storm, money, court, building, magnifying glass). The Storyboard Director selects from validated `illustration_key`, `characters`, `props`, `setting` and `mood` allowlists—never arbitrary code. Charts remain illustrative; sourced figures stay in the article.

### Video models

Six Phase 8 tables extend the existing schema (`4d4e1f9fd24a_add_video_production_models.py`):

| Table | Purpose |
|---|---|
| `videos` | One project per article/format, dimensions, status, current script/storyboard/render pointers and publish timestamp. |
| `video_scripts` | Versioned narration scripts with hook, segments, claim references and model metadata. |
| `video_storyboards` | Versioned storyboard JSON, including scene timings, captions and narration asset metadata. |
| `video_assets` | Audio, subtitle and other assets with storage keys, checksums, license and attribution metadata. |
| `video_renders` | Immutable render versions (preview/final), dimensions, duration, file size, checksum, status and errors. |
| `video_approvals` | Human decisions tied to a specific render ID. |

### Video API and UI

Admin endpoints under `/api/v1/admin/videos`:

- `GET /videos`, `GET /videos/eligible-articles`, `GET /videos/{id}`, `GET /videos/{id}/jobs`
- `POST /videos` (create projects), `POST /videos/{id}/generate-script`, `/generate-storyboard`, `/generate-edit-plan`, `/generate-narration`, `/render-preview`, `/render`
- `POST /videos/{id}/approve`, `/request-revision`, `/reject`, `/publish`

Mission Control pages:

- `/admin/videos` — Video Studio queue, create project from approved/published article, status counters.
- `/admin/videos/[id]` — production actions, video preview, render history, script, storyboard, approvals and human decision modals.

Public endpoints/pages:

- `GET /api/v1/public/videos`, `GET /api/v1/public/videos/{slug}`
- `/videos` — published video listing
- `/videos/[slug]` — video player, source article link, transcript and sources

All video actions use the existing admin authentication/CSRF/roles and record `SystemEvent`/audit entries; publishing requires the exact approved final render and records the render checksum.

## Data Model

PostgreSQL stores 34 tables using UUID primary keys (where applicable), timezone-aware timestamps and JSONB for flexible structured payloads. Schema revisions live under `backend/migrations/versions/`.

### Ingestion

| Table | Purpose |
|---|---|
| `sources` | RSS/API/website/official source definitions, reliability score, active flag, fetch status. |
| `raw_news_items` | Normalized feed items, canonical URL, summary, author, category, content hash, publish/fetch times. |
| `ingestion_runs` | Per-source run history with counts and errors. |

### Editorial workflow

| Table | Purpose |
|---|---|
| `stories` | Candidate stories, status, priority and metadata (scores, stage/resume info, research summary, revision feedback). |
| `story_sources` | Many-to-many link between stories and raw news items with relevance score. |
| `research_reports` | Research agent findings and confidence score per story. |
| `story_claims` | Extracted claims with status (`unverified`, `verified`, `unsupported`, etc.). |
| `claim_evidence` | Supporting/contradicting/contextual evidence linked to claims. |
| `fact_check_reports` | Fact-check decisions, risk level and full report JSON. |
| `articles` | Draft/published article content, slug, category, SEO fields, source URLs and publish timestamp. |
| `article_revisions` | Version history for agent drafts and manual edits. |
| `article_sources` | Article-to-raw-item citation links with notes. |
| `editorial_reviews` | QA and Editor-in-Chief reports/decisions linked to article and story. |
| `workflow_transitions` | Immutable transition log with from/to state, actor, reason and details. |
| `human_approvals` | Human approve/reject/revision decisions with reviewer and comments. |

### Agents and LLM

| Table | Purpose |
|---|---|
| `agents` | Agent definitions: name, role, description, provider/model, active flag. |
| `agent_runs` | Each agent execution with task type, input/output, status, timings and error. |
| `agent_events` | Event stream per run (started, completed, failed, etc.). |
| `llm_model_configs` | Per-task provider/model override with temperature, max tokens and active flag. |
| `llm_usage` | Token counts, estimated cost and duration per LLM call. |
| `agent_prompts` | Versioned database prompt overrides per agent. |
| `agent_control_states` | Pause/resume state and reason per agent. |

### Platform and administration

| Table | Purpose |
|---|---|
| `admin_users` | Mission Control users, roles and scrypt password hashes. |
| `admin_sessions` | Hashed session tokens, CSRF tokens, expiry and request metadata. |
| `scheduled_job_configs` | Scheduler job definitions, intervals, enablement, last/next run and last result. |
| `system_settings` | Runtime setting overrides with updater identity. |
| `system_events` | System-wide operational events for logs, dashboards and SSE. |
| `audit_logs` | Security/editorial audit trail with actor, action, entity and JSON details. |

---

## API Reference

Base URL in Docker: `http://localhost:8000`. FastAPI documentation is available at `/docs` and `/openapi.json`.

### Conventions

- API prefix: `/api/v1`.
- Public API rate limit: 120 requests/minute per client IP, implemented in Redis.
- Public responses use cache headers (`public, max-age=60, stale-while-revalidate=120`; feeds use longer caching).
- Admin authentication uses cookies:
  - `nf_admin_session` — HttpOnly session cookie;
  - `nf_csrf_token` — readable CSRF cookie.
- Mutating admin requests require `X-CSRF-Token` matching the session CSRF token.
- Browser Mission Control calls go through the Next.js proxy `/api/admin/*` (which maps to `/api/v1/admin/*` on the API).

### Admin authentication

| Method | Path | Description |
|---|---|---|
| `POST` | `/api/v1/admin/auth/login` | Authenticate email/password, set session and CSRF cookies. |
| `POST` | `/api/v1/admin/auth/logout` | Revoke session (CSRF protected). |
| `GET` | `/api/v1/admin/auth/me` | Current user, CSRF token and permission flags. |
| `POST` | `/api/v1/admin/auth/change-password` | Change current user's password (CSRF protected). |

### Mission Control admin API

All routes below are under `/api/v1/admin` and require authentication.

| Area | Endpoints |
|---|---|
| Dashboard | `GET /dashboard` |
| Agents | `GET /agents`, `GET /agents/{agent_id}`, `GET /agents/{agent_id}/runs` |
| Agent controls (admin) | `POST /agents/{agent_id}/pause`, `/resume`, `/enable`, `/disable`; `POST /agents/{agent_id}/runs/{run_id}/retry` |
| Approvals | `GET /approvals`, `GET /approvals/{article_id}` |
| Review decisions | `POST /approvals/{article_id}/approve`, `/reject`, `/revision`, `/hold`, `/publish` |
| Articles | `GET /articles`, `GET /articles/{article_id}`, `PATCH /articles/{article_id}` |
| Workflows | `GET /workflows`, `GET /workflows/{story_id}`, `POST /workflows/{story_id}/retry` |
| Video Studio | `GET/POST /videos`, `GET /videos/{id}`, `GET /videos/eligible-articles`, `GET /videos/{id}/jobs`; `POST /videos/{id}/generate-script`, `/generate-storyboard`, `/generate-edit-plan`, `/generate-narration`, `/render-preview`, `/render`, `/approve`, `/request-revision`, `/reject`, `/publish`, `POST /videos/tts/preview` |
| Research feed | `GET /research` |
| Usage | `GET /usage` |
| Scheduler jobs | `GET /jobs`, `GET /jobs/executions`, `PUT /jobs/{job_name}` (admin), `POST /jobs/{job_name}/run` (admin) |
| Events | `GET /events`, `GET /events/stream` (SSE) |
| Health | `GET /health` |
| Settings | `GET /settings` (admin), `PUT /settings` (admin + CSRF) |
| Model routing | `PUT /settings/models` (admin + CSRF) |
| Prompt versions | `POST /settings/prompts` (admin + CSRF) |
| Audit | `GET /audit-logs` (admin, filters: actor/action/entity_type/entity_id/limit/offset) |

Role summary:

- **`viewer`**: read-only access to non-admin-only views.
- **`editor`**: viewer capabilities plus approvals, publishing decisions, article edits, workflow retry, and ingestion/editorial operator routes.
- **`admin`**: editor capabilities plus agent controls, scheduler controls, runtime settings, model/prompt configuration and audit log access.

### Public API

Located under `/api/v1/public`:

| Method | Path | Description |
|---|---|---|
| `GET` | `/articles` | Published article list with pagination and optional category filter. |
| `GET` | `/articles/{slug}` | Published article detail. |
| `GET` | `/featured` | Published articles used by featured/homepage components. |
| `GET` | `/trending` | Published articles used by trending components. |
| `GET` | `/categories` | Published article counts grouped by canonical category. |
| `GET` | `/categories/{slug}` | Published articles in a category. |
| `GET` | `/search` | Published full-text-like search across title/summary/SEO/content/metadata. |
| `GET` | `/related/{article_id}` | Related published articles (same category, fallback recent). |
| `GET` | `/rss.xml` | RSS 2.0 feed of the latest 30 published articles. |
| `GET` | `/videos` | Published videos (optional `format=SHORT` or `format=LONG`). |
| `GET` | `/videos/{slug}` | Published video detail with media URL, poster, transcript, sources. |

### Ingestion API

Protected by admin authentication:

| Method | Path | Description |
|---|---|---|
| `POST` | `/api/v1/ingestion/sources` | Create a source. Body: `name`, `base_url`, `feed_url`, optional `source_type`, `language`. |
| `GET` | `/api/v1/ingestion/sources` | List sources. |
| `POST` | `/api/v1/ingestion/run` | Queue collection for all active sources. |
| `POST` | `/api/v1/ingestion/sources/{source_id}/run` | Queue collection for one source. |
| `GET` | `/api/v1/ingestion/jobs/{task_id}` | Celery task state/result. |
| `GET` | `/api/v1/ingestion/news` | List raw news items. |
| `GET` | `/api/v1/ingestion/runs` | List ingestion runs. |

### Editorial operator API

Protected by admin authentication under `/api/v1/editorial`:

- Story create/list/detail/run, discovery and selection triggers, job state
- Article list/detail and approve/reject/request-revision/publish
- Agent list/runs/details, usage budget/summary, model configs and prompts

These lower-level endpoints remain available for scripts/operators; normal Mission Control usage goes through `/api/v1/admin`.

### Health endpoints

| Method | Path | Description |
|---|---|---|
| `GET` | `/api/v1/health/live` | API process liveness. |
| `GET` | `/api/v1/health/ready` | Readiness: checks PostgreSQL and Redis connectivity. |
| `GET` | `/` | Application metadata and docs path. |

---

## Frontend

### Public website

| Route | Purpose |
|---|---|
| `/` | Homepage with hero/featured stories, latest and category sections. |
| `/latest` | Latest published news with pagination. |
| `/category/[slug]` | Category listing pages (AI, technology, business, science, world, etc.). |
| `/article/[slug]` | Article detail with body, sources, related articles, share/copy-link controls and NewsArticle JSON-LD. |
| `/search` | Search published articles. |
| `/about` | About page. |
| `/contact` | Contact page using configured contact email. |
| `/editorial-policy` | Editorial/AI policy page. |
| `/privacy`, `/terms` | Legal/policy pages. |
| `/rss.xml` | Frontend RSS route backed by public API data. |
| `/videos` | Published video listing (Shorts and Explainers). |
| `/videos/[slug]` | Video player, transcript, source article link and sources. |
| `/sitemap.xml`, `/news-sitemap.xml`, `/robots.txt` | SEO discovery endpoints. |

Public site uses `lib/api.ts` for server-side API calls and includes `AppChrome`, responsive navigation, category badges, article cards/images, pagination and JSON-LD helpers.

### Mission Control

| Route | Purpose |
|---|---|
| `/admin/login` | Admin sign-in. |
| `/admin` | Overview dashboard (workflow counts, budget, recent activity, health summaries). |
| `/admin/workflows` | Workflow board by status with search and stuck indicators. |
| `/admin/workflows/[story_id]` | Story workflow detail, transitions, agent runs, research/fact-check/QA context and retry controls. |
| `/admin/videos` | Video Studio: create projects from approved/published articles, queue and status counters. |
| `/admin/videos/[id]` | Script/storyboard review, narration/render actions, video preview, render history and human approval/publish. |
| `/admin/approvals` | Human approval queue. |
| `/admin/approvals/[article_id]` | Review workspace: article preview/edit, sources, claims/evidence, research, fact-check, QA/EIC reports, decisions, publish. |
| `/admin/articles` | All article listings/filters. |
| `/admin/research` | Research feed and candidate stories. |
| `/admin/agents` | Agent status, active/paused/disabled state and current run summary. |
| `/admin/agents/[id]` | Agent detail, run history, events and control actions. |
| `/admin/logs` | Unified event/log feed. |
| `/admin/jobs` | Scheduler jobs, intervals, enablement, manual run and execution history. |
| `/admin/health` | System component health details. |
| `/admin/usage` | LLM usage analytics, per-agent/provider/model costs and budgets. |
| `/admin/audit` | Audit log filters and entity links (admin only). |
| `/admin/settings` | Runtime limits (including published/day limit + auto-publish toggle), task model routing/providers, prompt versions and system information. |

### Admin client behavior

- `lib/admin-api.ts` calls same-origin `/api/admin/*`, includes cookies and automatically sends `X-CSRF-Token` from the CSRF cookie for mutations.
- `app/api/admin/[...path]/route.ts` proxies GET/POST/PUT/PATCH/DELETE/OPTIONS to the API, forwards cookies/CSRF/user-agent/forwarded IPs, preserves `Set-Cookie`, and strips hop-by-hop response headers.
- `hooks/use-admin-data.ts` handles loading/error/refresh and redirects to `/admin/login` on 401.
- `next.config.ts` sets CSP and security headers; `connect-src 'self'` is why the browser uses the same-origin proxy.

---

## Security Model

### Authentication and session security

- Passwords hashed with `scrypt` (N=2^14, r=8, p=1, 32-byte key, per-user random salt).
- Session tokens are random, stored hashed (SHA-256) in `admin_sessions`, and expire according to `ADMIN_SESSION_TTL_HOURS`.
- Session and CSRF cookies are `SameSite=Lax`; `Secure` is controlled by `ADMIN_SECURE_COOKIES`.
- Failed login attempts are counted per IP in Redis for `ADMIN_LOGIN_WINDOW_MINUTES` with limit `ADMIN_LOGIN_MAX_ATTEMPTS`, returning HTTP 429 with `Retry-After`.
- Logout revokes the database session and clears cookies.
- Mutating admin routes require a CSRF header compared in constant time against the session CSRF token.
- Role checks are enforced server-side (`require_editor`, `require_administrator`, CSRF variants).

### Editorial safety

- No AI agent can publish.
- Fact-checking gates writing; QA gates Editor-in-Chief; Editor-in-Chief gates human review.
- Public site and public API only expose `published` articles with a non-null `published_at`.
- Human decisions, content edits, revisions, model/prompt/settings changes and workflow transitions are recorded in audit/event logs.

### Research and fetch safety

- SSRF protections reject localhost/private/reserved addresses before fetch and on every redirect.
- URL credentials, non-HTTP schemes and disallowed content types are rejected.
- Response size, timeout and redirect limits prevent runaway fetches.
- Search snippets are treated as leads, not verified evidence; only accessed pages/source items are expected as evidence URLs.

### Browser and deployment security

- Next.js sends CSP, `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy` and removes the `X-Powered-By` header.
- No permissive CORS is configured; browser admin calls remain same-origin through the Next.js proxy.
- Secrets live in `.env` and are excluded from Git. Use `ADMIN_SECURE_COOKIES=true` behind HTTPS in production.

---

## Configuration

Copy `.env.example` to `.env` and fill in real values. Never commit `.env`.

### Core application

| Variable | Default / example | Purpose |
|---|---|---|
| `APP_NAME` | `Grey Box` | Application display name. |
| `APP_ENV` | `development` | Environment label shown in health/settings. Use `production` for deployments. |
| `APP_DEBUG` | `true` | Enables FastAPI debug and SQLAlchemy SQL echo; disable in production. |
| `POSTGRES_DB` | `newsforge` | Postgres database name used by the Compose service. |
| `POSTGRES_USER` | `newsforge` | Postgres user. |
| `POSTGRES_PASSWORD` | `replace_me` | Postgres password; change for any shared deployment. |
| `DATABASE_URL` | `postgresql+asyncpg://newsforge:replace_me@postgres:5432/newsforge` | Async SQLAlchemy URL. |
| `REDIS_URL` | `redis://redis:6379/0` | Celery broker and Redis cache/rate-limit connection. Celery results use DB `1` by replacing `/0` with `/1`. |

### LLM providers and model defaults

| Variable | Default / example | Purpose |
|---|---|---|
| `DEEPSEEK_API_KEY` | empty in code; example placeholder | DeepSeek API key. |
| `DEEPSEEK_BASE_URL` | `https://api.deepseek.com` | DeepSeek OpenAI-compatible base URL. |
| `OPENCODE_API_KEY` | empty | OpenCode API key. |
| `OPENCODE_BASE_URL` | `https://opencode.ai/inference/openai/v1` | OpenCode Console base URL; use `https://opencode.ai/inference/go/openai/v1` for Go. |
| `OPENCODE_SESSION_ID` | empty | Optional fixed `x-opencode-session`; when empty a UUID-based session is generated per client. |
| `MODEL_CLASSIFICATION` | `deepseek-flash` | Env default model for classification task slot. |
| `MODEL_RESEARCH` | `deepseek-flash` | Env default research model. |
| `MODEL_FACT_CHECK` | `deepseek-v4-pro` | Env default fact-check model. |
| `MODEL_WRITING` | `deepseek-flash` | Env default writing model. |
| `MODEL_EDITORIAL_QA` | `deepseek-v4-pro` | Env default QA model. |
| `MODEL_SEO` | `deepseek-flash` | Env default SEO model. |
| `MODEL_EDITOR_IN_CHIEF` | `deepseek-v4-pro` | Env default Editor-in-Chief model. |
| `MODEL_VIDEO_SCRIPT` | `deepseek-flash` | Env default Video Scriptwriter model. |
| `MODEL_VIDEO_STORYBOARD` | `deepseek-flash` | Env default Storyboard Director model. |
| `MODEL_VIDEO_EDIT` | `deepseek-flash` | Env default Video Editor / Animation Director model. |
| `DEEPSEEK_FLASH_INPUT_COST_PER_MILLION_USD` | `0.28` | Estimated DeepSeek flash input pricing. |
| `DEEPSEEK_FLASH_OUTPUT_COST_PER_MILLION_USD` | `0.42` | Estimated DeepSeek flash output pricing. |
| `DEEPSEEK_V4_PRO_INPUT_COST_PER_MILLION_USD` | `0.56` | Estimated DeepSeek pro input pricing. |
| `DEEPSEEK_V4_PRO_OUTPUT_COST_PER_MILLION_USD` | `1.68` | Estimated DeepSeek pro output pricing. |
| `OPENCODE_INPUT_COST_PER_MILLION_USD` | `0.15` | Estimated OpenCode default input pricing. |
| `OPENCODE_OUTPUT_COST_PER_MILLION_USD` | `0.60` | Estimated OpenCode default output pricing. |
| `OPENCODE_PRO_INPUT_COST_PER_MILLION_USD` | `0.66` | Estimated OpenCode pro input pricing. |
| `OPENCODE_PRO_OUTPUT_COST_PER_MILLION_USD` | `1.98` | Estimated OpenCode pro output pricing. |

Environment model defaults are only fallbacks. Per-task database overrides from Mission Control take precedence. For testing, all tasks can be routed to one model (for example OpenCode `deepseek-v4.1-flash`) via Settings → Models; running tasks keep their previous model and new runs pick up the override.

### Runtime limits

These set defaults; admins can override them in Mission Control → Settings.

| Variable | Default | Purpose |
|---|---|---|
| `MAX_DAILY_LLM_BUDGET_USD` | `2.0` | Daily LLM spend cap. |
| `MAX_MONTHLY_LLM_BUDGET_USD` | `30.0` | Monthly LLM spend cap. |
| `MAX_AGENT_RETRIES` | `2` | Retries per agent stage attempt. |
| `MAX_RESEARCH_SOURCES` | `5` | Research source/page budget. |
| `MAX_ARTICLES_PER_DAY` | `5` | Maximum articles **published** per UTC day (draft/pending/revision articles do not consume it). |
| `MAX_CONCURRENT_AGENT_RUNS` | `2` | Concurrent agent run cap. |
| `AUTO_PUBLISH_AFTER_APPROVAL` | `false` | Optional opt-in: publish immediately after a human approves. Default off. |
| `VIDEO_TTS_PROVIDER` | `google` | Default TTS provider: `google` or `edge`. |
| `VIDEO_TTS_GOOGLE_VOICE` | `en-US-Chirp3-HD-Charon` | Default Google Cloud TTS voice (US English). |
| `VIDEO_TTS_VOICE` | `en-US-AriaNeural` | Edge TTS fallback voice. |
| `VIDEO_TTS_SPEAKING_RATE` | `1.0` | Base narration speaking rate (0.75–1.30 in runtime settings). |
| `VIDEO_TTS_FALLBACK_ENABLED` | `true` | Fall back to Edge TTS when Google TTS is unavailable or fails. |
| `GOOGLE_APPLICATION_CREDENTIALS` | `/run/secrets/google-tts/credentials.json` | Mounted Google Cloud service-account JSON path inside the API/worker containers; a single `.json` key in the same folder is auto-detected if the configured filename is absent. |
| `VIDEO_AUTO_MAX_PER_RUN` | `1` | Max videos created per scheduled run (1–10). |
| `VIDEO_AUTO_MAX_PER_DAY` | `3` | Max video projects created per UTC day (1–50), including manual projects. |
| `VIDEO_AUTO_FORMAT` | `auto` | Format preference: `auto`, `SHORT` or `LONG`. |
| `VIDEO_AUTO_PUBLISH` | `true` | Auto-approve and publish completed automated videos; set `false` to require human review. |
| `VIDEO_RENDERER_URL` | `http://video-renderer:3900` | Internal URL of the optional Remotion render service. |

### Site and admin settings

| Variable | Default / example | Purpose |
|---|---|---|
| `PUBLIC_SITE_URL` | `http://localhost:3000` | Canonical public URL used for feeds/sitemaps/JSON-LD. |
| `FRONTEND_INTERNAL_URL` | `http://frontend:3000` | Internal frontend URL used by API health checks. |
| `CONTACT_EMAIL` | `contact@greybox.example` | Public contact address exposed by the site. |
| `ADMIN_EMAIL` | `admin@newsforge.local` | Bootstrap admin email. |
| `ADMIN_NAME` | `Grey Box Administrator` | Bootstrap admin display name. |
| `ADMIN_PASSWORD` | `replace_with_a_strong_password` | Password used by bootstrap if no `--password` is supplied. Change it. |
| `ADMIN_SESSION_TTL_HOURS` | `24` | Admin session lifetime. |
| `ADMIN_COOKIE_NAME` | `nf_admin_session` | Session cookie name. |
| `ADMIN_CSRF_COOKIE_NAME` | `nf_csrf_token` | CSRF cookie name. |
| `ADMIN_SECURE_COOKIES` | `false` | Set `true` behind HTTPS. |
| `ADMIN_LOGIN_MAX_ATTEMPTS` | `10` | Failed login limit per IP/window. |
| `ADMIN_LOGIN_WINDOW_MINUTES` | `15` | Failed login window. |

The Compose frontend service receives `NEWSFORGE_API_URL=http://api:8000`, `SITE_URL`, `NEXT_PUBLIC_SITE_URL` and `NEXT_PUBLIC_CONTACT_EMAIL`. Rebuild or restart the frontend after changing frontend-facing environment values.

---

## Getting Started

### Prerequisites

- Docker Engine with Docker Compose
- A configured LLM provider key (DeepSeek and/or OpenCode)
- For OpenCode Go: an active Go subscription and the Go base URL

### First-time setup

```bash
# 1. Configure secrets
cp .env.example .env
# Edit .env: set POSTGRES_PASSWORD, DATABASE_URL password, admin password,
# and at least one of DEEPSEEK_API_KEY / OPENCODE_API_KEY.

# 2. Start infrastructure and apply database migrations
docker compose up -d --build postgres redis
docker compose run --rm api alembic upgrade head

# 3. Bootstrap admin user, default agents and scheduler jobs
docker compose run --rm api python -m app.scripts.create_admin

# 4. Start the full stack
docker compose up -d --build
```

`create_admin` prints the email and either uses `ADMIN_PASSWORD`/`--password` or generates a random password once. Store it safely. Supported bootstrap roles are `admin`, `editor` and `viewer`; use `--reset-password` to reset an existing user.

### Service URLs

| Service | URL |
|---|---|
| Public website | `http://localhost:3000` |
| Mission Control | `http://localhost:3000/admin` |
| API root | `http://localhost:8000/` |
| Swagger UI | `http://localhost:8000/docs` |
| API liveness/readiness | `http://localhost:8000/api/v1/health/live` / `/ready` |

### Add a source and start content

1. Sign in to Mission Control and use the API/Swagger or ingestion endpoint to create a source:

```json
POST /api/v1/ingestion/sources
{
  "name": "Example News",
  "base_url": "https://example.com",
  "feed_url": "https://example.com/rss.xml",
  "source_type": "rss",
  "language": "en"
}
```

2. Trigger ingestion:
   - `POST /api/v1/ingestion/run` for all active sources, or
   - Mission Control → Jobs → run `rss_ingestion` now, or
   - wait for the scheduler.
3. Run `story_discovery` and then `story_selection` from Mission Control → Jobs (or wait for scheduled intervals).
4. Open Mission Control → Workflows to watch research/fact-check/writing/QA/SEO/EIC progression.
5. Review completed packages in **Approvals**; approve, reject, request revision, edit, hold or publish per your editorial decision.

### Useful commands

```bash
# Service state
docker compose ps

# Logs
docker compose logs -f api
docker compose logs -f celery-worker
docker compose logs -f celery-beat
docker compose logs -f frontend

# API shell / Python invocation
docker compose exec api python -m app.scripts.create_admin
docker compose exec api alembic current
docker compose exec api alembic upgrade head

# Frontend verification (from frontend/ or via container)
cd frontend && npm run typecheck && npm run lint && npm run build
```

---

## Operations

### Scheduler and Celery

Celery configuration (`backend/app/core/celery_app.py`):

- broker: Redis DB 0;
- result backend: Redis DB 1;
- JSON serialization, UTC, late acknowledgements, prefetch multiplier 1;
- worker concurrency `4` in Compose;
- beat schedule:
  - `scheduler_heartbeat` every 30 seconds;
  - `scheduler_tick` every 60 seconds.

`celery-beat` only emits the heartbeat and tick. `scheduler_tick` calls `run_due_jobs`, which reads enabled `scheduled_job_configs` whose `next_run_at` is due, locks rows with `FOR UPDATE SKIP LOCKED`, and dispatches allowed tasks.

Default jobs seeded by bootstrap:

| Job name | Celery task | Default interval | Description |
|---|---|---|---|
| `rss_ingestion` | `app.tasks.ingestion_tasks.collect_all_news` | 30 min | Collect all active RSS/Atom sources. |
| `story_discovery` | `app.tasks.editorial_tasks.discover_story_candidates` | 30 min | Cluster recent raw items into candidate stories. |
| `story_selection` | `app.tasks.editorial_tasks.select_and_start_stories` | 60 min | Select eligible stories and start pipelines. |

Mission Control → Jobs supports enabling/disabling jobs, changing intervals (1–1440 minutes), running a job now, and viewing scheduler execution events.

**Restart note:** backend code is bind-mounted for API/worker/beat in Compose, but environment changes from `.env` require recreating containers, not just restarting:

```bash
docker compose up -d --force-recreate api celery-worker
```

Restart `celery-beat` too if scheduler configuration/env changed. Rebuild `frontend` when frontend code/config changes (`docker compose up -d --build frontend`).

### Backup and persistence

Compose named volumes:

- `postgres_data` — PostgreSQL data; back up with `pg_dump` or a volume snapshot.
- `redis_data` — Redis append-only persistence; useful for broker/rate-limit state but not the source of truth.

Media directories under `backend/media/` are runtime placeholders (`articles`, `categories`, `thumbnails`) and should be mounted/persisted separately if custom media uploads are added.

---

## Observability and Health

### Admin system health

`GET /api/v1/admin/health` returns an overall status plus components:

- **PostgreSQL** — connection check.
- **Redis** — ping check.
- **Celery worker** — inspect/ping workers; reports worker count and names.
- **Celery Beat / Scheduler** — reads Redis key `nf:beat:heartbeat` (written every 30 seconds with 180-second TTL).
- **LLM providers** — configured provider list, API key presence, failed run count over the last 24 hours and last LLM request time.
- **Storage** — API container disk usage.
- **Frontend** — HTTP check against `FRONTEND_INTERNAL_URL`.

Overall status is derived from component statuses (`healthy`, `warning`, `error`). The health page displays component status, messages, latency and details.

### Events, logs and audit

- **`agent_events`** — agent run lifecycle/messages.
- **`system_events`** — operational events from admin, workflow, scheduler, approvals, publishing and ingestion views.
- **`audit_logs`** — authenticated actions with actor/action/entity/details.
- **`workflow_transitions`** — story/article state transition history.
- **Admin logs** aggregate system, agent, workflow, ingestion and approval events with filters.
- **SSE** at `/api/v1/admin/events/stream` streams new events (through the Next.js proxy) for live Mission Control updates.

---

## Deployment Checklist

- Set `APP_ENV=production` and `APP_DEBUG=false`.
- Use strong, unique `POSTGRES_PASSWORD` and `ADMIN_PASSWORD`; rotate bootstrap admin password after first login.
- Set `ADMIN_SECURE_COOKIES=true` and terminate TLS at a reverse proxy or load balancer.
- Set accurate `PUBLIC_SITE_URL`, `SITE_URL` and `NEXT_PUBLIC_SITE_URL`; rebuild the frontend if build-time public env values are used.
- Do not expose PostgreSQL (`5432`), Redis (`6379`) or the API (`8000`) publicly; place only the frontend behind the reverse proxy with TLS.
- Run Alembic migrations before starting new API/worker versions.
- Run exactly one Celery Beat instance to avoid duplicate scheduler ticks.
- Configure persistent Postgres backups and monitor disk usage for API/storage health.
- Configure provider keys through secret injection (not committed files) where possible; verify OpenCode region/model access or choose allowed models.
- Review runtime budgets, concurrency, daily article limits and provider costs before enabling scheduled automation.
- Monitor `/api/v1/health/ready`, admin health, worker/beat heartbeats, failed agent runs and budget usage.
- Confirm CSP/security headers and admin proxy behavior behind the production domain.

---

## Troubleshooting

| Symptom | Likely cause / fix |
|---|---|
| Admin API calls fail with 401/403 | Session expired or CSRF header missing. Sign in again; mutations must include `X-CSRF-Token` from the CSRF cookie. |
| Admin browser network calls blocked by CSP | Browser calls must use the same-origin `/api/admin/*` proxy, not direct port 8000. |
| API works but worker doesn't run tasks | Check Redis, worker logs, worker registration and concurrency. Recreate worker after env/code changes: `docker compose up -d --force-recreate celery-worker`. |
| Health shows worker error | Worker container may still be starting or not connected to Redis; wait for `celery@... ready` in worker logs, then ping health again. |
| Beat heartbeat missing | Beat not running, or beat/worker created before new system tasks were registered. Start beat and recreate worker; heartbeat key expires after 180 seconds. |
| LLM calls return 401/400 | Verify provider key, base URL and model ID. For OpenCode, check plan/region restrictions and use the correct Console or Go endpoint. |
| OpenCode rejects model with region error | The model is hosted outside the allowed region. Enable the relevant region policy in OpenCode Console or choose a model available for your Go plan. |
| Provider key appears configured but runs fail | Key is present but invalid/unauthorized. Check agent run errors and `llm_usage`/events; there is no silent fallback. |
| Story stuck in `on_hold` or `failed` | Open workflow detail, inspect stage error/events, fix configuration/provider/data, then retry from Mission Control. Active runs older than 2 hours are flagged as stuck. |
| Search research tool errors frequently | The DuckDuckGo provider can rate-limit or return no results. Research continues with available tools/pages; try again or reduce concurrency. |
| Some publisher pages fail to fetch | Sites may return 403/robots/paywall responses or unsupported content types; the fetcher only reads permitted public pages and does not bypass access controls. |
| Public site shows no articles | Only `published` articles with `published_at` set are public. Approve and then explicitly publish an article (or enable `auto_publish_after_approval` before approving new articles); verify category and API connectivity. |
| Frontend admin changes not visible | Admin frontend is a production build; rebuild/restart `frontend` after code changes. API/worker are bind-mounted but env changes require recreate. |
| `docker compose` cannot read env or DB auth fails | Ensure `POSTGRES_PASSWORD` and `DATABASE_URL` agree, `.env` is present, and recreate relevant containers after changing `.env`. |

---

## Current Constraints and Notes

- **No AI automatic publishing.** AI can only prepare content for human review. Publishing after approval is manual by default; `auto_publish_after_approval` is an explicit opt-in runtime setting, default off, and still requires a human approval action.
- **No backend test suite files are currently checked in under `backend/tests/`.** Use compile/import checks, frontend typecheck/lint/build and end-to-end workflow verification; add tests as the project evolves.
- **Ingestion is RSS/Atom-focused.** `source_type` supports additional labels, but the current fetcher requires a feed URL and collects feeds.
- **Classification is rule-based** during ingestion; the `classification` model route is reserved in settings but not currently used for feed categorization.
- **LLM costs are estimates** derived from token usage and configured per-million rates, not provider-billed totals.
- **Search is best-effort.** The public web search dependency can rate-limit; research tools report tool errors and let the agent continue with accessible sources.
- **Provider/model availability changes.** OpenCode Go model catalogs and regional hosting policies can change; consult its models endpoint and console settings when configuring routing.
- **Search and public content rights.** The system collects metadata/summaries from feeds and extracts text from public pages for research; deployers are responsible for complying with source terms, copyright and applicable law.
- **No license file is included in this repository.** Add a license before distributing or accepting external contributions.

---

Built with FastAPI, Next.js, PostgreSQL, Redis, Celery and OpenAI-compatible agent infrastructure.
