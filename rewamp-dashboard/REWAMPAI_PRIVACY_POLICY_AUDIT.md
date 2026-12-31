# RewampAI – Complete Privacy Policy & Data Protection Audit

**Audit Basis:** Direct inspection of the live `rewamp-dashboard` codebase (`backend/src`, `backend/prisma`, `frontend/src`, `backend/.env.example`, `package.json`).  
**Scope Note:** Technical audit only. No source code was modified, and no secrets, keys, or personal records are disclosed. All findings distinguish what is **Implemented**, **Partially Implemented**, **Not Implemented**, or **Requires Confirmation**.

---

## 1. Executive Summary

RewampAI (`rewamp-dashboard`) is a full-stack Node.js/Express + React/TypeScript SaaS application backed by two PostgreSQL databases (Neon/PostgreSQL via Prisma: the primary workspace database `schema.prisma` and a secondary trend research database `prisma/trending/schema.prisma`).

Key technical realities critical for drafting an accurate Privacy Policy and passing **Meta App Review**, **Google OAuth / YouTube API Verification**, and **India DPDP Act (2023)** compliance:

1. **Meta (Facebook & Instagram):** OAuth login, Page/IG Professional syncing, publishing (posts, videos, Reels, scheduled Reels), comment replies, DM Chatbox, and Comment-to-DM automation are **Implemented**. However, **Instagram Business Discovery (`business_discovery`) is Not Implemented** anywhere in the codebase (`0` occurrences). Public IG/FB trend discovery instead uses Meta `ig_hashtag_search` (`meta-instagram-trends.service.ts`) and optional Apify scrapers (`apify~instagram-hashtag-scraper`, `apify~facebook-hashtag-scraper`, `apify~facebook-reels-scraper`).
2. **Google & YouTube:** Google Sign-In (`openid email profile`) and YouTube OAuth (`youtube.readonly`, `youtube.force-ssl`, `youtube.upload`, `yt-analytics.readonly`) are **Implemented**. YouTube metadata, transcripts/descriptions/comments, video uploads, thumbnails, and channel analytics are accessed; video references (including YouTube watch URLs) are transmitted to Google Gemini for script/reference analysis.
3. **LinkedIn:** Backend OAuth, Buffer proxy, manual post publishing, and comment replies are **Partially Implemented**, **Not Wired** into Content Studio/Composer publishing or the background sync scheduler, and **Hidden** from the frontend account-connection picker (`ConnectedAccountsPage.tsx`).
4. **AI & External Services:** Despite legacy UI copy mentioning Imagen 3 / DALL-E 3 (`ThumbnailGeneratorPanel.tsx:155`), only **Google Gemini** (`generativelanguage.googleapis.com`) and **Cloudflare Workers AI** (`@cf/black-forest-labs/flux-1-schnell` and `flux-2-dev`) are implemented. OpenAI, Anthropic, ElevenLabs, and Cloudflare R2/S3 are **Not Implemented**. Transactional email uses **Brevo** (`api.brevo.com`). Media storage uses **Cloudinary** and **local disk (`uploads/media`)**.
5. **Critical Compliance Gaps Found:**
   - **Incomplete Account Deletion:** `DELETE /api/auth/account` deletes `User` (cascading relations) but leaves orphaned scalar-keyed tables (`OnboardingPreference`, `OnboardingTopic`, `NicheBrief`, `BrandKit`, `MetricPoint`, `AnalyticsSnapshot`, `PostSnapshot`, `ThumbnailAsset`, `ContentPackage`, `YoutubeDraft`, `InstagramDraft`, `ResearchJob`, etc.), does **not** delete Cloudinary/local media files, does **not** revoke third-party OAuth tokens at Google/Meta/LinkedIn, and does **not** invalidate the 60s auth cache.
   - **Missing Meta Compliance Endpoint:** No Meta **Data Deletion Callback** endpoint exists in `meta-webhook.routes.ts`.
   - **No Age Gate / Consent Checkboxes:** Registration (`auth.routes.ts`, `frontend/src/features/auth/`) collects no date of birth or age confirmation, and displays no Privacy Policy / Terms consent checkbox.
   - **Security Hardening Gaps:** No `helmet` headers; no rate limiting on `/api/auth/*`; static `/api/media` served without authentication; Meta webhook `POST` verification skipped if `x-hub-signature-256` header or secret is missing; `auth.routes.ts` / `media.routes.ts` trust client inputs without full Zod validation on `/api/onboarding/*`.

---

## 2. Actual Application Features

| Feature Area | Status | Evidence (Files, Symbols & Line Numbers) |
|---|---|---|
| Email/Password Auth, Login, OTP Password Reset, Google Sign-In | **Implemented** | `backend/src/routes/auth.routes.ts` (`POST /register` L160, `POST /login` L212, `POST /logout` L280, `POST /refresh` L288, `GET /me` L308, `POST /forgot-password` L442, `POST /reset-password`, `GET /google/url` L51, `GET /google/callback` L59); `backend/src/services/google-auth.service.ts` |
| Onboarding & Niche Brief Management | **Implemented** | `backend/src/routes/onboarding.routes.ts` (`PUT /preferences` L25, `PUT /topics` L79); `backend/src/routes/nicheBrief.routes.ts` |
| Facebook Page & Instagram OAuth (Unified Business Login + Legacy/IG Login) | **Implemented** | `backend/src/services/meta-oauth.service.ts` (L39–227); `backend/src/services/facebook.service.ts` (L88–286); `backend/src/services/instagram.service.ts` (L155–199, L497–567) |
| YouTube OAuth, Video/Short Upload, Thumbnail Upload, Analytics & Sync | **Implemented** | `backend/src/services/google-oauth.service.ts` (L8–228); `backend/src/services/youtube.service.ts` (L78–738); `backend/src/services/insights-metrics.service.ts` (L81–181) |
| LinkedIn Integration (OAuth, Token, Buffer Proxy, Manual Publish/Reply) | **Partially Implemented** | Backend OAuth/Buffer/sync/reply exist (`linkedin-oauth.service.ts`, `linkedin.service.ts`, `buffer.service.ts`, `accounts.routes.ts` L401–584), but omitted from Composer (`automation-workspace.ts` L43–66), background sync (`account-sync.service.ts` L309), and UI modal (`ConnectedAccountsPage.tsx` L32–55) |
| Instagram Business Discovery (`business_discovery`) | **Not Implemented** | `0` occurrences across entire repo. UI Trend Discovery uses `ig_hashtag_search` (`meta-instagram-trends.service.ts` L101–240) and optional Apify scrapers (`facebook-trends.service.ts`, `instagram.connector.ts`) |
| Social Media Analytics, Insights & Time-Series Snapshots | **Implemented** | `backend/src/services/analytics-snapshots.service.ts`; `backend/src/services/insights-metrics.service.ts`; `backend/src/routes/analytics.routes.ts` |
| Trend Discovery & Keyword/News Grounding | **Implemented** | `backend/src/services/trends.service.ts` (SerpAPI); `backend/src/services/youtube.service.ts` (`searchYouTubeTrends`); `backend/src/services/script-grounding.service.ts` (Google News RSS + SerpAPI + Gemini Google Search grounding); `backend/src/services/meta-instagram-trends.service.ts`; Apify connectors |
| AI Script, Metadata, Topic & Hook Generation | **Implemented** | `backend/src/services/automation-creative.service.ts`; `backend/src/services/reference-analyzer.service.ts`; `backend/src/utils/gemini.ts` (Gemini API only) |
| AI Thumbnail / Cover Image Generation & Compositing | **Implemented** | `backend/src/services/cloudflare-image.service.ts` (Cloudflare FLUX); `backend/src/services/ffmpeg-media.service.ts` (FFmpeg + Sharp); `backend/src/routes/thumbnail.routes.ts`. Note: Gemini image helpers (`generateGeminiImageWithRef`) exist but are disabled/unused in `concepts` (`usedGeminiImage = false` at `automation-creative.service.ts:1611`) |
| AI Video Generation | **Not Implemented** | No text-to-video AI provider exists; FFmpeg (`ffmpeg-media.service.ts`) only probes video metadata, extracts frames, and embeds Frame-1 covers |
| Content Production Planner & Scheduling Reconciliation | **Implemented** | `backend/src/services/production-planner.service.ts`; `backend/src/routes/calendar.routes.ts`; `backend/src/services/scheduled-reconciler.service.ts`; `instagram.service.ts` (`processDueScheduledReels`) |
| Smart Inbox (Comment Sync, AI Reply Suggestions, Auto-Reply, Comment-to-DM, Live DM Chatbox) | **Implemented** | `backend/src/routes/inbox.routes.ts`; `backend/src/services/automatic-reply.service.ts`; `backend/src/services/comment-to-dm.service.ts`; `backend/src/services/dm-inbox.service.ts`; `backend/src/routes/meta-webhook.routes.ts` |
| Scheduled/Live Multi-Platform Publishing | **Implemented** | `backend/src/routes/automation-workspace.ts` (`POST /upload`, `POST /:id/retry`); `youtube.routes.ts`; `facebook.routes.ts`; `instagram.routes.ts` |

---

## 3. User Data Collected

### 3.1 Registration, Login & User Profile Data
- **Registration (`POST /api/auth/register`, `auth.routes.ts:160-210` — Implemented):**
  - Collects: `email` (normalized lowercase), `password` (min 8 chars with letter, digit, special char; hashed via `bcrypt.hash(password, 10)` at L174), `name`, and `role` (`'STRATEGIST' | 'APPROVER'`; `ADMIN` self-assignment blocked).
  - Creates a `User` (`schema.prisma:68-91`) and default `Workspace` (`schema.prisma:93-110`).
- **Google App Sign-In (`signInWithGoogle`, `google-auth.service.ts:28-59` — Implemented):**
  - Collects from verified Google `id_token`: `sub` (`User.googleSubject`), `email`, `email_verified`, and `name`. Generates a random 32-byte bcrypt hash for `User.passwordHash`.
- **Phone Numbers, Usernames, Age/DOB (`auth.routes.ts`, `frontend/src/features/auth/` — Not Implemented):**
  - RewampAI does **not** collect phone numbers, standalone usernames (only connected social handles), or dates of birth during registration or onboarding.
- **Profile Updates (`PATCH /api/auth/profile`, `auth.routes.ts:400-440` — Implemented):**
  - Updates `User.name` and `Workspace.name`.
- **Roles & Workspace Membership (`schema.prisma:10-15, 112-125` — Implemented):**
  - Roles: `ADMIN`, `STRATEGIST`, `APPROVER`, `USER`. Multi-user workspace permissions tracked via `Membership` (`userId`, `workspaceId`, `role`).

### 3.2 Authentication Sessions, Tokens & OTP
- **JWT Sessions (`backend/src/middleware/auth.ts:18-83` — Implemented):**
  - Signs `{ userId, role }` with `JWT_SECRET` (7-day expiry). Issued as `httpOnly` cookie `auth_token` and in JSON response body (`token`).
  - Cached in memory (`authCache`, 60s TTL) to reduce DB lookups.
- **Password Reset OTP (`auth.routes.ts:442-504` — Implemented):**
  - Stores a 6-digit OTP in an **in-memory `Map` (`resetOtpStore`)** keyed by email with a 10-minute expiration (not persisted in DB; lost on server restart).
- **Login & Security Telemetry (`auth.routes.ts:247-260`, `schema.prisma:365-378` — Implemented):**
  - Login writes `USER_LOGIN` to `ActivityLog` (`userId`, `action`, timestamp).
  - Login triggers a security email via Brevo containing user's `name`, login time in **IST**, and `req.headers['user-agent']` (truncated to 160 chars). IP address is **not** stored in DB or emailed.

### 3.3 Onboarding, Niche & Creator Profile Preferences
- **Onboarding Preferences (`backend/src/routes/onboarding.routes.ts:25-118`, `schema.prisma:380-437` — Implemented):**
  - `OnboardingPreference.data` (`Json`) stores: `fullName`, `country`, `contentLanguages`, `signatureTagline`, `scriptPreferences` (default duration, tone, format), `notificationCategories`, `emailAlerts`, `inAppAlerts`, `weeklyDigest`, `creatorSkills`, `smartInboxReplyMode`, and legacy fields if previously saved (`timezone`, `shortBio`, `brandName`, `mainNiche`, `industry`, `brandVoice`, `audienceAgeRanges`, `audienceLocation`, `audienceDescription`, `goals`, `platforms`, `postingFrequency`, `preferredFormats`, `preferredVideoLength`).
  - `OnboardingTopic.data` (`Json`) stores legacy topic interests (UI step removed, historical records preserved).
  - `NicheBrief` + `ContentPillar` store creator niche category, `painPoint`, `persona`, `positioningStatement`, and weighted content pillars.
  - `BrandKit` (`schema.prisma:610-619`) stores brand colors, font family, and voice.

### 3.4 Storage & Protection Summary for User PII
- **Database:** Primary PostgreSQL (`DATABASE_URL`), accessed via Prisma.
- **Protected fields:** `User.passwordHash` (bcrypt, cost 10); `SocialAccount.accessTokenEncrypted` & `refreshTokenEncrypted` (AES-256-GCM via `utils/crypto.ts`).
- **Plaintext fields:** `User.email`, `User.name`, `User.googleSubject`, `Workspace.name`, `OnboardingPreference.data`, `NicheBrief`, `ActivityLog`, `Notification`, `ContentDraft.body`, `CommentAutomationExecution`.

---

## 4. Meta / Facebook Data

### 4.1 OAuth Flows & Requested Scopes
1. **Primary Flow — Meta Business / Unified Login (`backend/src/services/meta-oauth.service.ts:56-128`, `auth.routes.ts:77-158` — Implemented):**
   - `getMetaAuthorizationUrl('facebook', ...)` redirects to `https://www.facebook.com/${META_GRAPH_VERSION}/dialog/oauth` (`META_API_VERSION` env, default `v27.0`) using Facebook Login for Business `config_id` (`META_CONFIG_ID`).
   - Records DB `scopes`: `['pages_show_list', 'pages_read_engagement', 'business_management']` (`meta-oauth.service.ts:121-122`). **Requires Confirmation** of the exact permission set configured inside Meta Developer Dashboard for `META_CONFIG_ID` (because `config_id` controls granted permissions server-side on Meta, e.g., `pages_manage_posts`, `pages_manage_engagement`, `pages_messaging`, `read_insights`).
2. **Legacy / Direct Facebook OAuth (`facebook.service.ts:88-137`, `accounts.routes.ts` — Implemented as fallback):**
   - `getFacebookAuthUrl` uses `v21.0` with default scopes: `public_profile,user_friends,pages_show_list,pages_read_engagement,pages_manage_posts,pages_manage_engagement` (`L90-92`).

### 4.2 Facebook Data Accessed, Purpose & Storage
| Data Category | Graph API Endpoint & Fields (`facebook.service.ts`, `dm-inbox.service.ts`, `insights-metrics.service.ts`, `scheduled-reconciler.service.ts`) | Purpose | Storage & Retention |
|---|---|---|---|
| Facebook Page / User Profile | `GET /me/accounts?fields=id,name,username,fan_count,followers_count,picture{url},access_token` (`L174`); `GET /${externalId}?fields=id,name,username,fan_count,followers_count,picture{url}` (`L327`); fallback `GET /me?fields=id,name,picture{url}` (`L236`) & `/me/friends?limit=1` (`L143`) | Identify connected Page(s), display profile/follower stats, authenticate Page actions | `SocialAccount` (`externalId`, `name`, `handle`, `avatarUrl`, `followerCount`, AES-256-GCM encrypted Page token) |
| Facebook Page Posts & Videos | `GET /${externalId}/posts?fields=id,message,story,created_time,full_picture,permalink_url,reactions.summary(true),comments.summary(true){id,from,message,created_time,like_count}&limit=25` (`L361`); `GET /${externalId}/videos?fields=id,title,description,permalink_url&limit=25` (`L365`) | Sync Page content library, calculate engagement/analytics, reconcile deleted posts | `SocialVideo`, `AnalyticsSnapshot`, `PostSnapshot` |
| Video & Post Insights | `GET /${post.id}/video_insights?metric=total_video_views` (`L404`); `GET /${post.id}/insights?metric=post_video_views` (`L410`); `GET /${externalId}/posts?fields=id,created_time,shares` (`insights-metrics.service.ts:364`) | Display video view/share analytics on Overview & Insights | `SocialVideo.viewCount`, `AnalyticsSnapshot`, `MetricPoint` |
| Comments & Commenter Profiles | Embedded comments + `GET /${objectId}/comments?fields=id,from,message,created_time,like_count&limit=50` (`L682-699`); Webhook `POST /api/webhooks/meta` (`feed`/`comments`) | Smart Inbox display, AI reply suggestions, Comment-to-DM automation, manual/auto replies (`POST /${commentId}/comments`, `L717`) | `InboxConversation`, `InboxMessage`, `CommentAutomationExecution`, `ContentDraft` (`__COMMENT_EXEC__`) |
| Facebook Page DMs | `GET /${externalId}/conversations?fields=id,updated_time,participants,messages.limit(25){id,message,from,to,created_time}` (`dm-inbox.service.ts:121`); `POST /${externalId}/messages` (`dm-inbox.service.ts:320`) | Live DM Chatbox viewing, AI smart reply, sending DM replies & Comment-to-DM private replies | **Transient** for DM Chatbox threads (not stored in DB); Comment-to-DM outgoing reply metadata logged in `InboxMessage` / `CommentAutomationExecution` |
| Publishing & Scheduling | `POST /${externalId}/feed` (`publishFacebookPost` L572); `POST /${externalId}/videos` + `POST /${id}/thumbnails` (`publishFacebookVideo` L588); `GET /${externalId}?fields=id,published,scheduled_publish_time,permalink_url` (`scheduled-reconciler.service.ts:225`) | Publish posts/videos/thumbnails, schedule posts (`scheduled_publish_time`), verify live status after publish time | `ContentDraft`, `ContentProject`, Cloudinary / local disk if uploaded |

---

## 5. Instagram Data

### 5.1 OAuth Flows & Requested Scopes
1. **Primary Flow — Meta Business Unified Login (`meta-oauth.service.ts:56-226`, `auth.routes.ts` — Implemented):**
   - `getMetaAuthorizationUrl('instagram', ...)` uses `META_IG_CONFIG_ID` against `https://www.facebook.com/${META_GRAPH_VERSION}/dialog/oauth`.
   - Calls `GET /me?fields=client_business_id`, `GET /me/assigned_instagram_accounts`, and fallback `GET /me/accounts?fields=id,name,access_token,instagram_business_account{id,username}`.
   - Records DB `scopes` (`meta-oauth.service.ts:204-213`): `['instagram_basic', 'instagram_content_publish', 'instagram_manage_comments', 'instagram_manage_insights', 'instagram_manage_messages', 'pages_show_list', 'pages_read_engagement', 'business_management']`. **Requires Confirmation** against exact Meta `META_IG_CONFIG_ID` permissions in Meta App Dashboard.
2. **Legacy / Instagram Business Login (`instagram.service.ts:155-199` — Implemented as fallback):**
   - Instagram Login (`api.instagram.com/oauth/authorize`): `instagram_business_basic,instagram_business_content_publishing,instagram_business_manage_comments` (`L160`).
   - Facebook Login fallback: `public_profile,pages_show_list,pages_read_engagement,instagram_basic,instagram_content_publish,instagram_manage_comments` (`L168`).
   - **Refresh tokens:** Meta/Instagram OAuth callbacks store only `accessTokenEncrypted` and `tokenExpiresAt` (no separate `refreshTokenEncrypted` is stored for Meta accounts; Meta uses `fb_exchange_token` long-lived token exchange during login at `meta-oauth.service.ts:99-109`).

### 5.2 Instagram Business & Creator Data Accessed
| Data Category | API Endpoints & Fields (`instagram.service.ts`, `dm-inbox.service.ts`, `insights-metrics.service.ts`) | Purpose | Storage |
|---|---|---|---|
| IG Professional Account Profile | `GET /${igId}?fields=id,username,name,profile_picture_url,followers_count,media_count` (`L510`, `L605`) | Account identity, avatar, `@username`, follower & post counts | `SocialAccount` (`externalId`, `handle`, `name`, `avatarUrl`, `followerCount`, encrypted token) |
| IG Media & Reels | `GET /${igId}/media?fields=id,caption,media_type,media_product_type,media_url,thumbnail_url,permalink,timestamp,like_count,comments_count` (`L631`, `L1275`) | Content library, statistics, reconciliation of deleted posts (`L822-835`) | `SocialVideo`, `AnalyticsSnapshot`, `PostSnapshot` |
| IG Media Insights | `GET /${media.id}/insights?metric=views` (`L663`); `metric=views,reach,saved,shares` (`L1290`); `metric=shares` (`insights-metrics.service.ts:271`) | Analytics display & time-series view tracking | `SocialVideo.viewCount` / `MetricPoint` / `AnalyticsSnapshot`; `reach`/`saved`/`shares` in live endpoint (`L1290`) are transient |
| IG Comments & Replies | `GET /${media.id}/comments?fields=id,text,timestamp,username,like_count,replies{...}` (`L718`, `L1330`); `POST /${mediaId}/comments`, `POST /${commentId}/replies` (`L1178`); Webhook `comments` (`meta-webhook.routes.ts`) | Smart Inbox, AI auto-reply/suggestions, manual replies, Comment-to-DM matching | `InboxConversation`, `InboxMessage`, `CommentAutomationExecution`, `ContentDraft` (`__COMMENT_EXEC__`) |
| IG DMs & Private Replies | `GET /${igId}/conversations?platform=instagram&fields=id,updated_time,participants,messages.limit(25){id,message,from,to,created_time}` (`dm-inbox.service.ts:118`); `POST /${igId}/messages` (`dm-inbox.service.ts:320`, `comment-to-dm.service.ts:167`) | Live DM Chatbox, AI reply suggestions, Comment-to-DM (`recipient: { comment_id }`) | DM Chatbox threads are **transient**; Comment-to-DM sends logged in `CommentAutomationExecution`, `InboxMessage`, `ContentDraft` |
| Reel Publishing & Scheduling | `POST /${igId}/media`, `GET /${creationId}?fields=status_code,status`, `POST /${igId}/media_publish`, `GET /${id}?fields=permalink` (`L335-492`) | Publish & schedule Reels with Cloudinary video & cover URL (`cover_url`) | `ContentDraft`, `InstagramDraft`, `uploads/scheduled-reels.json`, Cloudinary (`rewamp-covers`, `rewamp-reels`) |

---

## 6. Instagram Business Discovery

- **Meta `business_discovery` Status:** **Not Implemented** (`0` matches for `business_discovery` or `businessDiscovery` in `backend/src`, `backend/prisma`, or `frontend/src`).
  - Users **cannot** submit another Instagram creator's `@username` to query Meta's `business_discovery` API.
- **How Public Instagram Trend Discovery Currently Works (Crucial Privacy Distinction):**
  1. **Official Meta Hashtag Search (`backend/src/services/meta-instagram-trends.service.ts:101-240`, `instagram.service.ts:1358-1392` — Implemented):**
     - Uses the connected user's IG OAuth token to query `GET /ig_hashtag_search` and `GET /${hashtagId}/top_media` & `recent_media` with `fields=id,caption,media_type,like_count,comments_count,permalink,timestamp`.
     - Meta Hashtag Search does **not** return creator usernames or profile fields. Results are cached **in memory only** (`mediaCache`, 24h TTL) and **not** written to PostgreSQL.
  2. **Apify Hashtag Scraper (`backend/src/trending/connectors/instagram.connector.ts:33-66`, `backend/src/routes/instagram-workspace.ts:224-308` — Implemented, gated by `IG_TREND_PROVIDER_MODE` & `APIFY_API_TOKEN`):**
     - When enabled (`IG_TREND_PROVIDER_MODE !== 'meta_only'`), sends `{ hashtags: [tag], resultsType: 'reels', resultsLimit }` to Apify (`apify~instagram-hashtag-scraper`).
     - Retrieved public Reel data (`externalId`, caption, `url`, `thumbnailUrl`, `authorName` / `ownerUsername`, `authorId` / `ownerId`, views, likes, comments, `rawPayload`) **is stored in `trending_db` (`TrendItem`, `TrendSnapshot`)** with a 30-day retention cleanup (`ingestRunner.ts:461-475`).
  3. **Transmission of Public Creator Data to AI:**
     - **Implemented:** When a user selects a discovered public video/Reel (`Use Idea` or as a reference in Composer/IG/FB workspaces -> `reference-analyzer.service.ts:154-289`, `facebook-creative.ts:80`, `automation-workspace.ts:1588`), RewampAI transmits the public video's title, caption, `ownerUsername`, URL, engagement metrics, and—when generating scripts/thumbnails via `analyzeSelectedReferences`—even downloads public video bytes (up to 12 MB) or thumbnail images and sends them to **Google Gemini** (and reference thumbnail concepts to **Cloudflare FLUX**).

---

## 7. Google and YouTube Data

### 7.1 Google OAuth Scopes (`google-auth.service.ts`, `google-oauth.service.ts` — Implemented)
1. **App Sign-In (`google-auth.service.ts:20-26`):** `openid`, `email`, `profile`.
2. **YouTube Channel Connection (`google-oauth.service.ts:29-32`):**
   - `https://www.googleapis.com/auth/youtube.readonly` — read channel profile, uploads playlist, videos, and comments.
   - `https://www.googleapis.com/auth/youtube.force-ssl` — post replies to YouTube comments (`yt.comments.insert` at `L142-158`).
   - `https://www.googleapis.com/auth/youtube.upload` — upload videos/Shorts (`yt.videos.insert` at `L177`) and custom thumbnails (`yt.thumbnails.set` at `L195`).
   - `https://www.googleapis.com/auth/yt-analytics.readonly` — fetch channel daily metrics (`shares`, `subscribersGained`, `subscribersLost`) via YouTube Analytics API v2 (`insights-metrics.service.ts:81-181`).

### 7.2 Google / YouTube Data Accessed, Purpose & Storage
- **Google User Profile (App Login):** Google `sub` (`User.googleSubject`), `email`, `email_verified`, `name` -> stored in `User` (`schema.prisma:68-73`).
- **YouTube Channel Metadata (`yt.channels.list`, `google-oauth.service.ts:48`, `youtube.service.ts:169`):** Channel ID, title, handle, description, avatar thumbnail URL, country, subscriber count, total views, uploads playlist ID -> stored in `SocialAccount` and `YouTubeChannel` (`schema.prisma:211-229`).
- **YouTube Videos & Statistics (`playlistItems.list`, `videos.list`, `youtube.service.ts:220-350`, `scheduled-reconciler.service.ts:182`):** Video IDs, titles, descriptions, thumbnails, publish dates, duration, privacy/upload status, view/like/comment counts -> stored in `SocialVideo` (`schema.prisma:231-255`), `AnalyticsSnapshot`, `PostSnapshot`.
- **YouTube Comments (`commentThreads.list`, `youtube.service.ts:360-440`):** Top 20 comments/replies for 10 recent videos (commenter name, channel ID, avatar, comment text, timestamp, reply state) -> stored in `InboxConversation` & `InboxMessage`.
- **YouTube Analytics (`youtubeanalytics.googleapis.com/v2/reports`, `insights-metrics.service.ts:120`):** Aggregated daily `shares`, `subscribersGained`, `subscribersLost` -> stored in `MetricPoint` (`schema.prisma:439-454`).
- **OAuth Tokens (`google-oauth.service.ts:62-95`):** Both `access_token` and `refresh_token` are encrypted with AES-256-GCM (`accessTokenEncrypted`, `refreshTokenEncrypted`) and stored in `SocialAccount`, along with `tokenExpiresAt` and `scopes`.
- **Public YouTube Trend Discovery & Reference Analysis (`youtube.service.ts:546`, `reference-analyzer.service.ts:94`):** Uses `YOUTUBE_API_KEY` to search trending/keyword videos and fetch descriptions, tags, and top comments. Cached in memory / `trending_db` (`TrendItem`).
- **Transmission of YouTube Data to AI Providers:** **Implemented.**
  - Video titles, descriptions, tags, top comments, and YouTube watch URLs (`fileData.fileUri`) are sent to **Google Gemini** (`reference-analyzer.service.ts:172-316`, `automation-creative.service.ts`).
  - Channel comment text and commenter names are sent to **Google Gemini** for Smart Inbox reply suggestions (`inbox.routes.ts:527`, `automatic-reply.service.ts:61`).
- **Retention After Disconnection / Deletion:**
  - Disconnecting a channel (`DELETE /api/accounts/:id`) cascades `SocialAccount` -> `YouTubeChannel`, `SocialVideo`, `InboxConversation`, `InboxMessage`, `SyncJob`, **but does NOT revoke Google OAuth tokens** via Google's revocation endpoint (`oauth2.googleapis.com/revoke`), and **does NOT delete** `AnalyticsSnapshot`, `PostSnapshot`, `MetricPoint`, or `ContentDraft` rows referencing the channel/videos.

---

## 8. LinkedIn Data

| Component | Status | Evidence & Details |
|---|---|---|
| OAuth 2.0 & Scopes | **Implemented (Backend)** / **Hidden (UI)** | `linkedin-oauth.service.ts:25-38` requests default scopes `openid profile email w_member_social` via `linkedin.com/oauth/v2/authorization`. Encrypted tokens stored in `SocialAccount` (`L84-140`). |
| Profile Info (`userinfo` / `me`) | **Implemented (Backend)** | `linkedin.service.ts:44-97` fetches `GET /v2/userinfo` (or `/v2/me`) for `sub`/`id`, `name`, `email`, `picture`. |
| Posts, Comments & Replies | **Implemented (Backend, API-gated)** | `linkedin.service.ts:210-300` attempts `GET /rest/posts` & `GET /v2/socialActions/{urn}/comments` (requires Meta-like Community Management / `r_member_social` approval); `publishLinkedInPost` (`POST /rest/posts`, `linkedin-oauth.service.ts:169`) & `replyToLinkedInComment` (`POST /v2/socialActions/.../comments`, `L207`). |
| Buffer Proxy Alternative | **Implemented (Backend)** | `buffer.service.ts` (`api.buffer.com` GraphQL / `api.bufferapp.com/1`) connects LinkedIn channels, syncs queued/sent posts, and creates posts using `BUFFER_API_KEY`. |
| Composer, AI Generation & Background Sync | **Not Implemented / Omitted** | Excluded from `automation-workspace.ts` (`youtube`/`instagram`/`facebook` only), `account-sync.service.ts:309` scheduler, and `ConnectedAccountsPage.tsx:32-55` (`PLATFORMS` omits `LINKEDIN`). |

---

## 9. AI and External API Processing

| Provider | Purpose & Endpoints | User & Social Data Sent | Files / Media Sent | Outputs Stored? | Provider Retention / Training Config |
|---|---|---|---|---|---|
| **Google Gemini API** (`generativelanguage.googleapis.com/v1beta/models/*:generateContent`, `GEMINI_API_KEY`) | Scripts, topic reframing, blueprints, SEO metadata, Smart Inbox auto/suggested replies, thumbnail prompts, factual news grounding (`google_search` tool), video/image reference analysis | Creator `name` (if in niche/profile), country, language, niche brief, pillars, persona, positioning, signature tagline, CTA, user prompt/instructions, topic titles; **Social data:** commenter/DM author names, comment/DM text, video titles, descriptions, tags, engagement metrics (`utils/gemini.ts`, `automation-creative.service.ts`, `automatic-reply.service.ts`, `reference-analyzer.service.ts`, `script-grounding.service.ts`, `facebook-creative.ts`, `instagram-creative.ts`, `youtube-creative.ts`) | **Yes:** Reference video watch URLs (`fileData`), downloaded public Reel MP4 bytes (`inlineData`, up to 12 MB), downloaded thumbnail images (`inlineData`, up to 3.5 MB), and user-uploaded reference face/thumbnail images (`inlineData` in `describeReferenceImageForFlux`, `analyzeCreatorThumbsAndSwapPrompt`) | **Yes** — prompts/briefs and generated scripts, metadata, thumbnail prompts, and suggested/sent replies stored in `ContentDraft`, `YoutubeDraft`, `InstagramDraft`, `ContentPackage`, `ThumbnailAsset`, `InboxMessage` | **Not Configured in Code / Requires Confirmation:** Calls standard consumer/developer Generative Language API (`?key=GEMINI_API_KEY`). No enterprise Vertex AI zero-retention header or data-residency endpoint is configured in `gemini.ts`; provider data retention depends on Google's paid vs. free-tier Gemini API Terms. |
| **Cloudflare Workers AI** (`api.cloudflare.com/client/v4/accounts/{id}/ai/run/@cf/black-forest-labs/flux-1-schnell` & `flux-2-dev`) | Thumbnail background image generation (`cloudflare-image.service.ts:70-301`) | Prompt text derived from topic/niche/thumbnail concept + visual style instructions (`flux-1-schnell` JSON; `flux-2-dev` multipart form) | **Yes (flux-2-dev):** Up to 3 reference images (`input_image_0..2` JPEG blobs, including user-selected face/thumbnail references) | **Yes** — generated PNG/JPEG images stored in `ThumbnailAsset` (base64), `ContentDraft`, and/or `uploads/media` / Cloudinary | **Not Configured in Code / Requires Confirmation:** Uses standard Workers AI REST endpoint; no custom retention opt-out parameters sent. |
| **Other Text / Image / Video AI Providers** (OpenAI, Anthropic, Imagen, ElevenLabs, etc.) | **Not Implemented** | None (`0` backend implementations; `ThumbnailGeneratorPanel.tsx:155` text label `"Imagen 3 / DALL-E 3"` is stale UI copy only) | None | N/A | N/A |

---

## 10. Database and Storage

### 10.1 Primary Database (`backend/prisma/schema.prisma`)
- **Provider:** PostgreSQL (Neon PostgreSQL pooled/direct connection via `DATABASE_URL`).
- **Models Inventory & Protection:**
  - **Auth & Workspace:** `User` (`passwordHash` bcrypt-10), `Workspace`, `Membership`, `Creator`, `OAuthTransaction` (SHA-256 `stateHash`), `OAuthLoginTransaction` (SHA-256 `stateHash`), `ActivityLog` (plaintext).
  - **Social Accounts & Tokens:** `SocialAccount` (`accessTokenEncrypted` & `refreshTokenEncrypted` **AES-256-GCM encrypted**; metadata/name/handle/scopes **plaintext**), `YouTubeChannel`, `SocialVideo`, `SyncJob`.
  - **Inbox & Automation:** `InboxConversation`, `InboxMessage`, `AutomationRule`, `CommentAutomationExecution` (plaintext).
  - **Onboarding & Brand:** `OnboardingPreference`, `OnboardingTopic`, `NicheBrief`, `ContentPillar`, `BrandKit` (plaintext JSON/text).
  - **Content & Assets:** `ContentDraft` (includes automation rules `__COMMENT_RULE__:` and execution logs `__COMMENT_EXEC__:` in plaintext JSON `body`), `YoutubeDraft`, `InstagramDraft`, `InstagramPromptTraining`, `ContentPackage`, `ThumbnailAsset` (may store inline base64 images).
  - **Analytics & Research:** `MetricPoint`, `BaselineReport`, `InsightRule`, `PostSnapshot`, `AnalyticsSnapshot`, `ResearchKeyword`, `CollectedContent`, `DiscoveredTrend`, `ResearchJob`.
  - **Planner & Notifications:** `ContentProject`, `ContentProjectStage`, `ProductionReminder`, `Notification`.

### 10.2 Secondary Trend Database (`backend/prisma/trending/schema.prisma`)
- **Provider:** PostgreSQL (separate Neon DB via `TRENDING_DATABASE_URL`, `TRENDING_API_DATABASE_URL`, `TRENDING_INGEST_DATABASE_URL`).
- **Models:** `TrendSource`, `WeeklyRefreshLog`, `IngestionTarget`, `ApiUsage`, `IngestionRun`, `TrendItem`, `TrendSnapshot`, `TrendKeyword`. Stores public trending videos/topics/hashtags and quota metrics (no end-user private OAuth tokens).

### 10.3 File, Cloud & Local Disk Storage
- **Cloudinary (`instagram.service.ts:99-337`, `media.routes.ts:172` — Implemented when env vars configured):**
  - Stores uploaded thumbnails/covers (`rewamp-covers`), videos/Reels (`rewamp-reels`), and automation attachments (`rewamp-resources`) as public URLs accessible by Meta Graph API.
- **Local Persistent Disk (`<cwd>/uploads/media`, `ffmpeg-media.service.ts:124`, `index.ts:104` — Implemented):**
  - Stores draft videos (`/api/media/draft-videos/`), fallback thumbnails (`/api/media/thumbnails/`), Studio packages (`/api/media/<pkgId>/`), and PDF/ZIP automation resources (`/api/media/resources/`).
  - Also stores `uploads/scheduled-reels.json` (`instagram.service.ts:931`) containing pending/completed Instagram Reel scheduling records.
- **Cloudflare R2 / AWS S3:** **Not Implemented**.
- **Logs & Backups:** Application logs go to `console.log/info/warn/error` (stdout/stderr of Node process; no dedicated file logger or external log aggregator configured in code). DB backups depend on Neon PostgreSQL managed backups (**Requires Confirmation** of Neon plan PITR/retention settings).

---

## 11. Third-Party Data Sharing

| Service | Data Shared | Purpose | Contains PII? | Necessary for Feature? | Status |
|---|---|---|---|---|---|
| **Meta Platforms** (Facebook & Instagram Graph APIs) | OAuth tokens, Page/IG IDs, uploaded videos/Reels/thumbnails/captions, comment replies, DM text & recipient IDs, hashtag search queries | Account auth/sync, publishing, analytics, Smart Inbox, Comment-to-DM | Yes (user OAuth tokens, user-authored content, commenter/recipient IDs) | Yes | **Implemented** |
| **Google LLC** (Google OAuth & YouTube Data/Analytics APIs) | OAuth tokens, video binaries, thumbnails, titles/descriptions/tags, comment replies, channel/search queries | App Sign-In, YouTube channel sync, uploads, comments, analytics | Yes (Google `sub`/email/name on sign-in; OAuth tokens; channel/comment data) | Yes | **Implemented** |
| **Google Gemini API** | User niche/persona/tagline/CTA/instructions, video titles/descriptions/tags/comments/URLs, downloaded Reel MP4s/thumbnails, user reference images, web search queries (grounding) | AI script/metadata/topic/hook/reply generation, visual prompt engineering, fact grounding | Yes (creator profile context, user face reference images if uploaded, commenter names/messages) | Yes (for AI features) | **Implemented** |
| **Cloudflare Workers AI** (`FLUX`) | Thumbnail prompts + up to 3 reference images (including creator face/reference thumbnails) | AI thumbnail background generation | Potentially (if user uploads face/likeness reference photos) | Yes (for AI image generation) | **Implemented** |
| **Cloudinary** | Uploaded video files, cover/thumbnail images, non-PDF/ZIP DM automation resources | Public HTTPS media hosting required by Meta Reels / Facebook video APIs | Potentially (user video/image likeness and uploaded attachments) | Yes (for IG/FB video/cover publishing) | **Implemented** (optional if local backend URL public) |
| **Brevo** (`api.brevo.com/v3/smtp/email`, `utils/mailer.ts`) | Recipient email, user full name, role, password reset 6-digit OTP, login timestamp (IST) & browser `User-Agent`, publishing alerts, task due reminders | Transactional account, security, and workflow emails | **Yes** (email, name, User-Agent, login time, OTP) | Yes | **Implemented** |
| **SerpAPI** (`serpapi.com`, `trends.service.ts`, `script-grounding.service.ts`) | Search keywords, region (`geo`), language (`hl`), category IDs | Google Trends discovery & news snippet fact grounding | No (unless user types PII into keyword search box) | Yes | **Implemented** |
| **Google News RSS** (`news.google.com/rss/search`, `script-grounding.service.ts:98`) | Topic/trend search query & country code | News context lookup for scripts | No (unless user puts PII in topic) | Yes | **Implemented** |
| **Apify** (`api.apify.com`, `facebook-trends.service.ts`, `instagram.connector.ts`) | Public Facebook URLs or search hashtags/keywords + result limits | Public Reels/Posts trend discovery when enabled | Public creator usernames/posts retrieved (not RewampAI user PII) | Optional (`IG/FB_TREND_PROVIDER_MODE`) | **Implemented (Optional)** |
| **LinkedIn & Buffer** | LinkedIn OAuth tokens, member profile/posts/comments | LinkedIn connect/sync/publish/reply | Yes | Yes (for LinkedIn) | **Partially Implemented** (hidden in UI) |
| **Neon** (PostgreSQL) | All database records listed in Section 10 | Primary & Trending cloud database hosting | **Yes** | Yes | **Implemented** |
| **Sentry / Mixpanel / PostHog / Google Analytics** | None | N/A | No | N/A | **Not Implemented** |

---

## 12. Cookies and Tracking

- **HTTP Cookies (`backend/src/routes/auth.routes.ts:32-39`, `accounts.routes.ts:61` — Implemented):**
  - Only **one** functional authentication cookie is set: `auth_token` (7-day expiry, `httpOnly: true`, `sameSite: 'lax'`, `path: '/'`, `secure` in production HTTPS). No advertising, analytics, or third-party tracking cookies are set.
- **Browser `localStorage` & `sessionStorage` (`frontend/src/` — Implemented):**
  - `localStorage['rewamp-auth-token']` (`lib/api.ts:10`, `providers/dashboard.tsx:83`): Stores JWT session token for `Bearer` auth and SSE (`/api/notifications/stream?token=...`). **Security note:** storing JWT in `localStorage` makes it accessible to XSS and passes it in URL query strings for SSE.
  - `localStorage['rewamp-theme']` (`providers/dashboard.tsx:37`): Theme preference (`light`/`dark`).
  - `localStorage['rewamp_discovery_country']` (`AutomationCenter.tsx:98`): Selected trend country filter.
  - `localStorage['rewamp_sidebar_collapsed']` (`QuietStudioLayout.tsx:136`): Sidebar collapsed boolean.
  - `sessionStorage['just_registered']` (`LoginPage.tsx:59`, `OnboardingPage.tsx:108`): Transient onboarding redirect flag.
- **IP Addresses, Device/Browser Info, Analytics & Error Tracking:**
  - **IP Addresses:** Not logged to DB or analytics tables (only standard transient network handling by Express / reverse proxy).
  - **Browser `User-Agent`:** Captured transiently during `POST /api/auth/login` (`auth.routes.ts:247-260`) to include in the Brevo login security notification email (not stored in DB).
  - **Frontend Analytics / Error Monitoring:** **Not Implemented** (`0` third-party tracking scripts or SDKs in `frontend/`).

---

## 13. Data Retention

| Data Category | Actual Implemented Retention in Codebase | File Evidence |
|---|---|---|
| User Accounts, Workspaces, Drafts, Projects, Analytics (`analytics_snapshots`, `MetricPoint`, `PostSnapshot`), Notifications | **Indefinite** (retained until user triggers `DELETE /api/auth/account` or individual item delete; no automatic TTL) | `schema.prisma`, `auth.routes.ts:293-306` |
| DM Automation Execution History (`CommentAutomationExecution`, `__COMMENT_EXEC__:` `ContentDraft` rows) | **Indefinite** (intentionally preserved across account disconnect/reconnect and rule deletion to prevent duplicate DMs) | `schema.prisma:485-500`, `comment-to-dm.service.ts` |
| Activity / Audit Logs (`ActivityLog`) | **Indefinite** (`userId` becomes `NULL` on user deletion via Prisma `SetNull`; log rows are not purged) | `schema.prisma:365-378` |
| OAuth States (`OAuthTransaction`, `OAuthLoginTransaction`) | **10-minute expiry** (`expiresAt`), single-use `consumedAt` (note: expired rows are checked via `expiresAt > new Date()` but no cron purges old rows) | `oauth-transaction.service.ts`, `google-auth.service.ts:6` |
| In-Memory Caches (`resetOtpStore`, `mediaCache`, `historyCache`, `FACT_CACHE`, Trends caches) | Short TTLs in RAM: OTP **10m**, Auth cache **60s**, History cache **20s**, Trends `getTrendingNow` **30m**, Keyword trends **1h**, Meta IG hashtag cache **24h** | `auth.routes.ts:442`, `auth.ts:19`, `trends.service.ts:3`, `meta-instagram-trends.service.ts:28` |
| Trending DB (`TrendItem`, `TrendSnapshot`) | **Automated Cleanup:** `ingestRunner.ts` deletes `TrendSnapshot` > **90 days** (`TRENDING_SNAPSHOT_RETENTION_DAYS`) and `TrendItem` > **30 days** (`TRENDING_ITEM_RETENTION_DAYS`). **Note:** `weeklyMaintenance.ts` separately deletes `TrendItem` > **3 days** (`TREND_DATA_RETENTION_DAYS`) on Mondays 00:00 IST | `trending/ingestRunner.ts:454-476`, `trending/weeklyMaintenance.ts:22-92` |
| Uploaded Media (Cloudinary & `uploads/media`) | **Indefinite** (no automatic TTL cleanup; draft video re-upload deletes only `previousVideoUrl` on disk in `automation-workspace.ts:1112-1127`) | `instagram.service.ts`, `media.routes.ts`, `automation-workspace.ts` |

---

## 14. Account Deletion and Data Deletion

| Action | Status | What Actually Happens in Code & Gaps |
|---|---|---|
| **User Account Deletion** (`DELETE /api/auth/account`, `auth.routes.ts:293-306`; `AccountSettingsPage.tsx:222`) | **Partially Implemented** | Requires `confirmation === 'DELETE MY ACCOUNT'`. Deletes `User` row and clears `auth_token` cookie. Prisma cascades `Workspace`, `Membership`, `Creator`, `SocialAccount` (`YouTubeChannel`, `SocialVideo`, `InboxConversation`, `InboxMessage`, `SyncJob`), `ContentDraft`, `Notification`, `OAuthTransaction`, `ContentProject` (`ContentProjectStage`, `ProductionReminder`), and sets `ActivityLog.userId = null`. **Gaps:** (1) Does **not** delete un-relationed models (`OnboardingPreference`, `OnboardingTopic`, `NicheBrief`, `BrandKit`, `MetricPoint`, `BaselineReport`, `InsightRule`, `PostSnapshot`, `AnalyticsSnapshot`, `ResearchKeyword`, `CollectedContent`, `DiscoveredTrend`, `ResearchJob`, `ContentPackage`, `ThumbnailAsset`, `YoutubeDraft`, `InstagramDraft`, `InstagramPromptTraining`, `CommentAutomationExecution`) — these remain orphaned in PostgreSQL! (2) Does **not** delete files in `uploads/media`, `uploads/scheduled-reels.json`, or Cloudinary; (3) Does **not** revoke third-party OAuth tokens; (4) Does **not** call `invalidateAuthCache(userId)`. |
| **Social Account Disconnection** (`DELETE /api/accounts/:id`, `accounts.routes.ts:334-366`; `ConnectedAccountsPage.tsx:167`) | **Partially Implemented** | Deletes `SocialAccount` row (cascading `YouTubeChannel`, `SocialVideo`, `InboxConversation`, `InboxMessage`, `SyncJob`) and logs `SOCIAL_ACCOUNT_DISCONNECTED`. **Gaps:** Does **not** call Google (`oauth2.googleapis.com/revoke`), Meta (`DELETE /me/permissions`), or LinkedIn token revocation endpoints; leaves `AnalyticsSnapshot`, `PostSnapshot`, `MetricPoint`, `CommentAutomationExecution` intact. |
| **Meta Data Deletion Callback** | **Not Implemented** | Required by Meta App Review for apps handling user data. No `/deletion` or signed_request callback exists in `meta-webhook.routes.ts` or anywhere in `backend/src`. |
| **Generated Content, Rule & Project Deletion** | **Implemented** | Endpoints exist to delete `ContentDraft`/`YoutubeDraft`/`InstagramDraft` (`DELETE /api/automation/:id`), `ThumbnailAsset` DB row (`DELETE /api/thumbnails/:id`), `AutomationRule` (`DELETE /api/inbox/automations/:id`, `/rules/:id`), `ContentProject` (`DELETE /api/calendar/projects/:id`), `Notification` (`DELETE /api/notifications/:id`), and soft-archive `NicheBrief` (`DELETE /api/niche-brief/profiles/:profileId`). |
| **Media File Deletion** (`media.routes.ts`, Cloudinary) | **Not Implemented** | No `DELETE /api/media/:id` endpoint exists; deleting a `ThumbnailAsset` (`thumbnail.routes.ts:131`) or canceling a scheduled Reel (`instagram.service.ts:961`) does not delete files from Cloudinary or `uploads/media`. |
| **Third-Party Data Separately Retained** | **Requires User/Support Action** | Published posts/videos/comments/DMs on YouTube, Facebook, Instagram, and LinkedIn, plus data already processed by Gemini, Cloudflare, Brevo, and Cloudinary, are governed by those platforms' own retention/deletion controls. |

---

## 15. Security Measures

### Implemented Protections
1. **Password Hashing (`auth.routes.ts:174, 491`, `google-auth.service.ts:47`):** `bcryptjs` with salt rounds `10`, plus `passwordPolicy` complexity check (`auth.routes.ts:12-17`).
2. **Encrypted OAuth Tokens at Rest (`utils/crypto.ts:5-33`):** AES-256-GCM with 12-byte random IV and 16-byte authentication tag, SHA-256 key derivation from `TOKEN_ENCRYPTION_KEY`/`ENCRYPTION_KEY`. Token fields are excluded from API responses (`accounts.routes.ts`, `auth.routes.ts`).
3. **CSRF Protection on OAuth (`oauth-transaction.service.ts:11-48`, `google-auth.service.ts:6-44`):** Cryptographically random 32-byte `state`, stored as SHA-256 `stateHash` in DB with 10-minute TTL and atomic single-use `updateMany({ where: { consumedAt: null } })`.
4. **Role-Based Access & Workspace Isolation (`middleware/auth.ts:85-99`):** `requireAuth` and `requireRole`; routes scope queries by `req.user.workspaceId` / `req.user.id` and `resolveMetaAccount` verifies workspace ownership.
5. **Input Validation & SSRF / Upload Checks:** Zod schemas on most endpoints (`automation-workspace.ts`, `auth.routes.ts`); `isLocalOrPrivateUrl` (`media-asset.service.ts:11-22`) blocks local/private network fetches for draft video downloads; `media.routes.ts:26-56` verifies image magic bytes and minimum dimensions (120x120, max 15 MB).
6. **CORS (`backend/src/index.ts:43-48`):** Restricted to `[FRONTEND_URL, 'http://localhost:3000', 'http://127.0.0.1:3000']` with `credentials: true`.
7. **Limited Rate Limiting:** Applied to `/api/instagram` uploads/trends (`instagram.routes.ts:17`, 30/min) and `/api/trends/*` (`trends.routes.ts:17`, 60/min).

### Security Gaps / Improvements Needed Before Production
1. **No `helmet` security headers** (`backend/package.json`, `index.ts`).
2. **No rate limiting on `/api/auth/*`** (`/login`, `/register`, `/forgot-password`, `/reset-password`), leaving OTP/password endpoints open to brute force.
3. **Unauthenticated static media serving:** `app.use('/api/media', express.static(getMediaRootDir()))` (`index.ts:104`) serves local draft videos, thumbnails, and DM automation resources publicly without authentication.
4. **Optional Webhook Signature Bypass (`meta-webhook.routes.ts:15, 31`):** `POST /` skips HMAC signature verification if `x-hub-signature-256` is omitted or secret is unset; `GET /` verifies any challenge if `META_WEBHOOK_VERIFY_TOKEN` is unset.
5. **Unvalidated Onboarding Payloads (`onboarding.routes.ts:25-118`):** Persists raw `req.body` directly into Prisma `Json` without Zod validation.
6. **Fallback Dev Secrets (`middleware/auth.ts:18`, `crypto.ts:6`):** Hardcoded dev fallbacks exist if env vars are unset in non-production (`NODE_ENV` must strictly be `'production'`).
7. **In-Memory Reset OTP (`auth.routes.ts:442`) & `localStorage` JWT (`frontend/src/lib/api.ts:10`):** OTP uses `Math.random()` in RAM; frontend stores JWT in `localStorage` and sends it in SSE URL `?token=` (`NotificationBell.tsx:108`).
8. **Hardcoded Startup Seed Accounts (`backend/src/index.ts:107-143`):** `seedDefaults()` creates `admin@rewamp.io` and `creator@rewamp.io` with static passwords on startup if missing.

---

## 16. Children's Privacy and Age Restrictions

- **Age Verification / Age Gate:** **Not Implemented.** Neither `auth.routes.ts` (`registerSchema`, L18–23), `google-auth.service.ts`, `onboarding.routes.ts`, nor `frontend/src/features/auth/` collects date of birth or restricts registration by minimum age (e.g., 13+ for COPPA/Meta, 16+, or 18+ for verifiable parental consent under **India's Digital Personal Data Protection Act, 2023 (DPDP)**).
- **YouTube `madeForKids` Flag (`automation-workspace.ts`, `google-oauth.service.ts:177`):** The YouTube upload workflow collects/transmits `selfDeclaredMadeForKids` for creator videos — this is a YouTube content-audience flag, not user age verification.
- **Requires Confirmation:** Legal/company confirmation of the minimum eligible user age (recommended: 18+ under India DPDP Act 2023 to avoid verifiable parental consent obligations, or age-gating mechanism if 13–17 is permitted).

---

## 17. Platform Compliance Requirements

| Framework / Platform | Key Requirements Mapped to Current RewampAI Codebase |
|---|---|
| **Meta Platform Terms & Developer Policies** | Requires: (1) Accurate disclosure of every FB/IG permission (`pages_show_list`, `pages_read_engagement`, `business_management`, `instagram_basic`, `instagram_content_publish`, `instagram_manage_comments`, `instagram_manage_insights`, `instagram_manage_messages`, etc.); (2) Working **Data Deletion Callback URL** (or Data Deletion Instructions URL) + status check; (3) **No unauthorized scraping** disclosures/compliance if Apify scrapers remain active in production; (4) Strict enforcement of `x-hub-signature-256` on webhooks. |
| **Google API Services User Data Policy & Limited Use** | RewampAI requests sensitive/restricted YouTube scopes (`youtube.readonly`, `youtube.force-ssl`, `youtube.upload`, `yt-analytics.readonly`). Under **Google Limited Use**, RewampAI's Privacy Policy and implementation must ensure Google user data is used **only** to provide/improve user-facing creator features, is **never sold**, is **never used for advertising**, and **prohibits transferring Google/YouTube data to third-party AI models to train generalized AI models** (must verify Gemini API paid/non-training terms and disclose Gemini transmission of video titles/URLs/comments). |
| **YouTube API Services Developer Policies** | Must link to **Google Privacy Policy** (`http://www.google.com/policies/privacy`) and **YouTube Terms of Service** (`https://www.youtube.com/t/terms`), disclose how users can revoke RewampAI's access via **Google Security Settings** (`https://security.google.com/settings/security/permissions`), and adhere to API data refresh/deletion rules (must not retain stale YouTube API data indefinitely after disconnection/revocation — currently **gap** for `AnalyticsSnapshot`/`PostSnapshot`/`MetricPoint`). |
| **India DPDP Act, 2023** | Requires: (1) Clear **itemized Notice** prior to/at consent (personal data collected + specified purpose); (2) Grievance Officer / Data Protection contact details (name & email); (3) User rights: access, correction, erasure (complete deletion), grievance redressal, and withdrawal of consent; (4) Verifiable parental consent if processing data of anyone under **18**; (5) Reasonable security safeguards & breach notification readiness. |

---

## 18. Missing Implementations and Compliance Gaps

1. **Incomplete `DELETE /api/auth/account` (Orphaned PII & Creator Data):** Must also delete un-relationed tables keyed by `userId`/`workspaceId` (`OnboardingPreference`, `OnboardingTopic`, `NicheBrief`, `BrandKit`, `MetricPoint`, `BaselineReport`, `InsightRule`, `PostSnapshot`, `AnalyticsSnapshot`, `ResearchKeyword`, `CollectedContent`, `DiscoveredTrend`, `ResearchJob`, `ContentPackage`, `ThumbnailAsset`, `YoutubeDraft`, `InstagramDraft`, `InstagramPromptTraining`, `CommentAutomationExecution`), invalidate `authCache`, remove `uploads/media` & Cloudinary assets, and revoke provider OAuth tokens.
2. **Missing Meta Data Deletion Callback:** No `POST /api/webhooks/meta/deletion` (or `/api/auth/meta/deletion`) `signed_request` handler exists.
3. **No Provider Token Revocation on Disconnect/Deletion:** Disconnecting Google, Meta, or LinkedIn deletes the local `SocialAccount` row without revoking the token on the external platform.
4. **Google Limited Use / Analytics Data Retention After Disconnect:** `AnalyticsSnapshot`, `PostSnapshot`, `MetricPoint`, and `ContentDraft` referencing YouTube video/channel IDs persist after YouTube account disconnection.
5. **No Consent UI / Privacy Policy Links on Signup & OAuth:** `RegisterPage` / `LoginPage` have no clickable Terms of Service / Privacy Policy / Google Security Settings / YouTube ToS links or affirmative consent checkbox.
6. **No Age Eligibility Gate:** No 18+ confirmation or DOB check at signup.
7. **Security Hardening Gaps:** Missing `helmet`, missing `/api/auth/*` rate limiting, public unauthenticated `/api/media`, optional webhook signature bypass, `localStorage` JWT + SSE query token, hardcoded `seedDefaults()` accounts in `index.ts`.
8. **Stale UI / Unused Feature Parity:** `ThumbnailGeneratorPanel.tsx:155` references `"Imagen 3 / DALL-E 3"` (neither is implemented); LinkedIn exists in backend/enums/onboarding options but is hidden in UI; `IG/FB_TREND_PROVIDER_MODE` should stay `meta_only` (non-scraping) for Meta compliance.

---

## 19. Information Requiring Company Confirmation

1. **Legal Entity Identity:** Registered company/business name (e.g., Rewamp Digital Pvt. Ltd. vs. sole proprietorship/brand), registered office address, and jurisdiction.
2. **Privacy & Grievance Contact:** Designated Data Protection / Grievance Officer name (required for India DPDP Act) and support/privacy email address (e.g., `privacy@...` or `support@...`).
3. **Public Website & Callback URLs:** Exact production frontend domain, backend API domain, Privacy Policy URL, Terms of Service URL, and Meta Data Deletion Status URL.
4. **Exact Meta Configuration Permissions:** Actual permissions enabled inside Meta App Dashboard for `META_CONFIG_ID` and `META_IG_CONFIG_ID`.
5. **Production Apify Usage Decision:** Confirm whether Apify public scraping (`apify~instagram-hashtag-scraper`, `apify~facebook-hashtag-scraper`, `apify~facebook-reels-scraper`) will be **disabled** (`meta_only`) in production for Meta Platform Terms compliance.
6. **AI Provider Commercial Tiers & Data Training Opt-Out:** Confirm whether **Google Gemini API** is on a paid tier (where prompts/responses are not used for model training per Google API Terms) and confirm **Cloudflare Workers AI** data retention settings.
7. **Hosting, CDN & Backup Infrastructure:** Confirm production hosting provider(s) (e.g., Vercel, Railway, Render, AWS, DigitalOcean), region of Neon PostgreSQL & Cloudinary buckets, and Neon automated backup retention period (e.g., 7–30 days PITR).
8. **Email & Subprocessor Regions:** Confirm Brevo account data residency (EU/US) and whether any additional analytics/monitoring tools (e.g., Cloudflare proxy logs, host access logs) are enabled at the infrastructure level outside application code.
9. **Minimum User Age Policy:** Confirm 18+ restriction (for India DPDP compliance) or whether under-18 creators are excluded.
10. **Retention Policy Numbers:** Confirm official retention windows for deleted accounts, backups, `ActivityLog` audit logs, and uploaded media/drafts once cleanup jobs are implemented.

---

## 20. Privacy Policy Content Requirements

To accurately reflect RewampAI and pass Meta, Google/YouTube, and India DPDP reviews, the public Privacy Policy must include:

1. **Operator Identity & Contact Details** (Company name, address, Grievance Officer name/email).
2. **Exact Categories of Data Collected** (Account registration name/email/bcrypt password or Google `sub`; Creator Onboarding & Niche Brief preferences; Connected OAuth profiles/tokens; Synced posts/videos/comments/metrics; User-uploaded videos/images/prompts; Transient `User-Agent` on login emails). *Explicitly note we do NOT collect phone numbers or payment card details directly (unless billing is added).*
3. **Platform-Specific Disclosures:**
   - **YouTube & Google:** Explicit statement referencing the **YouTube Terms of Service**, **Google Privacy Policy**, exact YouTube scopes used, **Google API Services User Data Policy (including Limited Use requirements)** affirmation, and link to Google Security Settings for revocation.
   - **Meta (Facebook & Instagram):** Disclosure of Facebook Page & Instagram Professional account data, Media/Insights, Comment management, Smart Inbox, Live DM Chatbox (transient vs. Comment-to-DM execution logs), and **Data Deletion Instructions / Callback URL**. *(Do NOT claim Instagram `business_discovery` is live unless implemented later.)*
   - **LinkedIn:** Either omit until enabled in production UI or mark as optional/beta integration.
4. **AI & Third-Party Subprocessors Disclosure:** List Google Gemini, Cloudflare Workers AI, Cloudinary, Brevo, Neon (PostgreSQL), SerpAPI (+ Apify only if enabled in production), detailing what data is shared and why.
5. **Cookies & Local Storage Disclosure:** Document essential `auth_token` HTTP-only cookie and `localStorage` functional keys (`rewamp-auth-token`, `rewamp-theme`, `rewamp_discovery_country`, `rewamp_sidebar_collapsed`), stating no ad/tracking cookies are used.
6. **Data Retention & Deletion Rights:** Document how to delete drafts/accounts, current limitations (until orphan cascade/token revocation/media purge are completed), backup retention, and DPDP rights (access, correction, erasure, consent withdrawal, grievance redressal).
7. **Security Safeguards:** Mention bcrypt password hashing, AES-256-GCM OAuth token encryption, HTTPS/TLS in transit, and workspace access controls.
8. **Age Eligibility & Policy Updates:** Minimum age statement (once confirmed) and notice mechanism for policy updates.

---

## Checklist: Missing Items Requiring Company / Engineering Action Before Verification Submission

- [ ] **Company/Legal:** Confirm legal entity name, registered address, privacy/support email, and India DPDP Grievance Officer details.
- [ ] **Company/Legal:** Confirm minimum user age policy (e.g., 18+) and add age + Privacy Policy / Terms consent checkbox to Registration & OAuth flows.
- [ ] **Engineering (Blocking for Meta Review):** Implement Meta `signed_request` Data Deletion Callback endpoint + make `x-hub-signature-256` verification mandatory on `meta-webhook.routes.ts`.
- [ ] **Engineering (Blocking for Google/Meta Verification):** Extend `DELETE /api/auth/account` to delete un-relationed user/workspace tables, clear `uploads/media` & Cloudinary assets, invalidate `authCache`, and revoke OAuth tokens on Google/Meta/LinkedIn (including on `DELETE /api/accounts/:id`).
- [ ] **Engineering (Security):** Add `helmet`, add rate limiting to `/api/auth/*`, protect or sign `/api/media` access, add Zod validation to `/api/onboarding/*`, remove/disable hardcoded `seedDefaults()` credentials in production, and verify Gemini paid non-training tier + Neon/Cloudflare/Brevo regions.
