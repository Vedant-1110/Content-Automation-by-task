# RewampAI — Project Handoff & Architecture Guide

This document gives an incoming engineer or AI assistant a complete, accurate overview of the **RewampAI** (`rewamp-dashboard`) codebase as of the `Debug_script` branch.

---

## 1. What the Project Is

**RewampAI** is a multi-user social media management, trend discovery, AI content creation, publishing, and comment/DM automation platform supporting **YouTube**, **Instagram**, **Facebook**, and **Google Trends**.

---

## 2. Tech Stack

- **Backend (`rewamp-dashboard/backend`):**
  - Node.js + **Express 5** (`^5.3.0`) + **TypeScript** (`tsx` for dev, `tsc` for build)
  - **Prisma 6** (`^6.19.3`) with **two PostgreSQL databases on Neon**:
    - Main DB (`neondb`): `prisma/schema.prisma`
    - Trending DB (`trending_db`): `prisma/trending/schema.prisma` → generated client at `src/generated/trending-client`
  - Validation & scheduling: `zod`, `node-cron`, `express-rate-limit`, `multer`, `ffmpeg-static`, `googleapis`, `jsonwebtoken`, `bcryptjs`
- **Frontend (`rewamp-dashboard/frontend`):**
  - **React 19** (`^19.3.1`) + **Vite 7** + **TypeScript**
  - **Tailwind CSS v4** (`@tailwindcss/vite`) + CSS custom properties (Light & Dark themes)
  - `react-router-dom` v7, `react-hook-form`, `zod`, `recharts`, `fabric`, `lucide-react`, `sonner`

---

## 3. Repository Structure & Running Locally

```text
rewamp-dashboard/
├── backend/
│   ├── prisma/
│   │   ├── schema.prisma              # Main neondb schema
│   │   └── trending/
│   │       ├── schema.prisma          # Separate trending_db schema
│   │       └── seed.ts                # TrendSource seed
│   ├── src/
│   │   ├── index.ts                   # Express app entry + schedulers (port 4000)
│   │   ├── routes/                    # Express route handlers (/api/*)
│   │   ├── services/                  # Business logic & external API clients
│   │   ├── trending/                  # Connectors, scoring, ingestRunner, autoRefresh, weeklyMaintenance
│   │   ├── workers/trendingIngest.ts  # Standalone cron ingestion worker
│   │   ├── middleware/auth.ts         # JWT requireAuth & role guards
│   │   └── utils/                     # prisma.ts, trendingPrisma.ts, crypto.ts
│   └── .env                           # Local secrets (never commit)
├── frontend/
│   ├── src/
│   │   ├── routes/AppRoutes.tsx       # Lazy-loaded routes & role guards
│   │   ├── layouts/QuietStudioLayout.tsx
│   │   ├── features/                  # auth, onboarding, overview, composer, trends, content, inbox, strategy, settings, admin, approvals, youtube, instagram, facebook, automation
│   │   ├── components/ui/             # Shared UI primitives
│   │   └── lib/api.ts                 # apiFetch wrapper (25s GET / 120s mutation / 300s upload timeouts + cache)
└── docs/
    ├── ui-and-page-structure.md       # Full UI shell, route table & page hierarchy
    ├── features.md
    ├── api-reference.md
    └── data-model.md
```

### Dev Commands
- **Backend:** `cd rewamp-dashboard/backend && npm run dev` (runs on `http://localhost:4000`)
- **Frontend:** `cd rewamp-dashboard/frontend && npm run dev` (runs on `http://localhost:3000`)
- **Trending worker:** `cd rewamp-dashboard/backend && npm run trending:ingest` (or `-- --once`)
- **Trending Prisma:** `npm run trending:generate`, `npm run trending:migrate:deploy`, `npm run trending:seed`
- **Typecheck:** `npm run typecheck` in `frontend/` and `backend/` (note: run `npx prisma generate` in `backend/` after schema pulls so the main Prisma client matches `prisma/schema.prisma`)

---

## 4. Dual-Database Architecture

### A. Main Database (`neondb`, `prisma/schema.prisma`)
Holds multi-tenant application data:
- **Auth & Workspaces:** `User`, `Workspace`, `Membership`, `Creator`, `OnboardingPreference`, `OnboardingTopic`, `NicheBrief`, `ContentPillar`
- **Social Connections & OAuth:** `SocialAccount` (encrypted tokens via `utils/crypto.ts`), `OAuthTransaction`, `OAuthLoginTransaction`, `YouTubeChannel`, `SocialVideo`, `SyncJob`
- **Content & Publishing:** `ContentDraft` (also stores `__COMMENT_RULE__:*` and `__COMMENT_EXEC__:*` JSON records for Comment-to-DM rules & execution history), `ContentProject`, `ContentProjectStage` (unique `[projectId, stageType]`), `ProductionReminder` (unique `[stageId, scheduleRevision]`), `ContentPackage`, `ThumbnailAsset`, `YoutubeDraft`, `InstagramDraft`, `InstagramPromptTraining`, `BrandKit`
- **Inbox & Automation:** `InboxConversation`, `InboxMessage`, `AutomationRule`, `Notification`, `ActivityLog`
- **Analytics & Research:** `MetricPoint`, `BaselineReport`, `InsightRule`, `PostSnapshot`, `AnalyticsSnapshot`, `ResearchKeyword`, `CollectedContent`, `DiscoveredTrend`, `ResearchJob`

### B. Trending Database (`trending_db`, `prisma/trending/schema.prisma`)
Completely isolated from `neondb` (no cross-DB foreign keys). Uses separate Neon roles in `src/utils/trendingPrisma.ts`:
- `getTrendingApiPrisma()` → `TRENDING_API_DATABASE_URL` (pooled, read-only)
- `getTrendingIngestPrisma()` → `TRENDING_INGEST_DATABASE_URL` (pooled, write)
- `getTrendingLockPrisma()` → `TRENDING_DIRECT_URL` (non-pooled direct URL for `pg_try_advisory_lock`)

Models: `TrendSource`, `IngestionTarget`, `IngestionRun`, `ApiUsage`, `TrendItem` (unique on `[sourceId, externalId, region]`), `TrendSnapshot` (time-series for growth), `TrendKeyword`, `WeeklyRefreshLog`.

---

## 5. Backend API Routes & Schedulers (`src/index.ts`)

Mounted in `backend/src/index.ts`:
- `/api/auth` (and `/auth` for Meta callback compatibility) — login, register, Google/Meta/LinkedIn OAuth
- `/api/accounts` — connected social accounts & sync
- `/api/inbox` — Smart Inbox conversations, Direct Messages (`dm-inbox.service.ts`), Comment-to-DM rules & execution history (`comment-to-dm.service.ts`)
- `/api/webhooks/meta` — Meta webhook verification (`GET`) and real-time comment event receiver (`POST`)
- `/api/trends` — Unified Feed (`/feed` from `trending_db`), `/keywords`, `/health`, `/refresh`, `/item-history`, `/trending` (live SerpAPI first, `trending_db` fallback only on error), `/search` (live SerpAPI with noise filtering & narrow-filter fallback)
- `/api/workspace` — YouTube trends (`/trends/youtube` with `WW` worldwide & `sortBy` = `both | views | likes`), categories, analytics overview, studio drafts
- `/api/calendar` — Production Calendar events (`/events` merging 5-stage project events, tasks, drafts, and published videos) and Content Production Planner CRUD (`/projects`, `/projects/:id`, `/projects/:id/stages/:stageType`, `/projects/:id/sync-publish`)
- `/api/automation`, `/api/studio`, `/api/thumbnails`, `/api/niche-brief`, `/api/onboarding`, `/api/analytics`, `/api/strategy`, `/api/instagram`, `/api/youtube`, `/api/facebook`, `/api/notifications`, `/api/media`, `/api/skills`, `/api/admin`

**In-process schedulers started on `app.listen` (`src/index.ts`):**
- `startWeeklyTrendingScheduler()`
- `startTrendingAutoRefreshScheduler()`
- `startInstagramReelScheduler()`
- `startInstagramCommentPollingScheduler()`
- `startAnalyticsSnapshotScheduler()`
- `startProductionReminderScheduler()` (checks `ProductionReminder` every 60s in user timezone, claims atomically via `lockedAt`, suppresses obsolete/completed reminders, and emits notifications via `emitNotification`)

---

## 6. External APIs & Required `.env` Keys (Backend)

| Purpose | Env Variable Names |
| :--- | :--- |
| Databases | `DATABASE_URL`, `TRENDING_DATABASE_URL`, `TRENDING_DIRECT_URL` (optional role URLs: `TRENDING_API_DATABASE_URL`, `TRENDING_INGEST_DATABASE_URL`) |
| Auth & Crypto | `JWT_SECRET`, `ENCRYPTION_KEY` |
| Meta / Facebook / Instagram | `META_APP_ID`, `META_APP_SECRET`, `META_CONFIG_ID`, `META_IG_CONFIG_ID`, `FB_REDIRECT_URI`, `IG_REDIRECT_URI`, `FACEBOOK_APP_ID`, `FACEBOOK_APP_SECRET`, `FACEBOOK_REDIRECT_URI`, `INSTAGRAM_APP_ID`, `INSTAGRAM_APP_SECRET`, `INSTAGRAM_CALLBACK_URL`, `META_WEBHOOK_VERIFY_TOKEN` |
| Google / YouTube | `YOUTUBE_API_KEY`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI` |
| AI Text & Images | `GEMINI_API_KEY` (script/text/prompt generation), `CLOUDFLARE_ACCOUNT_ID` + `CLOUDFLARE_API_TOKEN` (`@cf/black-forest-labs/flux-1-schnell` thumbnails) |
| Trends & Scraping | `SERPAPI_KEY` (Google Trends), `APIFY_API_TOKEN` (Instagram/Facebook trends) |
| Media & Email | `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`, `BREVO_API_KEY`, `MAIL_FROM_EMAIL` |

---

## 7. Frontend Flow Highlights

See [`docs/ui-and-page-structure.md`](./ui-and-page-structure.md) for the complete route and component map. Key flows:
- **Create → Composer (`/dashboard/create` → `/dashboard/composer/:id?`):** 6-step flow: `Idea` → `Personalize` → `Script` (presets capped at `15 minutes`, no custom duration) → `Video` → `Thumbnail` → `Post details` + `PublishSheet`. (The separate `Thumbnail Studio` step was removed.)
- **Discover (`/dashboard/trends`):**
  - **Unified Feed:** Reads `trending_db` via `/api/trends/feed`.
  - **YouTube:** Live YouTube Data API v3 with country (`All Over World` + countries), period, format (`All`, `Shorts`, `Long-form`), and sort (`Most Viewed & Liked`, `Most Viewed`, `Most Liked`).
  - **Instagram Reels / Facebook Videos:** Apify-backed trend panels.
  - **Google Trends:** Live SerpAPI (`google_trends_trending_now` and `google_trends` keyword search), with `trending_db` used only as an error fallback. Quiz/exam sentence noise is filtered out, and the interest graph was removed.
- **Content → Calendar (`/dashboard/content?tab=calendar`):** `ProductionCalendar` with **Content Production Planner** (`CreateProjectModal`, `ProjectDetailDrawer`, `plannerTypes.ts`). Supports 1 topic with 5 independently scheduled stages (`Script`, `Shoot`, `Editing`, `Metadata`, `Publish`), AI script/metadata/thumbnail generation, video upload, Publish Now / Schedule synced with `ContentDraft`, automatic timezone-aware reminders, and notification deep-linking (`?tab=calendar&projectId=...&stage=...`).
- **Inbox (`/dashboard/inbox`):** `Needs you`, `All`, `Direct Messages` (`DirectMessagesPanel`), and `Automations` (`DmAutomationPage` + execution history).

---

## 8. Known Issues / Pending Fixes (Important for Next Steps)

1. **Comment-to-DM Automation Bugs (inspected, not yet fixed):**
   - `backend/src/services/comment-to-dm.service.ts`: `processedCommentIds.add(dedupKey)` runs **before** checking `if (!matchingRule)`, so unmatched comments get cached as duplicates and block subsequent **Test** or rule runs.
   - `backend/src/routes/inbox.routes.ts`: `POST /automations/:id/test` does not pass `postId` to `processMetaCommentEvent`, breaking post-specific rules; it also hits the DB duplicate guard if sync already saw the comment.
   - `backend/src/services/meta-oauth.service.ts`: Page-linked Instagram discovery fetches `page.access_token` but saves the **User Access Token** instead of the Page Access Token (`pages_messaging` is also absent from `igScopes`).
   - `backend/src/services/comment-to-dm.service.ts`: `sendMetaPrivateReply` hardcodes `graph.facebook.com/v21.0` instead of `getInstagramGraphBase(token)`.
   - `backend/src/routes/meta-webhook.routes.ts`: Webhook signature check uses `META_APP_SECRET` / `FACEBOOK_APP_SECRET` (not `INSTAGRAM_APP_SECRET`), and real-time webhooks require a public HTTPS URL registered in Meta App Dashboard plus `instagram_manage_messages` / `pages_messaging` Advanced Access in production.
   - `backend/src/services/instagram.service.ts`: Sync calls `processMetaCommentEvent` without `commenterId`, bypassing the self-comment loop guard.
2. **Backend Prisma Client Sync:** Run `npx prisma generate` in `rewamp-dashboard/backend` before running `npm run typecheck` on the backend (the main `schema.prisma` has recent additions like `WeeklyRefreshLog`, `AnalyticsSnapshot`, `NicheBrief.metadata`, and `Notification.emailSent`).
