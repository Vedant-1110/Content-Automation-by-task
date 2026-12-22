# Rewamp Dashboard — Features Overview

Rewamp Dashboard is a multi-tenant AI content research, creation, approval, publishing, and analytics platform for creators and social media teams across **YouTube**, **Instagram**, **Facebook**, **LinkedIn**, and **Google Trends**.

---

## 1. Authentication & Multi-User Workspaces
- **Email/Password & Google OAuth Login** (`/api/auth`): Secure JWT sessions stored in `httpOnly` cookies (`auth_token`) with `bcryptjs` password hashing.
- **Role-Based Access Control**: Supports `ADMIN`, `STRATEGIST`, `APPROVER`, and `USER` roles.
- **Workspace Isolation**: Every user operates inside their own workspace (`workspaceId`), keeping connected accounts, niche briefs, drafts, inbox conversations, and analytics isolated.

---

## 2. Onboarding & Niche Library (`Niche Brief`)
- **Creator Onboarding** (`/dashboard/onboarding`): Captures target audience, brand voice, content languages, preferred video length, and research keywords.
- **Niche Library & Versioning** (`/dashboard/niche-brief`):
  - Create, edit, rename, duplicate, archive, and switch between multiple Niche Profiles.
  - Defines category, audience pain point, persona, positioning statement, and 3–5 weighted **Content Pillars** (totaling 100%).
  - Tracks version history and automatically pre-fills AI script and content prompts across the platform.

---

## 3. Connected Social Accounts
- **YouTube**:
  - Public Channel Tracking mode via YouTube Data API v3.
  - Full **Google OAuth 2.0** mode for uploading videos/Shorts, setting thumbnails, and replying to comments.
- **Instagram & Facebook (Meta OAuth)**:
  - Meta **Facebook Login for Business** integration (`META_APP_ID`, `META_CONFIG_ID`, `META_IG_CONFIG_ID`) for connecting Facebook Pages and Instagram Professional (Business/Creator) accounts.
  - AES-256-GCM encrypted token storage at rest.
- **LinkedIn**:
  - Connected via **Buffer API** or direct LinkedIn OAuth/token.

---

## 4. Trend Discovery & `Trending_db` Pipeline
- **Dedicated `Trending_db` PostgreSQL Database**: Isolated from `neondb` (`users`, `drafts`, `accounts`), storing deduplicated trends, time-series snapshots, keyword history, API quota usage, and ingestion run logs.
- **Standalone Ingestion Worker** (`npm run trending:ingest`, `node-cron`):
  - **YouTube Data API v3** (regional trending & keyword search)
  - **SerpApi Google Trends** (trending searches, interest-over-time, related rising queries)
  - **Apify Instagram Reels & Facebook Trending Videos** (niche/hashtag video discovery)
  - Uses `pg_try_advisory_lock` per source, daily `ApiUsage` quota enforcement, Zod validation, and automatic retention cleanup (90-day snapshots, 30-day unseen items).
- **Trend Scoring & Growth Classification**:
  - Log-scaled `trendScore` (0–100), `confidenceScore` (0–100), `growthPercent`, and `classification` (`new`, `rising`, `peak`, `declining`).
- **Unified Trend Discovery UI** (`/dashboard/trends`):
  - Filter by source, region (default `IN`), category, keyword/hashtag, and sort (`score`, `growth`, `recent`) with pagination, `"Last updated"` timestamps, and stale-data warnings.

---

## 5. Automation Center (Unified Multi-Platform Workflow)
A 6-step end-to-end publishing pipeline (`/dashboard/automation`):
1. **Discover Top 10**: Search trending YouTube/Instagram/Facebook reference videos for inspiration.
2. **Script Studio**: Generate structured scripts (**Hook**, **Main**, **CTA**) with **Google Gemini**, automatic speaking-time estimation (WPM + pauses), and creator reference analysis.
3. **Cover & Thumbnail (`UnifiedCoverStudio`)**:
   - Generate AI thumbnail backgrounds via **Cloudflare Workers AI (`@cf/black-forest-labs/flux-1-schnell`)** + FFmpeg.
   - Supports custom prompts, niche blueprints, and platform-specific aspect ratios (`16:9` YouTube, `9:16` Instagram/Shorts, `1:1` / `4:5` Facebook).
4. **Video & AI Captions**: Upload local video files (up to 2 GB via `FormData` + Cloudinary for Meta) or paste a public video URL, with AI-generated titles, descriptions, captions, and editable hashtags.
5. **Target & Publish**: Publish immediately or schedule simultaneously to **YouTube**, **Instagram Reels**, and **Facebook Pages** (video or text post).
6. **Live Stats & History**: View unified publish history, drafts, and live Facebook/Instagram post & comment feeds.

---

## 6. Dedicated Platform Automation Workspaces
- **YouTube Automation** (`/dashboard/youtube`): Reference discovery, Gemini script & SEO metadata generation, Cloudflare FLUX thumbnail studio, canvas editor, and direct YouTube/Shorts upload.
- **Instagram Automation** (`/dashboard/instagram` & `/dashboard/instagram-upload`): Trending Reels discovery, Gemini script/caption generation, Cloudflare FLUX cover studio, Reel publishing/scheduling via Cloudinary, and comment replies.
- **Facebook Automation** (`/dashboard/facebook`): Gemini script/post copy/reply generation, Cloudflare FLUX 16:9 thumbnails, direct video file upload or text post publishing, and Page comment management.

---

## 7. Content Studio, Strategy, Approvals & Calendar
- **Content Studio** (`/dashboard/studio`): Package generator creating scripts, captions, hashtags, SEO keywords, and FFmpeg/FLUX branded thumbnails.
- **Strategy Center** (`/dashboard/strategy`) & **Approvals** (`/approvals`): Draft review and approval workflow before publishing (`DRAFT` → `PENDING_APPROVAL` → `APPROVED` → `PUBLISHED`).
- **Publishing Calendar** (`/dashboard/calendar`): Plan and track scheduled and published content across channels.

---

## 8. Smart Inbox, Analytics & Admin Console
- **Smart Inbox** (`/dashboard/inbox`): Unified comment management across YouTube, Instagram, and Facebook with **Gemini AI reply suggestions** and direct comment replies.
- **Analytics** (`/dashboard/analytics`): Aggregated follower counts, views, likes, comments, and engagement charts from synced `neondb` records.
- **Admin Console** (`/admin`): System overview, user management, all connected accounts, sync jobs, activity logs, and `Trending_db` source health monitoring (`/api/admin/trending-health`).
