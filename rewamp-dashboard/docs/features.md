# Rewamp AI Creator Studio — Features

## 1. Authentication & Role-Based Access
- Email/password login and Google OAuth sign-in.
- Role-based access control (`ADMIN`, `STRATEGIST`, `USER`) enforced on backend routes.
- Workspace-level data isolation across Neon PostgreSQL (`neondb` and `Trending_db`).

## 2. Connected Accounts
- **YouTube**: Google OAuth 2.0 connection for channel analytics and direct video/Shorts publishing.
- **Instagram**: OAuth connection for Business/Creator accounts, Reels publishing, and Smart Inbox.
- **Facebook**: Page connection for video/post publishing and engagement tracking.

## 3. Trend Discovery & Personalized Research
- **Country-Based Trend Discovery**: Searchable Country dropdown with flags (`Worldwide`, `India` default, `US`, `UK`, `CA`, `AU`, `AE`, `DE`, `FR`, `JP`, `KR`, `BR`, `ID`, `SG`, `SA`) persisted per user.
- **YouTube Data API v3 Integration**: Fetches `mostPopular` regional charts when no query is entered, and filters keyword searches by `channel.snippet.country`.
- **Personalized "✨ For You" Discovery**: Automatically derives topics from the user's **Niche Library**, **Preferences**, and **Topics** forms, ranking the Top 10 results by niche relevance, view velocity, engagement rate, country relevance, freshness, and language.
- **Weekly Automated Refresh**: `Trending_db` weekly maintenance scheduler (every Monday at 12:00 AM IST) with duplicate detection and 7-day expiry cleanup.

## 4. Niche Library
- Create, edit, rename, duplicate, and archive multiple independent niche profiles.
- Each profile stores Category, Audience Pain Point, Audience Persona, Positioning Statement, and 3–5 weighted Content Pillars (totaling 100%).
- Independent version history per niche with preview and restore.
- Reusable `NicheSelector` component for one-click switching across modules.

## 5. Automation Center (5-Step Workflow)
1. **01 Discover Top 10**: Country-based & personalized trend scouting with optional reference selection (0–3 videos).
2. **02 Script Studio**: Dual-mode AI script generation (**Reference-Based Script** or **Generate from My Preferences** without needing reference videos), powered by Gemini.
3. **03 Cover & Thumbnail Studio**:
   - **Generate with AI** (Cloudflare Workers AI `@cf/black-forest-labs/flux-1-schnell` / `flux-2-dev` for reference images).
   - **Upload Thumbnail** (drag-and-drop JPG/PNG/WebP up to 50 MB).
   - **Layer-Based Thumbnail Editor**: Direct drag-to-reposition, resize, rotate, flip, adjustments (brightness, contrast, saturation, blur, opacity), filter presets, text layers, shapes, backgrounds, layer management, undo/redo (`Ctrl+Z` / `Ctrl+Y`), fullscreen preview, and high-res PNG export.
   - Single master cover with optional per-platform overrides.
4. **04 Video & AI Captions**:
   - Streaming `multipart/form-data` video upload up to **2 GB** (`multer`) or public video URL.
   - Instant local video preview, final thumbnail preview, and AI-generated captions, descriptions, and hashtags.
5. **05 Target & Publish**:
   - Multi-platform publishing and scheduling to YouTube, Instagram Reels, and Facebook.
   - **Unified History & Drafts**: Lightweight draft listing, 2-second debounced auto-save, and **Continue editing** with fast `?lite=1` state restoration and background media hydration.

## 6. Creator Strategy Center
- **Creator Research**: Top 10 creators across YouTube, Instagram, and Facebook with progressive loading.
- **Profile Analysis**: Connected account performance overview.
- **Production Calendar**: Month/Week/Day/Agenda views with Month & Year header, Scheduled/Published/Open Tasks counters, quick `+ Add` task creation, and published/scheduled content history.
