# Production Environment Variable & Render Deployment Audit — Crevo (`rewamp-dashboard/backend`)

**Audit Type:** Strictly Read-Only Evidence-Based Codebase & Configuration Audit  
**Confidentiality:** Zero actual secret values, tokens, passwords, or database credentials appear in this report. Duplicate comparisons in Section 20.10 & 20.15 were performed programmatically in-memory without printing any values.

---

## 20.1 Executive Summary

- **Repository Path:** `C:/Users/Asus/OneDrive/Desktop/rewamp-dashboard` (backend workspace: `rewamp-dashboard/backend`)
- **Git Branch:** `main`
- **Commit Hash:** `f320a839a201f0032aefef539b3a55eb5081af29`
- **Uncommitted Changes Included:** Yes (`?? REWAMPAI_PRIVACY_POLICY_AUDIT.md` untracked from prior task; **0** tracked source/config files modified)
- **Audit Date:** 2026-12-31 (`+05:30`)
- **Total Unique Environment Variables Discovered:** **89** (86 referenced in backend code/schemas/tests + 3 orphaned in `.env`/`.env.example`: `HF_TOKEN`, `INSTAGRAM_CALLBACK_URL`, `SESSION_SECRET`)
  - **REQUIRED:** **28** (6 mandatory for minimal backend startup + 22 required for complete Crevo production features)
  - **OPTIONAL:** **38** (aliases, tuning/retention overrides, Apify optional scrapers, webhook verification, and version overrides)
  - **UNUSED / DEPRECATED:** **16** (3 completely dead env keys + 13 legacy/secondary Meta app & `.env` static token fallbacks superseded by Meta Unified Login)
  - **LOCAL ONLY:** **0** backend Node env vars *(note: `docker-compose.yml` defines `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB` solely for local Postgres container)*
  - **NOT REQUIRED (LinkedIn & Buffer Excluded):** **7**
  - **UNCERTAIN Classifications:** **3** (`META_CONFIG_ID` & `META_IG_CONFIG_ID` granted scopes inside Meta Dashboard; `FACEBOOK_APP_SECRET` webhook fallback necessity if `META_APP_SECRET` is set; production domain reverse-proxy routing for frontend `/api/*` relative calls)
- **Critical Deployment Blockers:** **5 CRITICAL** (see Section 20.21), including build failure on Render unless `npm run trending:generate` runs before `npm run build`, unauthenticated static `/api/media` + ephemeral Render filesystem breaking scheduled/local media, hardcoded default seed accounts in `index.ts`, missing production CORS/domain handling + frontend `/api` proxy dependency, and mandatory preservation of existing `ENCRYPTION_KEY` for Neon DB OAuth tokens.
- **Overall Production Readiness Assessment:** **Not ready for blind 1-click Render deploy without applying the build-command fix, supplying all Checklist B variables, preserving `ENCRYPTION_KEY`, and upgrading to an always-on paid Render Web Service (plus persistent/cloud storage and reverse-proxy routing for frontend `/api/*`).**

---

## 20.2 Complete Environment Variable Inventory (All 89 Variables)

> **Render Note:** Only `PORT` (and `RENDER_*` platform metadata, unused by code) is supplied automatically by Render. All other variables must be manually configured in Render Environment Settings.

| Variable | Classification | Referenced In | Purpose | Required for Deployment? | Production Value / Source |
|---|---|---|---|---|---|
| `NODE_ENV` | REQUIRED (Startup) | `backend/src/utils/crypto.ts:6`, `auth.routes.ts:37`, `accounts.routes.ts:61`, `prisma.ts:11` | Enforces strict secret checks (`crypto.ts`), `secure` cookies, Prisma singleton | Yes (Startup) | `production` |
| `PORT` | REQUIRED (Startup) | `backend/src/index.ts:41` | HTTP server listen port (`Number(process.env.PORT) \|\| 4000`) | Auto (Render) | Provided automatically by Render |
| `DATABASE_URL` | REQUIRED (Startup) | `backend/prisma/schema.prisma:7` | Primary Neon PostgreSQL connection string (`prisma`) | Yes (Startup) | Copy existing Neon pooled URL (`?sslmode=require`) |
| `FRONTEND_URL` | REQUIRED (Startup) | `index.ts:42`, `auth.routes.ts:38,59,87,128`, `accounts.routes.ts:46,72,102,134`, `notification.service.ts:204` | CORS allowlist, OAuth redirect target, email dashboard links, `secure` cookie check | Yes (Startup) | `https://<PRODUCTION_FRONTEND_DOMAIN>` |
| `JWT_SECRET` | REQUIRED (Startup) | `backend/src/middleware/auth.ts:18` | Signs & verifies 7d JWT (`dev-jwt-secret-change-in-prod` insecure fallback if unset) | Yes (Startup) | Strong random >=32-byte secret *(new or existing)* |
| `ENCRYPTION_KEY` | REQUIRED (Startup) | `backend/src/utils/crypto.ts:6` | AES-256-GCM key encrypting `SocialAccount` OAuth tokens (fallback when `TOKEN_ENCRYPTION_KEY` unset) | Yes (Startup) | **MUST COPY EXISTING VALUE from `.env` if reusing Neon DB** |
| `GEMINI_API_KEY` | REQUIRED (Core) | `utils/gemini.ts:111`, `automation-creative.service.ts`, `reference-analyzer.service.ts`, `script-grounding.service.ts`, `ai-provider.service.ts`, `automatic-reply.service.ts`, `inbox.routes.ts:581`, +6 services | Primary AI provider key for scripts, topic reframing, grounding, replies, thumbnail prompts | Yes (Core AI) | Google AI Studio / Gemini API Key |
| `BREVO_API_KEY` | REQUIRED (Core) | `backend/src/utils/mailer.ts:19` | Sends welcome, login alert, password reset OTP, publishing, and task reminder emails | Yes (Core Auth/Email) | Copy existing Brevo API v3 key |
| `MAIL_FROM_EMAIL` | REQUIRED (Core) | `backend/src/utils/mailer.ts:20` | Verified Brevo sender email address | Yes (Core Auth/Email) | Verified Brevo sender email |
| `YOUTUBE_API_KEY` | REQUIRED (Core) | `youtube.service.ts:6`, `reference-analyzer.service.ts:99`, `youtube.connector.ts:21`, `admin.routes.ts:60`, `index.ts:64` | Public YouTube Data API v3 search, channel lookup, reference metadata/comments | Yes (Core YT Trends) | Google Cloud API key with YouTube Data API v3 |
| `GOOGLE_CLIENT_ID` | REQUIRED (Core) | `google-auth.service.ts:9`, `google-oauth.service.ts:9`, `insights-metrics.service.ts:107`, `accounts.routes.ts:166,377`, `admin.routes.ts:63` | Google Sign-In AND YouTube OAuth client ID | Yes (Core Google/YT) | Google Cloud OAuth 2.0 Client ID |
| `GOOGLE_CLIENT_SECRET` | REQUIRED (Core) | `google-auth.service.ts:10`, `google-oauth.service.ts:10`, `insights-metrics.service.ts:108`, `accounts.routes.ts:166,378`, `admin.routes.ts:63` | Google Sign-In AND YouTube OAuth client secret | Yes (Core Google/YT) | Google Cloud OAuth 2.0 Client Secret |
| `GOOGLE_REDIRECT_URI` | REQUIRED (Core) | `google-oauth.service.ts:12`, `google-auth.service.ts:13`, `insights-metrics.service.ts:109`, `accounts.routes.ts:379` | YouTube OAuth callback URL (also fallback for Google Sign-In callback) | Yes (Core Google/YT) | `https://<BACKEND_DOMAIN>/api/accounts/oauth/google/callback` |
| `META_APP_ID` | REQUIRED (Core) | `backend/src/services/meta-oauth.service.ts:45` | Primary Meta App ID for Facebook & Instagram Business Login (`/api/auth/facebook`, `/instagram`) | Yes (Core Meta) | Copy existing Meta App ID *(Meta Dashboard)* |
| `META_APP_SECRET` | REQUIRED (Core) | `meta-oauth.service.ts:46`, `meta-webhook.routes.ts:29` | Exchanges Meta OAuth code & verifies webhook `x-hub-signature-256` | Yes (Core Meta) | Copy existing Meta App Secret |
| `META_CONFIG_ID` | REQUIRED (Core) | `meta-oauth.service.ts:47` | Facebook Login for Business Configuration ID (`config_id` required by `meta-oauth.service.ts:51`) | Yes (Core FB OAuth) | Copy Meta Business Login FB Configuration ID |
| `META_IG_CONFIG_ID` | REQUIRED (Core) | `meta-oauth.service.ts:47` | Facebook Login for Business Configuration ID for Instagram (`config_id` required at `L51`) | Yes (Core IG OAuth) | Copy Meta Business Login IG Configuration ID |
| `FB_REDIRECT_URI` | REQUIRED (Core) | `meta-oauth.service.ts:30,50`, `auth.routes.ts:43` | Facebook OAuth callback URL (required if `PUBLIC_BACKEND_URL` unset) | Yes (Core FB OAuth) | `https://<BACKEND_DOMAIN>/auth/facebook/callback` |
| `IG_REDIRECT_URI` | REQUIRED (Core) | `meta-oauth.service.ts:30,50`, `auth.routes.ts:43` | Instagram OAuth callback URL (required if `PUBLIC_BACKEND_URL` unset) | Yes (Core IG OAuth) | `https://<BACKEND_DOMAIN>/auth/instagram/callback` |
| `PUBLIC_BACKEND_URL` | REQUIRED (Core) | `meta-oauth.service.ts:28`, `inbox.routes.ts:66` | Public origin for Meta OAuth fallback URLs & PDF/ZIP DM automation resource links | Yes (Core Meta/DM) | `https://<BACKEND_DOMAIN>` |
| `CLOUDINARY_CLOUD_NAME` | REQUIRED (Core) | `instagram.service.ts:100`, `media.routes.ts:161`, `instagram-workspace.ts:166` | Cloudinary cloud name for public HTTPS IG Reels, FB videos, covers & media uploads | Yes (Core IG/FB Media) | Copy existing Cloudinary Cloud Name |
| `CLOUDINARY_API_KEY` | REQUIRED (Core) | `instagram.service.ts:101`, `media.routes.ts:162`, `instagram-workspace.ts:167` | Cloudinary API key for signed uploads | Yes (Core IG/FB Media) | Copy existing Cloudinary API Key |
| `CLOUDINARY_API_SECRET` | REQUIRED (Core) | `instagram.service.ts:102`, `media.routes.ts:163`, `instagram-workspace.ts:168` | Cloudinary API secret for SHA-1 upload signatures | Yes (Core IG/FB Media) | Copy existing Cloudinary API Secret |
| `CLOUDFLARE_ACCOUNT_ID` | REQUIRED (Core) | `cloudflare-image.service.ts:29` | Cloudflare account ID for FLUX thumbnail image generation | Yes (Core AI Image) | Copy existing Cloudflare Account ID |
| `CLOUDFLARE_API_TOKEN` | REQUIRED (Core) | `cloudflare-image.service.ts:30` | Cloudflare Workers AI Bearer token for FLUX models | Yes (Core AI Image) | Copy existing Cloudflare API Token |
| `SERPAPI_KEY` | REQUIRED (Core) | `trends.service.ts:114,199`, `script-grounding.service.ts:131`, `googleTrends.connector.ts:23` | Google Trends keyword discovery & news snippet fact grounding | Yes (Core Trends) | Copy existing SerpAPI Key |
| `TRENDING_DATABASE_URL` | REQUIRED (Core) | `prisma/trending/schema.prisma:8`, `trendingPrisma.ts:16,35,55`, `seed.ts:5` | Secondary Neon DB (`trending_db`) URL for stored trends, snapshots & Apify quota tracking | Yes (Core Trends DB) | Copy existing Trending Neon pooled URL (`?sslmode=require`) |
| `TRENDING_DIRECT_URL` | REQUIRED (Core) | `prisma/trending/schema.prisma:9`, `trendingPrisma.ts:53`, `seed.ts:5` | Direct (non-pooled) Trending Neon URL for `prisma migrate` & Postgres advisory locks | Yes (Core Trends DB) | Copy existing Trending Neon direct URL (`?sslmode=require`) |
| `TOKEN_ENCRYPTION_KEY` | OPTIONAL | `backend/src/utils/crypto.ts:6` | Preferred alias for `ENCRYPTION_KEY` (checked first in `crypto.ts:6`; currently unset in `.env`) | Optional *(Alias)* | Omit if keeping `ENCRYPTION_KEY`, OR set to exact same value |
| `MAIL_FROM_NAME` | OPTIONAL | `backend/src/utils/mailer.ts:21` | Brevo sender display name (defaults `'Rewamp'`) | Optional | `Crevo` |
| `GOOGLE_AUTH_REDIRECT_URI` | OPTIONAL | `backend/src/services/google-auth.service.ts:13` | Dedicated callback URL for Google Sign-In (`?` login; falls back to `GOOGLE_REDIRECT_URI`) | Optional *(Recommended if separate callback configured)* | `https://<BACKEND_DOMAIN>/api/auth/google/callback` |
| `META_API_VERSION` | OPTIONAL | `backend/src/services/meta-oauth.service.ts:7` | Meta Graph API version for OAuth & hashtag trends (`meta-oauth.service.ts:7`, default `'v27.0'`) | Optional | `v22.0` or `v27.0` |
| `META_GRAPH_VERSION` | OPTIONAL | `backend/src/services/meta-instagram-trends.service.ts:27` | Graph API version override for IG hashtag trends (default `'v27.0'`) | Optional | Omit (defaults `v27.0`) |
| `META_WEBHOOK_VERIFY_TOKEN` | OPTIONAL | `backend/src/routes/meta-webhook.routes.ts:16` | Verifies `hub.verify_token` on `GET /api/webhooks/meta` if webhooks enabled | Optional *(Security if webhooks exposed)* | Random verify secret |
| `GEMINI_TEXT_MODEL` | OPTIONAL | `utils/gemini.ts:30`, `script-grounding.service.ts:170` | Primary Gemini model prepended to fallback chain (default `'gemini-3-flash-preview'`) | Optional | Omit or model ID |
| `FB_TREND_PROVIDER_MODE` | OPTIONAL | `backend/src/routes/facebook.routes.ts:92` | Controls `/api/facebook/trending-videos` (`'meta_only'` default blocks Apify there; `'apify'` enables) | Optional | `meta_only` (safe default) |
| `IG_TREND_PROVIDER_MODE` | OPTIONAL | `backend/src/routes/instagram.routes.ts:95` | Controls `/api/instagram/trending-reels` (`'meta_only'` default uses Graph API `ig_hashtag_search`) | Optional | `meta_only` (safe default) |
| `IG_COMMENT_POLL_MS` | OPTIONAL | `backend/src/services/instagram.service.ts:1405` | Interval ms for background IG comment polling (default `120000`, min `30000`) | Optional | `120000` |
| `AUTO_SYNC_ENABLED` | OPTIONAL | `backend/src/services/account-sync.service.ts:292` | Set `'false'` to disable 5-minute background account sync scheduler (default enabled) | Optional | `true` (omit) |
| `AUTO_SYNC_INTERVAL_MINUTES` | OPTIONAL | `backend/src/services/account-sync.service.ts:296` | Background account sync interval in minutes (default `5`) | Optional | `5` |
| `AUTO_SYNC_CONCURRENCY` | OPTIONAL | `backend/src/services/account-sync.service.ts:297` | Parallel batch size in account sync scheduler (default `2`) | Optional | `2` |
| `ACCOUNT_SYNC_STALE_MIN` | OPTIONAL | `backend/src/services/account-sync.service.ts:20` | Minutes before connected account is marked `Sync stale` (default `20`) | Optional | `20` |
| `APIFY_API_TOKEN` | OPTIONAL | `facebook-trends.service.ts:391`, `instagram.connector.ts:37`, `instagram.routes.ts:139`, `instagram-workspace.ts:227`, `autoRefresh.ts:73` | Enables optional Apify scrapers for FB/IG public hashtag/Reel trend discovery | Optional | Apify API Token (omit if strict `meta_only`) |
| `APIFY_MONTHLY_LIMIT_USD` | OPTIONAL | `apify-budget-cache.service.ts:12` | Monthly Apify spend cap USD (default `5.0`) | Optional | `5.0` |
| `APIFY_OPERATIONAL_CAP_USD` | OPTIONAL | `apify-budget-cache.service.ts:13` | Soft operational Apify spend cap USD (default `4.5`) | Optional | `4.5` |
| `APIFY_IG_BUDGET_USD` | OPTIONAL | `apify-budget-cache.service.ts:14` | IG Apify budget allocation USD (default `3.0`) | Optional | `3.0` |
| `APIFY_FB_BUDGET_USD` | OPTIONAL | `apify-budget-cache.service.ts:15` | FB Apify budget allocation USD (default `1.5`) | Optional | `1.5` |
| `APIFY_CACHE_TTL_HOURS` | OPTIONAL | `apify-budget-cache.service.ts:16` | Cache duration for Apify results in `trending_db` (default `24`) | Optional | `24` |
| `APIFY_BILLING_CYCLE_DAY` | OPTIONAL | `apify-budget-cache.service.ts:17` | Day of month Apify budget resets (default `1`) | Optional | `1` |
| `APIFY_FACEBOOK_REELS_ACTOR` | OPTIONAL | `facebook-trends.service.ts:473` | Apify actor override (`apify~facebook-reels-scraper`) | Optional | Default actor |
| `APIFY_FACEBOOK_HASHTAG_ACTOR` | OPTIONAL | `facebook-trends.service.ts:474` | Apify actor override (`apify~facebook-hashtag-scraper`) | Optional | Default actor |
| `APIFY_IG_DAILY_QUOTA_LIMIT` | OPTIONAL | `prisma/trending/seed.ts:30` | Seed daily quota limit for Apify IG connector (default `50`) | Optional | `50` |
| `APIFY_FB_DAILY_QUOTA_LIMIT` | OPTIONAL | `prisma/trending/seed.ts:38` | Seed daily quota limit for Apify FB connector (default `50`) | Optional | `50` |
| `TRENDING_API_DATABASE_URL` | OPTIONAL | `trendingPrisma.ts:15` | Role-separated read-only Trending DB URL (falls back to `TRENDING_DATABASE_URL`) | Optional | Omit or pooled RO URL |
| `TRENDING_INGEST_DATABASE_URL` | OPTIONAL | `trendingPrisma.ts:34,54` | Role-separated write Trending DB URL (falls back to `TRENDING_DATABASE_URL`) | Optional | Omit or pooled RW URL |
| `TRENDING_DEFAULT_REGION` | OPTIONAL | `trending/types.ts:5`, `prisma/trending/seed.ts:43` | Default region code for trend ingestion (`IN`) | Optional | `IN` |
| `TRENDING_YOUTUBE_INTERVAL_MIN` | OPTIONAL | `workers/trendingIngest.ts:76`, `seed.ts:15` | YouTube trend ingest interval min (`60`) | Optional | `60` |
| `TRENDING_GOOGLE_INTERVAL_MIN` | OPTIONAL | `workers/trendingIngest.ts:77`, `seed.ts:23` | Google Trends ingest interval min (`180`) | Optional | `180` |
| `TRENDING_INSTAGRAM_INTERVAL_MIN` | OPTIONAL | `workers/trendingIngest.ts:78`, `seed.ts:31` | Instagram Apify ingest interval min (`360`) | Optional | `360` |
| `TRENDING_FACEBOOK_INTERVAL_MIN` | OPTIONAL | `workers/trendingIngest.ts:79`, `seed.ts:39` | Facebook Apify ingest interval min (`360`) | Optional | `360` |
| `TRENDING_SNAPSHOT_RETENTION_DAYS` | OPTIONAL | `trending/ingestRunner.ts:457` | Retention days for `TrendSnapshot` rows (`90`) | Optional | `90` |
| `TRENDING_ITEM_RETENTION_DAYS` | OPTIONAL | `trending/ingestRunner.ts:458` | Retention days for `TrendItem` rows in ingest runner (`30`) | Optional | `30` |
| `TREND_DATA_RETENTION_DAYS` | OPTIONAL | `trending/weeklyMaintenance.ts:54` | Retention days for weekly Monday purge of `TrendItem` (`3`) | Optional | `3` |
| `TRENDING_STALE_HOURS` | OPTIONAL | `trendingRead.service.ts:60`, `autoRefresh.ts:40` | Stale threshold hours before auto-refresh (`6`) | Optional | `6` |
| `YOUTUBE_DAILY_QUOTA_LIMIT` | OPTIONAL | `prisma/trending/seed.ts:14` | Daily YouTube API unit budget during trending seed (`9000`) | Optional | `9000` |
| `SERPAPI_DAILY_QUOTA_LIMIT` | OPTIONAL | `prisma/trending/seed.ts:22` | Daily SerpAPI quota limit during trending seed (`100`) | Optional | `100` |
| `HF_TOKEN` | UNUSED / DEPRECATED | Present in `.env`; **0 code references** | Obsolete HuggingFace token (replaced by Cloudflare FLUX) | No | Remove from Render |
| `INSTAGRAM_CALLBACK_URL` | UNUSED / DEPRECATED | Present in `.env`; **0 code references** | Misnamed callback key (`meta-oauth.service.ts` uses `IG_REDIRECT_URI`) | No | Remove from Render |
| `SESSION_SECRET` | UNUSED / DEPRECATED | Present in `.env.example`; **0 code references** | Express-session unused (JWT `auth_token` used) | No | Remove from Render |
| `FACEBOOK_APP_ID` | UNUSED / DEPRECATED *(Legacy)* | `facebook.service.ts:78`, `instagram.service.ts:165,177`, `accounts.routes.ts:164,588`, `admin.routes.ts:70`, `index.ts:72,76` | Legacy FB OAuth flow (`/api/accounts/oauth/facebook/*`) superseded by `META_APP_ID` + `/api/auth/facebook` | No *(unless legacy `/accounts/oauth` status badges checked)* | Omit on Render |
| `FACEBOOK_APP_SECRET` | UNUSED / DEPRECATED *(Legacy)* | `facebook.service.ts:79`, `instagram.service.ts:167,178`, `accounts.routes.ts:164,588`, `meta-webhook.routes.ts:29`, `admin.routes.ts:70`, `index.ts:72,76` | Legacy FB OAuth secret + fallback for webhook HMAC (`META_APP_SECRET` takes precedence) | No | Omit (`META_APP_SECRET` covers webhooks) |
| `FACEBOOK_REDIRECT_URI` | UNUSED / DEPRECATED *(Legacy)* | `facebook.service.ts:81`, `instagram.service.ts:166,179` | Callback for inactive legacy `/api/accounts/oauth/facebook/callback` | No | Omit |
| `FACEBOOK_SCOPES` | UNUSED / DEPRECATED *(Legacy)* | `facebook.service.ts:96` | Scopes for legacy `getFacebookAuthUrl` | No | Omit |
| `FACEBOOK_GRAPH_VERSION` | UNUSED / DEPRECATED *(Legacy)* | `facebook.service.ts:7` | Defaults `'v21.0'` inside `facebook.service.ts` | No | Omit |
| `FACEBOOK_ACCESS_TOKEN` | UNUSED / DEPRECATED *(Legacy)* | `accounts.routes.ts:590,637`, `facebook.service.ts:324,621`, `admin.routes.ts:72`, `index.ts:73` | Single-account `.env` token fallback (removed from UI modal; security anti-pattern in multi-tenant prod) | No | **Must Omit in Prod** |
| `INSTAGRAM_APP_ID` | UNUSED / DEPRECATED *(Legacy)* | `instagram.service.ts:156,174`, `accounts.routes.ts:163` | Legacy standalone IG Login App ID superseded by `META_APP_ID` + `META_IG_CONFIG_ID` | No | Omit |
| `INSTAGRAM_APP_SECRET` | UNUSED / DEPRECATED *(Legacy)* | `instagram.service.ts:157,175`, `accounts.routes.ts:163` | Legacy standalone IG Login App Secret | No | Omit |
| `INSTAGRAM_REDIRECT_URI` | UNUSED / DEPRECATED *(Legacy)* | `instagram.service.ts:159,191` | Callback for inactive legacy `/api/accounts/oauth/instagram/callback` | No | Omit |
| `INSTAGRAM_SCOPES` | UNUSED / DEPRECATED *(Legacy)* | `instagram.service.ts:160` | Scopes for inactive standalone IG Login | No | Omit |
| `INSTAGRAM_FACEBOOK_SCOPES` | UNUSED / DEPRECATED *(Legacy)* | `instagram.service.ts:168` | Scopes for legacy IG-via-FB fallback | No | Omit |
| `INSTAGRAM_ACCOUNT_ID` | UNUSED / DEPRECATED *(Legacy)* | `instagram.service.ts:114,518`, `instagram-workspace.ts:162,178,345,625`, `accounts.routes.ts:683,710` | Legacy single-account IG ID fallback in `.env` | No | **Must Omit in Prod** |
| `INSTAGRAM_ACCESS_TOKEN` | UNUSED / DEPRECATED *(Legacy)* | `instagram.service.ts:115,140,619,1179`, `instagram-workspace.ts:163,346,626`, `accounts.routes.ts:682,708`, `admin.routes.ts:73`, `index.ts:77` | Legacy single-account IG token fallback in `.env` | No | **Must Omit in Prod** |
| `BUFFER_API_KEY` | NOT REQUIRED | `buffer.service.ts:19`, `linkedin.service.ts:127`, `accounts.routes.ts:483,575`, `admin.routes.ts:61`, `index.ts:65,67` | Used **exclusively** for LinkedIn channels/publishing/sync (`listBufferChannels('linkedin')`) | No (Excluded) | Exclude |
| `LINKEDIN_CLIENT_ID` | NOT REQUIRED | `linkedin-oauth.service.ts:10`, `accounts.routes.ts:165,403`, `admin.routes.ts:66`, `index.ts:68` | LinkedIn OAuth Client ID | No (Excluded) | Exclude |
| `LINKEDIN_CLIENT_SECRET` | NOT REQUIRED | `linkedin-oauth.service.ts:11`, `accounts.routes.ts:165,403`, `admin.routes.ts:66`, `index.ts:68` | LinkedIn OAuth Client Secret | No (Excluded) | Exclude |
| `LINKEDIN_REDIRECT_URI` | NOT REQUIRED | `linkedin-oauth.service.ts:13` | LinkedIn OAuth callback | No (Excluded) | Exclude |
| `LINKEDIN_ACCESS_TOKEN` | NOT REQUIRED | `linkedin-oauth.service.ts:160`, `linkedin.service.ts:133`, `accounts.routes.ts:405,442`, `admin.routes.ts:68`, `index.ts:69` | Static LinkedIn token | No (Excluded) | Exclude |
| `LINKEDIN_SCOPES` | NOT REQUIRED | `linkedin-oauth.service.ts:27` | LinkedIn scopes | No (Excluded) | Exclude |
| `LINKEDIN_API_VERSION` | NOT REQUIRED | `linkedin-oauth.service.ts:174`, `linkedin.service.ts:7` | LinkedIn REST API version | No (Excluded) | Exclude |

---

## 20.3 Required Before First Deployment (Minimum Startup)

1. `NODE_ENV=production`
2. `PORT` *(Automatically injected by Render)*
3. `DATABASE_URL` *(Primary Neon PostgreSQL pooled URL with `?sslmode=require`)*
4. `FRONTEND_URL` *(Production frontend URL, e.g. `https://<FRONTEND_DOMAIN>`)*
5. `JWT_SECRET` *(Cryptographically random >=32-byte string)*
6. `ENCRYPTION_KEY` *(Existing key from `.env` if connecting to existing Neon DB; newly generated 32+ char secret only on brand-new DB)*

---

## 20.4 Required for Complete Crevo Functionality (Excluding LinkedIn)

All 6 variables in 20.3 plus:
- **AI & Image:** `GEMINI_API_KEY`, `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN`
- **Email (Brevo):** `BREVO_API_KEY`, `MAIL_FROM_EMAIL`
- **Google & YouTube:** `YOUTUBE_API_KEY`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI`
- **Meta (Facebook & Instagram Unified Login):** `META_APP_ID`, `META_APP_SECRET`, `META_CONFIG_ID`, `META_IG_CONFIG_ID`, `FB_REDIRECT_URI`, `IG_REDIRECT_URI`, `PUBLIC_BACKEND_URL`
- **Cloud Media Hosting (Required for IG Reels & FB Video Publishing):** `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`
- **Trend Discovery & Trending DB:** `SERPAPI_KEY`, `TRENDING_DATABASE_URL`, `TRENDING_DIRECT_URL`

---

## 20.5 Optional — Can Be Added Later

- **Encryption Alias:** `TOKEN_ENCRYPTION_KEY` (overrides `ENCRYPTION_KEY` if both set).
- **Email Display Name:** `MAIL_FROM_NAME` (defaults `'Rewamp'`; set `'Crevo'` if desired).
- **Google Sign-In Callback Override:** `GOOGLE_AUTH_REDIRECT_URI` (falls back to `GOOGLE_REDIRECT_URI`, though registering `/api/auth/google/callback` separately is cleaner if using separate redirects).
- **Meta API & Webhooks:** `META_API_VERSION` (defaults `'v27.0'`), `META_GRAPH_VERSION`, `META_WEBHOOK_VERIFY_TOKEN`, `IG_COMMENT_POLL_MS`, `FB_TREND_PROVIDER_MODE`, `IG_TREND_PROVIDER_MODE`.
- **AI Tuning:** `GEMINI_TEXT_MODEL`.
- **Background Sync Tuning:** `AUTO_SYNC_ENABLED`, `AUTO_SYNC_INTERVAL_MINUTES`, `AUTO_SYNC_CONCURRENCY`, `ACCOUNT_SYNC_STALE_MIN`.
- **Apify Scrapers & Budget Guardrails:** `APIFY_API_TOKEN` + `APIFY_*` budget/actor/quota variables (not needed when `IG/FB_TREND_PROVIDER_MODE=meta_only`).
- **Trending DB Role Separation & Retention Tuning:** `TRENDING_API_DATABASE_URL`, `TRENDING_INGEST_DATABASE_URL`, `TRENDING_DEFAULT_REGION`, `TRENDING_*_INTERVAL_MIN`, `TRENDING_SNAPSHOT_RETENTION_DAYS`, `TRENDING_ITEM_RETENTION_DAYS`, `TREND_DATA_RETENTION_DAYS`, `TRENDING_STALE_HOURS`, `YOUTUBE_DAILY_QUOTA_LIMIT`, `SERPAPI_DAILY_QUOTA_LIMIT`.

---

## 20.6 Unused / Deprecated Variables

| Variable | Status | Evidence | Removal Risk | Recommendation |
|---|---|---|---|---|
| `HF_TOKEN` | Unused | Set in `.env`; **0 references** across `backend/src`, `prisma`, `tests` | Zero | Remove from `.env` & omit on Render |
| `INSTAGRAM_CALLBACK_URL` | Unused | Set in `.env`; **0 references** (`meta-oauth.service.ts` uses `IG_REDIRECT_URI`) | Zero | Remove from `.env` & omit on Render |
| `SESSION_SECRET` | Unused | In `.env.example`; **0 references** (JWT stateless cookie used) | Zero | Remove from `.env.example` & omit on Render |
| `FACEBOOK_ACCESS_TOKEN`, `INSTAGRAM_ACCESS_TOKEN`, `INSTAGRAM_ACCOUNT_ID` | Legacy | Only static `.env` single-user fallbacks (`accounts.routes.ts:590,637,682-710`); removed from UI modals | Low (multi-tenant prod uses OAuth) | **Omit on Render** (prevents accidental cross-tenant fallback!) |
| `FACEBOOK_APP_ID`, `FACEBOOK_APP_SECRET`, `FACEBOOK_REDIRECT_URI`, `FACEBOOK_SCOPES`, `FACEBOOK_GRAPH_VERSION` | Legacy | Currently hold **different** values from `META_APP_ID`/`SECRET` in `.env`; used only by unlinked `/api/accounts/oauth/facebook/*` (`facebook.service.ts`), `/api/health`, `/api/accounts/providers`, and `meta-webhook.routes.ts:29` fallback | Low if UI stays on `/api/auth/facebook`; `/api/accounts/providers` will show `FACEBOOK: configured=false` unless checked | Omit on Render (verify `/api/accounts/providers` consumer first) |
| `INSTAGRAM_APP_ID`, `INSTAGRAM_APP_SECRET`, `INSTAGRAM_REDIRECT_URI`, `INSTAGRAM_SCOPES`, `INSTAGRAM_FACEBOOK_SCOPES` | Legacy | Hold **different** values from `META_APP_ID`/`FACEBOOK_APP_ID` in `.env`; used only by unlinked `/api/accounts/oauth/instagram/*` and `/api/accounts/providers` | Low if UI stays on `/api/auth/instagram` | Omit on Render; do **not** delete Meta Dashboard apps without manual confirmation |

---

## 20.7 Local Development Only

No Node.js backend env vars in `.env` are strictly local-only (when `NODE_ENV !== 'production'`, `middleware/auth.ts:18` and `utils/crypto.ts:6` supply dev fallbacks, and `localhost` defaults trigger automatically when `FRONTEND_URL`/`*_REDIRECT_URI` are omitted). In `docker-compose.yml`, `POSTGRES_USER`, `POSTGRES_PASSWORD`, and `POSTGRES_DB` are strictly for local Docker PostgreSQL.

---

## 20.8 LinkedIn — Not Required (Excluded)

Crevo will not support LinkedIn. All **7** LinkedIn/Buffer variables are classified **`NOT REQUIRED`** and excluded from Render checklists:
- `LINKEDIN_CLIENT_ID`, `LINKEDIN_CLIENT_SECRET`, `LINKEDIN_REDIRECT_URI`, `LINKEDIN_ACCESS_TOKEN`, `LINKEDIN_SCOPES`, `LINKEDIN_API_VERSION` (`linkedin-oauth.service.ts`, `linkedin.service.ts`, `accounts.routes.ts:165,403-442`, `index.ts:68-69`).
- `BUFFER_API_KEY`: Inspected `buffer.service.ts` (`listBufferChannels('linkedin')`, `connectBufferLinkedInChannels`, `syncBufferLinkedInAccount`, `createBufferPost`), `linkedin.service.ts:127`, and `accounts.routes.ts:483,506,575` — Buffer is used **exclusively** for LinkedIn channels and never called by YouTube, Facebook, or Instagram. Therefore `BUFFER_API_KEY` is safely classified **`NOT REQUIRED`**.
- **Startup impact if omitted:** Zero. Backend starts cleanly (`index.ts:65-69` only exposes boolean health flags).

---

## 20.9 Database Configuration Map (Neon PostgreSQL + Prisma)

| Schema / Client | Env Variable(s) | Pooled vs Direct | Files & Lines | Startup Mandatory? | Purpose |
|---|---|---|---|---|---|
| Primary Schema (`backend/prisma/schema.prisma:7`) | `DATABASE_URL` | Pooled (`-pooler` recommended on Neon) | `backend/src/utils/prisma.ts:5` (`prisma` singleton) | **Yes** (auth, accounts, content, inbox, planner, analytics) | All core Crevo models (`User`, `Workspace`, `SocialAccount`, `ContentDraft`, `SocialVideo`, `InboxConversation`, `CommentAutomationExecution`, `AnalyticsSnapshot`, etc.) |
| Primary Migrations | `DATABASE_URL` *(no separate `DIRECT_URL` declared in `schema.prisma`)* | Direct connection recommended for `prisma migrate` | `backend/prisma/schema.prisma:5-8` | Build/Migration time | Schema push / migration (`schema.prisma` lacks `directUrl`; if using Neon `-pooler`, migrations may require temporary non-pooler `DATABASE_URL` during migrate step) |
| Trending Schema (`backend/prisma/trending/schema.prisma:8-9`) | `TRENDING_DATABASE_URL`, `TRENDING_DIRECT_URL` | Both (`url` pooled, `directUrl` non-pooled) | `backend/src/utils/trendingPrisma.ts:15-60`, `prisma/trending/seed.ts:5` | **No for boot** (returns `null` gracefully); **Yes for stored Trend Discovery & Apify quota** | `TrendItem`, `TrendSnapshot`, `ApiUsage`, `IngestionRun` |
| Role-Separated Trending Overrides | `TRENDING_API_DATABASE_URL`, `TRENDING_INGEST_DATABASE_URL` | Pooled | `trendingPrisma.ts:15,34` | Optional | Optional RO/RW Neon role isolation |

**Connection-Limit Risk on Render:**
- `backend/src/utils/trendingPrisma.ts:48-60` (`getTrendingLockPrisma()`) instantiates a **brand-new `PrismaClient`** on every lock acquisition (`new PrismaClient({ datasourceUrl: url })`) rather than reusing a singleton. Combined with `prisma` + `trendingApiPrisma` + `trendingIngestPrisma` inside one process running 6 background schedulers, Neon connection limits must use `-pooler` URLs for runtime `DATABASE_URL` and `TRENDING_DATABASE_URL`, with `TRENDING_DIRECT_URL` for `pg_try_advisory_lock`.

---

## 20.10 META_CONFIGURATION_MAP

1. **Actual Meta App ID & Secret:**
   - **Active Unified Flow (`ConnectedAccountsPage.tsx` -> `/api/auth/facebook` & `/api/auth/instagram`):** Supplied by `META_APP_ID` and `META_APP_SECRET` (`meta-oauth.service.ts:45-46`).
   - **Legacy Secondary Flows (unreachable from UI picker):** `FACEBOOK_APP_ID` / `FACEBOOK_APP_SECRET` (`facebook.service.ts:78-79`) and `INSTAGRAM_APP_ID` / `INSTAGRAM_APP_SECRET` (`instagram.service.ts:156-157`). Note: in local `.env`, all three App ID/Secret pairs currently hold **different** values!
2. **Meta Configuration ID & Active OAuth Method:**
   - **Facebook Login for Business is ACTIVELY IMPLEMENTED & REQUIRED:** `getMetaAuthorizationUrl` (`meta-oauth.service.ts:47-66`) throws an error if `META_CONFIG_ID` (for Facebook) or `META_IG_CONFIG_ID` (for Instagram) is missing, and sends `config_id` + `override_default_response_type=true` to `https://www.facebook.com/${META_GRAPH_VERSION}/dialog/oauth` (`L8`, `L56-65`).
   - Standard Facebook Login (`facebook.service.ts:88-102`) and standalone Instagram Login (`instagram.service.ts:155-171`) exist only on `/api/accounts/oauth/{facebook,instagram}/*` and are **not** used by the active UI (`ConnectedAccountsPage.tsx`).
3. **Page ID & Instagram Business Account ID Retrieval:**
   - **Zero manual Page ID or IG Account ID env vars are needed.**
   - Facebook: `connectFacebookWithCode` (`meta-oauth.service.ts:111-128`) calls `GET /me/accounts?fields=id,name,access_token`, stores each Page in `SocialAccount` (`platform='FACEBOOK'`, `externalId=page.id`, encrypted Page `access_token`).
   - Instagram: `connectInstagramWithUnifiedLogin` (`meta-oauth.service.ts:130-226`) checks `/me/assigned_instagram_accounts`, falls back to long-lived token exchange (`fb_exchange_token`) + `GET /me/accounts?fields=id,name,access_token,instagram_business_account{id,username}`, and stores each IG Business/Creator account in `SocialAccount` (`platform='INSTAGRAM'`, `externalId=ig.id`, encrypted token).
4. **Tokens, Storage & Permissions:**
   - All tokens are AES-256-GCM encrypted via `encryptSecret()` (`utils/crypto.ts`) and persisted in `SocialAccount.accessTokenEncrypted`.
   - `meta-oauth.service.ts` records FB scopes `['pages_show_list', 'pages_read_engagement', 'business_management']` (`L121-122`) and IG scopes `['instagram_basic', 'instagram_content_publish', 'instagram_manage_comments', 'instagram_manage_insights', 'instagram_manage_messages', 'pages_show_list', 'pages_read_engagement', 'business_management']` (`L204-213`). Actual scopes granted depend on `META_CONFIG_ID` & `META_IG_CONFIG_ID` in Meta Developer Dashboard (**Requires Manual Verification**).
5. **Webhooks vs Background Polling:**
   - Both exist! Primary comment sync & Comment-to-DM automation run via **background polling** (`startInstagramCommentPollingScheduler` every 120s in `instagram.service.ts:1399`; `startAccountSyncScheduler` every 5m in `account-sync.service.ts:285`), manual `Sync Now`, **and** optional `POST /api/webhooks/meta` (`meta-webhook.routes.ts:26`). Deduplication uses PostgreSQL `CommentAutomationExecution` (`@@unique([platform, accountExternalId, commentId, actionType])`). Polling works **without** webhook credentials (`META_WEBHOOK_VERIFY_TOKEN` is optional).
6. **Variables Safe to Omit on Render vs Manual Dashboard Verification:**
   - **Configure on Render:** `META_APP_ID`, `META_APP_SECRET`, `META_CONFIG_ID`, `META_IG_CONFIG_ID`, `FB_REDIRECT_URI`, `IG_REDIRECT_URI`, `PUBLIC_BACKEND_URL` (+ optional `META_WEBHOOK_VERIFY_TOKEN`).
   - **Safe to Omit on Render:** `FACEBOOK_APP_ID`, `FACEBOOK_APP_SECRET`, `FACEBOOK_REDIRECT_URI`, `FACEBOOK_SCOPES`, `FACEBOOK_ACCESS_TOKEN`, `INSTAGRAM_APP_ID`, `INSTAGRAM_APP_SECRET`, `INSTAGRAM_REDIRECT_URI`, `INSTAGRAM_SCOPES`, `INSTAGRAM_FACEBOOK_SCOPES`, `INSTAGRAM_ACCOUNT_ID`, `INSTAGRAM_ACCESS_TOKEN`, `INSTAGRAM_CALLBACK_URL`. *(Never delete apps in Meta Developer Dashboard before confirming none are legacy-referenced in production.)*

---

## 20.11 Google and YouTube Configuration Map

- **Shared Credentials:** Google Sign-In (`google-auth.service.ts:9-10`) and YouTube OAuth (`google-oauth.service.ts:9-10`) use the **same** `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`.
- **OAuth Redirect URIs:**
  - YouTube OAuth: `GOOGLE_REDIRECT_URI` -> `https://<BACKEND_DOMAIN>/api/accounts/oauth/google/callback` (`google-oauth.service.ts:12`, `accounts.routes.ts:44`).
  - Google Sign-In: `GOOGLE_AUTH_REDIRECT_URI` (falls back to `GOOGLE_REDIRECT_URI`) -> `https://<BACKEND_DOMAIN>/api/auth/google/callback` (`google-auth.service.ts:13`, `auth.routes.ts:59`). *Both callback URLs must be registered in Google Cloud Console Authorized Redirect URIs!*
- **YouTube Public API Key:** `YOUTUBE_API_KEY` is required independently of OAuth for Trend Discovery (`youtube.service.ts:6`), public channel lookup, and reference video inspection (`reference-analyzer.service.ts:99`).
- **Google Cloud Console APIs to Enable:** YouTube Data API v3, YouTube Analytics API, Google People/OIDC (`openid email profile`).
- **Scopes Requested:** `openid email profile` (Sign-In); `youtube.readonly`, `youtube.force-ssl`, `youtube.upload`, `yt-analytics.readonly` (YouTube OAuth).

---

## 20.12 AI Provider Configuration

- **Primary Text/Multimodal AI:** **Google Gemini API** (`GEMINI_API_KEY` mandatory). Default primary model `gemini-3-flash-preview` (overridable via optional `GEMINI_TEXT_MODEL`) with fallback chain `['gemini-3-flash-preview', 'gemini-3.5-flash-lite', 'gemini-3.5-flash', 'gemini-3.6-flash', 'gemini-3.7-flash']` (`backend/src/utils/gemini.ts:29-36`; grounding uses `['gemini-3-flash-preview', 'gemini-3.5-flash', 'gemini-2.5-flash']` in `script-grounding.service.ts:170`).
- **AI Thumbnail Image Generation:** **Cloudflare Workers AI** (`CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN`) running `@cf/black-forest-labs/flux-1-schnell` and `flux-2-dev` (`cloudflare-image.service.ts:4-5,29-30`).
- **Obsolete / Absent AI Providers:** HuggingFace (`HF_TOKEN` unused), OpenAI, Anthropic, ElevenLabs (`0` references).

---

## 20.13 Email Configuration

- **Active Provider Only:** **Brevo Transactional Email API** (`https://api.brevo.com/v3/smtp/email` in `backend/src/utils/mailer.ts:42`). **Nodemailer / SMTP are NOT used (`0` occurrences).**
- **Required Variables:** `BREVO_API_KEY`, `MAIL_FROM_EMAIL` (must be verified in Brevo Sender settings). Optional: `MAIL_FROM_NAME` (defaults `'Rewamp'`).
- **Startup / Auth Behavior if Missing:** Backend starts and user registration/login succeed without throwing; OTP forgot-password (`auth.routes.ts:456`), welcome emails, login security alerts, and publish/due-task notifications fail silently (`{ delivered: false }`), meaning password reset OTP cannot be delivered to users. Password reset uses a 6-digit OTP in an in-memory `Map` (`auth.routes.ts:442`, 10-minute expiry), not URL links.

---

## 20.14 Storage and Media Processing

- **Cloud Media Storage:** **Cloudinary** (`CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`) via signed HTTPS uploads in `instagram.service.ts:99-337` and `media.routes.ts:160-173`. **AWS S3, GCS, and Cloudflare R2 are NOT implemented.**
- **Local Filesystem (`uploads/media` & `uploads/scheduled-reels.json`):**
  - `automation-workspace.ts:1097` saves Composer draft videos to local disk (`/api/media/draft-videos/`).
  - `instagram.service.ts:931` persists Instagram scheduled Reel job queue in local JSON file `uploads/scheduled-reels.json`!
  - `inbox.routes.ts:61-68` saves PDF/ZIP DM automation resources to local disk (`uploads/media/resources/`).
- **Render Ephemeral Filesystem Risks (CRITICAL):**
  - Render Web Services use an **ephemeral filesystem** (wiped on every deploy, restart, or sleep). Without a paid Render Persistent Disk mounted at `/opt/render/project/src/.../uploads` (or migrating `scheduled-reels.json` + local draft videos/PDFs to DB/Cloudinary), **any service restart will erase scheduled Instagram Reel jobs in `uploads/scheduled-reels.json`, uploaded draft videos, local thumbnails, and PDF/ZIP automation resources!**
- **FFmpeg & Linux Compatibility:**
  - Uses `ffmpeg-static` npm package (`ffmpeg-media.service.ts:6` — automatically installs a Linux x64 binary during `npm ci` on Render).
  - **Warning:** `ffmpeg-media.service.ts:141-161` looks for Windows fonts (`C:\Windows\Fonts\Nirmala.ttc`) first, then Linux `/usr/share/fonts/truetype/noto/NotoSans*-Bold.ttf` or `DejaVuSans-Bold.ttf` — standard Render native Node environments may lack `fonts-noto`, causing `drawtext` fallback thumbnails to render without Indic font glyphs or custom font styling unless using Docker or SVG rendering.

---

## 20.15 Encryption and Token Migration

- **Active Key Resolution (`backend/src/utils/crypto.ts:5-9`):**
  - `const raw = process.env.TOKEN_ENCRYPTION_KEY || process.env.ENCRYPTION_KEY || (process.env.NODE_ENV === 'production' ? '' : 'local-development-only-token-key');`
  - Algorithm: AES-256-GCM (`SHA-256(raw)` as 32-byte key, 12-byte IV, 16-byte auth tag).
- **Database Fields Encrypted with This Key:** `SocialAccount.accessTokenEncrypted` and `SocialAccount.refreshTokenEncrypted` across **YouTube, Facebook, and Instagram** (`google-oauth.service.ts`, `meta-oauth.service.ts`, `facebook.service.ts`, `instagram.service.ts`).
- **Existing `.env` Key State:** `ENCRYPTION_KEY` is **SET**, `TOKEN_ENCRYPTION_KEY` is **UNSET**.
- **Critical Migration Rule:**
  - **Deploying against existing Neon DB:** You **MUST copy the exact `ENCRYPTION_KEY`** into Render (or set `TOKEN_ENCRYPTION_KEY` to that exact same value). Changing it immediately breaks token decryption (`"Unsupported state or unable to authenticate data"`) and forces every connected YouTube/Facebook/Instagram user to reauthorize (`REAUTH_REQUIRED`).
  - **Fresh empty database:** Safe to generate a brand-new 32+ byte random `ENCRYPTION_KEY` (and `JWT_SECRET`).
- **Missing Key Impact:** In `NODE_ENV=production`, startup won't crash immediately, **but every OAuth connect, token refresh, sync, or publish call throws `'TOKEN_ENCRYPTION_KEY must be configured in production'`** (`crypto.ts:7`). Key rotation is **Not Implemented**.

---

## 20.16 Background Workers & Scheduled Jobs (`backend/src/index.ts:145-153`)

All 7 schedulers run **in-process via `setInterval`** inside the Express web server (`index.ts:145-153`):
1. `startWeeklyTrendingScheduler()` (`trending/weeklyMaintenance.ts`) — Hourly check for Monday 00:00 IST cleanup.
2. `startTrendingAutoRefreshScheduler()` (`trending/autoRefresh.ts`) — Every 30 min.
3. `startInstagramReelScheduler()` (`instagram.service.ts:1165`) — Every 15 sec (`uploads/scheduled-reels.json`).
4. `startInstagramCommentPollingScheduler()` (`instagram.service.ts:1399`) — Every 2 min (`IG_COMMENT_POLL_MS`).
5. `startAccountSyncScheduler()` (`account-sync.service.ts:285`) — Every 5 min (`AUTO_SYNC_INTERVAL_MINUTES`).
6. `startProductionReminderScheduler()` (`production-planner.service.ts`) — Periodic reminder poll.
7. `startScheduledDraftReconciler()` (`scheduled-reconciler.service.ts:363`) — Every 60 sec (verifies due YT/FB/IG scheduled posts).
8. `startAnalyticsSnapshotScheduler()` (`analytics-snapshots.service.ts:414`) — Hourly analytics snapshots.

- **Redis / BullMQ / Separate Worker:** None used (`0` Redis dependencies).
- **Standalone CLI Worker Script:** `src/workers/trendingIngest.ts` exists (`npm run trending:ingest`) but `startTrendingAutoRefreshScheduler` also runs in-process.
- **Horizontal Scaling Warning:** Scaling a Render Web Service to >1 instance will duplicate every in-process `setInterval` scheduler (comment polling, analytics snapshots, scheduled Reels). **Deploy strictly 1 Web Service instance** unless converted to distributed locks/workers.

---

## 20.17 Missing Variables or Configuration

| Item | Required For | Missing From | Impact If Missing | Recommended Action |
|---|---|---|---|---|
| `NODE_ENV=production` | Security, `crypto.ts` guard, `secure` cookies | `.env`, `.env.example` | Allows dev JWT fallback if `JWT_SECRET` missed; skips secure cookie flags | Add `NODE_ENV=production` in Render |
| `PUBLIC_BACKEND_URL` | Meta fallback URLs & DM automation PDF/ZIP links | `.env` | DM automation file links use `http://localhost:4000`! | Set `https://<BACKEND_DOMAIN>` on Render |
| `MAIL_FROM_NAME` | Brevo display name | `.env`, `.env.example` | Sends emails as `"Rewamp"` instead of `"Crevo"` | Set `MAIL_FROM_NAME=Crevo` |
| `FB_TREND_PROVIDER_MODE` & `IG_TREND_PROVIDER_MODE` | Controlling Apify vs Meta-only trends | `.env`, `.env.example` | Defaults cleanly to `'meta_only'` (recommended unless Apify intended) | Explicitly document/set |
| `FRONTEND` production API routing (`VITE_API_URL`) | Production frontend API requests | `frontend/src/lib/api.ts:116` (`fetch('/api...')`) | **Static frontend on separate domain fails all API calls with 404** unless reverse-proxied | Configure host `/api/*` & `/auth/*` rewrite proxy or set same-origin routing |

---

## 20.18 Build and Startup Risks

1. **CRITICAL Build Script Failure (`backend/package.json:7`):**
   - `build` script runs: `tsc && node -e "require('node:fs').cpSync('src/generated','dist/generated',{recursive:true})"`
   - `src/generated` (`src/generated/trending-client`) is gitignored/generated ONLY by `npm run trending:generate` (`prisma generate --schema=prisma/trending/schema.prisma`). Note `.github/workflows/ci.yml` only ran `npx prisma generate && npm run typecheck` (skipping `npm run build`), so CI never caught this! **If Render build command does not run `npm run trending:generate` before `npm run build`, `cpSync('src/generated', ...)` throws `ENOENT` and fails the deploy!**
2. **Entry Point Mismatch / TS Resolution:** `package.json` uses `"type": "commonjs"` with `tsconfig.json` `"module": "NodeNext"`, compiled output is `dist/index.js` (`npm start` -> `node dist/index.js`). Requires devDependencies (`typescript`, `tsx` if running seeds) during build: ensure Render does not skip devDependencies before build (`NODE_ENV` build-time gotcha: if `NODE_ENV=production` is set during `npm ci`, `npm` skips `devDependencies` like `typescript` & `@types/*`, failing `tsc`! Use `npm ci --include=dev` in Render Build Command).
3. **Hardcoded Startup Seed Accounts (`index.ts:113-143`):** Creates `admin@rewamp.io` & `creator@rewamp.io` with static default passwords in production if not present in DB.

---

## 20.19 Render Deployment Compatibility

Per official Render documentation:
- **Free Web Service Limitations:** Render Free Web Services spin down (sleep) after **15 minutes of no inbound HTTP traffic**, take **~1 minute** to cold-start, have an **ephemeral filesystem** (permanent loss of local files on sleep/restart), **cannot attach Persistent Disks**, and **Render Background Workers have no Free tier** (`render.com/docs/free`, `render.com/docs/disks`).
- **Impact on Crevo:** **Free Render hosting is INCOMPATIBLE** with Crevo's 5-minute sync, 2-minute IG comment polling / DM automation, 15-second scheduled Reel runner, 60-second scheduled post reconciler, hourly analytics snapshots, and `uploads/scheduled-reels.json` persistence.
- **Minimum Recommended Render Architecture:**
  - **1x Paid Render Web Service** (Starter or Standard, **1 instance only**, always-on, no sleep) + **1x Render Persistent Disk** mounted at `rewamp-dashboard/backend/uploads` (e.g. 10 GB) so `scheduled-reels.json`, draft videos, and PDF/ZIP automation resources survive deploys/restarts. (No separate Render Background Worker, Cron Job, or Redis required under current single-instance architecture.)

---

## 20.20 Feature Dependency Matrix (Crevo Production — Excluding LinkedIn)

| Feature | Required Variables | Optional Variables | Behavior If Missing |
|---|---|---|---|
| Backend startup | `NODE_ENV`, `PORT`, `DATABASE_URL`, `FRONTEND_URL`, `JWT_SECRET`, `ENCRYPTION_KEY` | `TOKEN_ENCRYPTION_KEY` | Fails DB / insecure JWT / token decryption throws |
| User registration & login | `DATABASE_URL`, `JWT_SECRET`, `FRONTEND_URL` | `BREVO_API_KEY`, `MAIL_FROM_EMAIL`, `GOOGLE_CLIENT_ID/SECRET` | Works without Brevo (welcome/login emails skipped) |
| Email verification | — | *(Separate email-verification flow not implemented; Google Sign-In checks Google `email_verified`)* | N/A |
| Password reset | `BREVO_API_KEY`, `MAIL_FROM_EMAIL` | `MAIL_FROM_NAME` | 6-digit OTP generated in RAM but email fails to send |
| Trend Discovery | `YOUTUBE_API_KEY`, `SERPAPI_KEY`, `TRENDING_DATABASE_URL`, `TRENDING_DIRECT_URL` | `APIFY_API_TOKEN`, `TRENDING_*`, `FB/IG_TREND_PROVIDER_MODE` | Falls back gracefully; SERPAPI/YT live search errors cleanly |
| YouTube connect / publish / analytics | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI`, `ENCRYPTION_KEY` | `GOOGLE_AUTH_REDIRECT_URI` | OAuth blocked / API upload fails |
| Facebook connect / publish / analytics | `META_APP_ID`, `META_APP_SECRET`, `META_CONFIG_ID`, `FB_REDIRECT_URI`, `CLOUDINARY_*` *(for video)* | `PUBLIC_BACKEND_URL`, `META_API_VERSION` | OAuth throws not configured; video upload fails without Cloudinary |
| Instagram connect / publish / analytics | `META_APP_ID`, `META_APP_SECRET`, `META_IG_CONFIG_ID`, `IG_REDIRECT_URI`, `CLOUDINARY_*` | `PUBLIC_BACKEND_URL`, `META_API_VERSION` | OAuth throws not configured; Reel publish requires Cloudinary public HTTPS |
| Instagram Business Discovery | — *(Not implemented in codebase)* | — | Feature does not exist |
| Instagram Reels discovery | `META_APP_ID` (via connected IG token) *(for `meta_only` hashtag search)* | `IG_TREND_PROVIDER_MODE`, `APIFY_API_TOKEN` | Requires connected IG OAuth account or Apify |
| AI script & thumbnail prompt generation | `GEMINI_API_KEY` | `GEMINI_TEXT_MODEL` | Returns AI configuration error |
| AI thumbnail background images | `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN` | — | Falls back to SVG / FFmpeg solid-gradient thumbnails |
| Media uploads | `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | `PUBLIC_BACKEND_URL` | Falls back to local disk (`uploads/media` — broken on ephemeral Render unless Persistent Disk mounted!) |
| Scheduled publishing & reconciliation | `DATABASE_URL`, `CLOUDINARY_*`, Google/Meta OAuth + Render Persistent Disk (or non-ephemeral FS for `scheduled-reels.json`) | — | IG scheduled Reels JSON lost on Render restart without Persistent Disk |
| Auto sync / Smart Inbox / Comment & DM automation | `DATABASE_URL`, `ENCRYPTION_KEY`, `GEMINI_API_KEY`, `PUBLIC_BACKEND_URL` *(for PDF/ZIP links)*, Google/Meta OAuth | `AUTO_SYNC_*`, `IG_COMMENT_POLL_MS`, `META_WEBHOOK_VERIFY_TOKEN` | Polling & DM sends skipped for unconfigured/disconnected accounts |
| Background workers | Same Web Service env (`NODE_ENV`, `DATABASE_URL`, OAuth, `GEMINI_API_KEY`, `CLOUDINARY_*`) | `AUTO_SYNC_ENABLED` | Runs in-process with backend server |

---

## 20.21 Deployment Blockers

- **CRITICAL-1 (Build Failure):** `npm run build` executes `cpSync('src/generated','dist/generated')`, which fails unless `npm run trending:generate` runs first (and `npm ci --include=dev` installs `typescript` when `NODE_ENV=production`).
- **CRITICAL-2 (Data Loss / Ephemeral Storage):** Render Web Services wipe local disk on restart; `uploads/scheduled-reels.json`, `/api/media/draft-videos/`, and `/api/media/resources/` require a Render Persistent Disk mounted at `uploads/`. Additionally `/api/media` (`index.ts:104`) serves uploaded draft videos publicly without auth.
- **CRITICAL-3 (Encryption Key Preservation):** Changing `ENCRYPTION_KEY` from `.env` will break decryption of all existing Neon `SocialAccount` OAuth tokens.
- **CRITICAL-4 (Frontend `/api` Routing):** `frontend/src/lib/api.ts:116` hardcodes relative `/api${path}`; if frontend & backend are on separate Render URLs without reverse-proxy rewrites (`/api/*` & `/auth/*` -> backend), all requests fail.
- **CRITICAL-5 (Hardcoded Default Admin/User Accounts):** `seedDefaults()` in `index.ts:107-143` inserts predictable `admin@rewamp.io` & `creator@rewamp.io` credentials if missing from DB.
- **HIGH-1 (Render Free Tier Sleep):** Free Render Web Service sleeps after 15m, breaking 5m sync, 2m comment polling, 15s IG scheduled Reel execution, and 60s reconciler.
- **HIGH-2 (Missing Express Hardening & CORS Subdomains):** No `app.set('trust proxy', 1)`, no `helmet`, no auth rate-limiting, `meta-webhook.routes.ts` skips signature check if header/secret missing, and CORS only allows single `FRONTEND_URL`.
- **MEDIUM-1 (Connection Pool Exhaustion):** `getTrendingLockPrisma()` creates a fresh unclosed `PrismaClient` per lock; requires `-pooler` Neon URLs for `DATABASE_URL` & `TRENDING_DATABASE_URL`.
- **LOW-1 (Env Hygiene):** `.env` contains 3 dead variables (`HF_TOKEN`, `INSTAGRAM_CALLBACK_URL`, `SESSION_SECRET`), conflicting legacy Meta IDs (`FACEBOOK_APP_ID`/`INSTAGRAM_APP_ID`), and static fallback tokens.

---

## 20.22 Final Render Deployment Configuration

- **Service Type:** 1x Paid Render **Web Service** (Starter+, **1 instance max**, Always-On)
- **Root Directory:** `rewamp-dashboard/backend`
- **Runtime & Node.js Version:** Node `22` (matches `.github/workflows/ci.yml:14`)
- **Build Command:** `npm ci --include=dev && npx prisma generate && npm run trending:generate && npm run build` *(unverified in live Render Linux execution — confirm during initial deploy)*
- **Database Migration Command (Pre-deploy / Manual):** `npx prisma migrate deploy && npx prisma db push --schema=prisma/trending/schema.prisma` *(verify migration vs `db push` workflow against live Neon DB)*
- **Start Command:** `npm start` (`node dist/index.js`)
- **Health Check Path:** `/api/health` (`backend/src/index.ts:59`)
- **Background Worker / Cron Services:** **None required** (all 7 schedulers run inside the single Web Service instance)
- **Persistent Disk:** Mount **1x Render Persistent Disk** at `/opt/render/project/src/rewamp-dashboard/backend/uploads` (or `./uploads` relative to root dir) for `scheduled-reels.json`, draft videos, and resource PDFs/ZIPs.
- **External Reverse Proxy:** Frontend static host must proxy `/api/*` and `/auth/*` to `https://<BACKEND_DOMAIN>` (or configure custom subdomain proxy) so relative `/api` fetch + `SameSite=Lax` cookies work seamlessly.

---

## 20.23 Final Render Environment Variable Checklists

### Checklist A — Minimum Backend Startup
```env
NODE_ENV=production
# PORT is injected automatically by Render
DATABASE_URL=<COPY_EXISTING_NEON_POOLED_URL_WITH_SSLMODE_REQUIRE>
FRONTEND_URL=https://<PRODUCTION_FRONTEND_DOMAIN>
JWT_SECRET=<NEW_RANDOM_64_CHAR_HEX_OR_EXISTING>
ENCRYPTION_KEY=<MUST_COPY_EXACT_EXISTING_KEY_IF_REUSING_DB>
```

### Checklist B — Complete Crevo Production Configuration (No LinkedIn)
```env
# --- Startup & Security ---
NODE_ENV=production
# PORT -> Auto-provided by Render
DATABASE_URL=<COPY_EXISTING_NEON_POOLED_URL_WITH_SSLMODE_REQUIRE>
FRONTEND_URL=https://<PRODUCTION_FRONTEND_DOMAIN>
PUBLIC_BACKEND_URL=https://<PRODUCTION_BACKEND_DOMAIN>
JWT_SECRET=<NEW_RANDOM_64_CHAR_HEX_OR_EXISTING>
ENCRYPTION_KEY=<MUST_COPY_EXACT_EXISTING_KEY_IF_REUSING_DB>

# --- Trending DB (Neon) ---
TRENDING_DATABASE_URL=<COPY_EXISTING_TRENDING_NEON_POOLED_URL_WITH_SSLMODE_REQUIRE>
TRENDING_DIRECT_URL=<COPY_EXISTING_TRENDING_NEON_DIRECT_URL_WITH_SSLMODE_REQUIRE>

# --- AI Providers ---
GEMINI_API_KEY=<FROM_GOOGLE_AI_STUDIO_OR_EXISTING>
CLOUDFLARE_ACCOUNT_ID=<FROM_CLOUDFLARE_DASHBOARD_OR_EXISTING>
CLOUDFLARE_API_TOKEN=<FROM_CLOUDFLARE_DASHBOARD_OR_EXISTING>

# --- Trend Discovery ---
YOUTUBE_API_KEY=<FROM_GOOGLE_CLOUD_CONSOLE_OR_EXISTING>
SERPAPI_KEY=<FROM_SERPAPI_DASHBOARD_OR_EXISTING>

# --- Email (Brevo) ---
BREVO_API_KEY=<FROM_BREVO_DASHBOARD_OR_EXISTING>
MAIL_FROM_EMAIL=<VERIFIED_SENDER_EMAIL_IN_BREVO>
MAIL_FROM_NAME=Crevo

# --- Google & YouTube OAuth ---
GOOGLE_CLIENT_ID=<FROM_GOOGLE_CLOUD_CONSOLE_OR_EXISTING>
GOOGLE_CLIENT_SECRET=<FROM_GOOGLE_CLOUD_CONSOLE_OR_EXISTING>
GOOGLE_REDIRECT_URI=https://<PRODUCTION_BACKEND_DOMAIN>/api/accounts/oauth/google/callback
GOOGLE_AUTH_REDIRECT_URI=https://<PRODUCTION_BACKEND_DOMAIN>/api/auth/google/callback

# --- Meta Business Unified Login (Facebook & Instagram) ---
META_APP_ID=<FROM_META_DEVELOPER_DASHBOARD_OR_EXISTING>
META_APP_SECRET=<FROM_META_DEVELOPER_DASHBOARD_OR_EXISTING>
META_CONFIG_ID=<FB_LOGIN_FOR_BUSINESS_CONFIG_ID>
META_IG_CONFIG_ID=<IG_LOGIN_FOR_BUSINESS_CONFIG_ID>
FB_REDIRECT_URI=https://<PRODUCTION_BACKEND_DOMAIN>/auth/facebook/callback
IG_REDIRECT_URI=https://<PRODUCTION_BACKEND_DOMAIN>/auth/instagram/callback

# --- Cloud Media Storage (Cloudinary) ---
CLOUDINARY_CLOUD_NAME=<FROM_CLOUDINARY_DASHBOARD_OR_EXISTING>
CLOUDINARY_API_KEY=<FROM_CLOUDINARY_DASHBOARD_OR_EXISTING>
CLOUDINARY_API_SECRET=<FROM_CLOUDINARY_DASHBOARD_OR_EXISTING>
```

### Checklist C — Optional / Future Features
```env
# Webhooks & Trend Mode Controls
META_WEBHOOK_VERIFY_TOKEN=<RANDOM_SECRET_IF_META_WEBHOOKS_ENABLED>
META_API_VERSION=v27.0
FB_TREND_PROVIDER_MODE=meta_only
IG_TREND_PROVIDER_MODE=meta_only

# Optional Apify Scraping (Omit unless non-meta scraping explicitly enabled)
# APIFY_API_TOKEN=<FROM_APIFY_CONSOLE>
# APIFY_MONTHLY_LIMIT_USD=5.0
# APIFY_OPERATIONAL_CAP_USD=4.5
# APIFY_IG_BUDGET_USD=3.0
# APIFY_FB_BUDGET_USD=1.5

# Optional Tuning
# AUTO_SYNC_INTERVAL_MINUTES=5
# IG_COMMENT_POLL_MS=120000
# GEMINI_TEXT_MODEL=gemini-3-flash-preview
# TRENDING_DEFAULT_REGION=IN
```

---

## 20.24 External Provider Configuration Checklist

1. **Render:** Configure Web Service (`rewamp-dashboard/backend`), build/start commands, healthcheck `/api/health`, Checklist B env vars, and Persistent Disk on `./uploads`.
2. **Neon PostgreSQL:** Verify pooled (`-pooler`) vs direct URLs for both main DB and `trending_db`, SSL enabled (`?sslmode=require`), and automated PITR backups.
3. **Google Cloud Console:** Enable **YouTube Data API v3** and **YouTube Analytics API**; add **both** `https://<BACKEND_DOMAIN>/api/accounts/oauth/google/callback` and `https://<BACKEND_DOMAIN>/api/auth/google/callback` to Authorized Redirect URIs; verify `FRONTEND_URL` / OAuth Consent Screen publishing & scopes.
4. **Meta Developer Dashboard:** Inside the app matching `META_APP_ID`:
   - Add `https://<BACKEND_DOMAIN>/auth/facebook/callback` and `https://<BACKEND_DOMAIN>/auth/instagram/callback` to Valid OAuth Redirect URIs.
   - Verify permissions enabled inside `META_CONFIG_ID` & `META_IG_CONFIG_ID` (`pages_show_list`, `pages_read_engagement`, `pages_manage_posts`, `pages_manage_engagement`, `pages_messaging`, `instagram_basic`, `instagram_content_publish`, `instagram_manage_comments`, `instagram_manage_insights`, `instagram_manage_messages`, `business_management`).
   - *(Optional)* Configure Webhook URL `https://<BACKEND_DOMAIN>/api/webhooks/meta` with `META_WEBHOOK_VERIFY_TOKEN`.
5. **Brevo:** Confirm `MAIL_FROM_EMAIL` domain/sender is authenticated (SPF/DKIM) and API key is active.
6. **Cloudinary / Cloudflare / Gemini / SerpAPI:** Confirm active billing quotas & rate limits on each dashboard.
7. **Frontend Host:** Configure `/api/*` and `/auth/*` reverse-proxy rules forwarding to `https://<PRODUCTION_BACKEND_DOMAIN>` (preserving `Host` / `X-Forwarded-Proto` / cookies), or switch frontend `apiFetch` base URL before deploying separately.

---

## 20.25 Unverified Items Requiring Live Execution Confirmation

1. Exact permissions granted inside Meta Developer Dashboard for `META_CONFIG_ID` and `META_IG_CONFIG_ID` (cannot be determined from code alone).
2. Clean Render Linux production build (`npm ci --include=dev && npx prisma generate && npm run trending:generate && npm run build`) and Prisma client runtime resolution from `dist/generated/trending-client`.
3. Neon live schema migration (`npx prisma migrate deploy`) vs current `prisma/migrations` parity (verified `schema.prisma` contains models like `CommentAutomationExecution` added via `db push`).
4. Live end-to-end OAuth callbacks, webhook delivery, Brevo SMTP API send, and FFmpeg Linux font rendering on Render's Ubuntu runtime.
5. Frontend-to-backend cookie sharing & `/api/*` reverse-proxy routing under final production domains.
