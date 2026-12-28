# UI & Page Structure

This document describes the frontend UI architecture, layout shell, design tokens, navigation, and page/route hierarchy for **RewampAI** (`rewamp-dashboard/frontend`).

---

## 1. App Shell & Layout (`QuietStudioLayout`)

Defined in `src/layouts/QuietStudioLayout.tsx` and `src/styles/index.css`.

- **Design System & Theming:**
  - Built with Tailwind CSS v4 (`@custom-variant dark (&:where(.dark, .dark *));`) and CSS custom properties (`--qs-*`, `--canvas`, `--surface`, `--accent`, etc.) supporting **Light** and **Dark** themes (`:root` and `:root[data-theme="dark"]`).
  - Typography: `Inter Variable` / `Inter`, `14px` base font size.
  - Shared UI primitives live in `src/components/ui/`: `Button`, `Controls`, `Dialog`, `EmptyState`, `ErrorState`, `Input`, `Menu`, `NicheSelector`, `PageHeader`, `ScoutingLoader`, `Select`, `Sheet`, `Skeleton`, `StatusChip`, `Tabs`, `Toast`, and `VideoAnalyticsHoverCard`.

- **Desktop / Tablet Shell (`sm:` and above):**
  - Sticky collapsible left sidebar (`232px` expanded, `64px` / `w-16` collapsed, persisted in `localStorage` under `rewamp_sidebar_collapsed`).
  - **Top Brand Row:** RewampAI logo mark + collapse/expand toggle.
  - **Primary CTA:** `+ Create` button linking to `/dashboard/create`.
  - **Primary Navigation:**
    - `Home` (`/dashboard`)
    - `Discover` (`/dashboard/trends`)
    - `Content` (`/dashboard/content`)
    - `Inbox` (`/dashboard/inbox`)
    - `Insights` (`/dashboard/insights`)
    - `Niches` (`/dashboard/settings?tab=niches`)
  - **Bottom Utilities:**
    - `Admin` (`/admin`, visible to `ADMIN` role only)
    - `Settings` (`/dashboard/settings`)
    - Theme toggle (Light / Dark)
    - Account menu (Profile Settings, Sign Out)
  - **Main Content Area:** Centered container (`max-w-[1200px]`) with responsive padding.

- **Mobile Shell (`< sm`):**
  - Fixed bottom navigation bar with 5 actions: `Home`, `Content`, centered `+` (`Create`), `Inbox`, and `More` (opens a bottom `Sheet` containing `Insights`, `Account Settings`, `Appearance` toggle, `Admin` for admins, and `Sign Out`).

---

## 2. Route & Role Architecture (`src/routes/AppRoutes.tsx`)

All feature pages are lazy-loaded with `React.lazy` and guarded by `RequireAuth` based on `session.user.role` (`ADMIN`, `APPROVER`, `STRATEGIST`, `USER`).

### Public & Entry Routes
| Route | Component | Purpose |
| :--- | :--- | :--- |
| `/login` | `LoginPage` | Sign in / registration. Redirects authenticated users by role (`ADMIN` → `/admin`, `APPROVER` → `/approvals`, new user → `/onboarding`, others → `/dashboard`). |
| `/` | Redirect | Sends authenticated users to `/admin` or `/dashboard`, otherwise `/login`. |
| `/onboarding` | `OnboardingPage` | Standalone 2-tab setup (`Preferences` in 6 steps + `Topics` in 3 steps) without the dashboard sidebar. |

---

### User / Strategist Dashboard (`/dashboard/*`)
Wrapped in `QuietStudioLayout`.

| Route | Page / Component | Structure & Tabs / Sections |
| :--- | :--- | :--- |
| `/dashboard` | `HomePage` | Welcome header + `Create` CTA, and **Latest draft** quick-resume card (or empty state). |
| `/dashboard/create` | `CreatePage` | Entry funnel: **"What do you have?"** — paste a topic/script (routes to Composer `script` section) or drag-and-drop/upload a video file (routes to Composer `video` section). |
| `/dashboard/composer`<br>`/dashboard/composer/:id` | `ComposerPage` | 6-section creation workflow with auto-save, draft hydration, mobile preview sheet, and `PublishSheet`:<br>1. **Idea** (`IdeaFinderSection`)<br>2. **Personalize** (`PersonalizeSection`)<br>3. **Script** (`ScriptSection` — duration presets capped at 15 min, language, tone, format, Copy/Shorter/Longer/Regenerate)<br>4. **Video** (`VideoSection`)<br>5. **Thumbnail** (`ThumbnailSection`)<br>6. **Post details** (`PostDetailsSection`) |
| `/dashboard/trends` | `TrendDiscoveryPage` | 5-tab trend discovery hub:<br>• **Unified Feed** (`TrendingFeedPanel` — reads `trending_db` via `/trends/feed` with filters, sorting, stale/unavailable banners, pagination)<br>• **YouTube** (live search, region, period, format)<br>• **Instagram Reels** (`TrendingReelsPanel`)<br>• **Facebook Videos** (`TrendingFacebookVideosPanel`)<br>• **Google Trends** (regional trending topics & keyword interest) |
| `/dashboard/content` | `ContentPage` | 2 tabs (`?tab=list \| calendar`):<br>• **List** — search, status filter (`DRAFT`, `SCHEDULED`, `PUBLISHING`, `PUBLISHED`, `PARTLY_PUBLISHED`, `FAILED`), platform badges, bulk scheduling, retry/duplicate/delete<br>• **Calendar** (`ProductionCalendar`) |
| `/dashboard/inbox` | `InboxPage` | 4 tabs (`?tab=needs_you \| all \| dms \| automations`):<br>• **Needs you** / **All** — conversation list + message thread + reply box<br>• **Direct Messages** (`DirectMessagesPanel`)<br>• **Automations** (`DmAutomationPage` rules + Automation History with retry) |
| `/dashboard/insights` | `InsightsPage` | 2 tabs (`?tab=performance \| strategy`):<br>• **Performance** (`PerformanceDashboard`)<br>• **Strategy** (`StrategyCenterPage`) |
| `/dashboard/settings` | `SettingsPage` | 4 tabs (`?tab=profile \| niches \| accounts \| appearance`):<br>• **Profile & preferences** (`AccountSettingsPage`)<br>• **Niches** (`NicheBriefPage`)<br>• **Connected accounts** (`ConnectedAccountsPage` — Meta/Facebook/Instagram/YouTube OAuth)<br>• **Appearance** (Light/Dark theme switch) |
| `/dashboard/instagram` | `InstagramWorkspace` | Dedicated Instagram workspace view. |
| `/dashboard/youtube/history/:contentId` | `YoutubeWorkspace` | Dedicated YouTube history workspace view for a specific `contentId`. |

#### Legacy Route Redirects
- `/dashboard/automation`, `/dashboard/studio` → `/dashboard/create`
- `/dashboard/youtube` → `/dashboard/create?platform=youtube`
- `/dashboard/facebook` → `/dashboard/create?platform=facebook`
- `/dashboard/instagram-upload` → `/dashboard/create?platform=instagram`
- `/dashboard/youtube/history`, `/dashboard/youtube/drafts` → `/dashboard/content`
- `/dashboard/calendar` → `/dashboard/content?tab=calendar`
- `/dashboard/niche-brief` → `/dashboard/settings?tab=niches`
- `/dashboard/accounts` → `/dashboard/settings?tab=accounts`
- `/dashboard/strategy` → `/dashboard/insights?tab=strategy`
- `/dashboard/analytics` → `/dashboard/insights?tab=performance`

---

### Admin & Approver Routes
Wrapped in `QuietStudioLayout`.

| Route | Role(s) | Page / Component | Purpose |
| :--- | :--- | :--- | :--- |
| `/admin`<br>`/admin/users`<br>`/admin/accounts`<br>`/admin/sync` | `ADMIN` | `AdminDashboard` | System stats, user management, connected social accounts overview, sync jobs, and trending DB refresh status (`overview`, `users`, `accounts`, `sync` tabs). |
| `/approvals/*` | `APPROVER`, `ADMIN` | `ApproverDashboard` | Content approval queue for reviewing submitted drafts and AI replies before publishing. |

---

## 3. Page Hierarchy Diagram

```
AppRoutes
├── /login (LoginPage)
├── /onboarding (OnboardingPage — Preferences | Topics)
├── /admin/* (QuietStudioLayout → AdminDashboard: overview | users | accounts | sync)
├── /approvals/* (QuietStudioLayout → ApproverDashboard)
└── /dashboard/* (QuietStudioLayout)
    ├── /dashboard (HomePage)
    ├── /dashboard/create (CreatePage)
    ├── /dashboard/composer/:id? (ComposerPage: Idea → Personalize → Script → Video → Thumbnail → Post details + PublishSheet)
    ├── /dashboard/trends (TrendDiscoveryPage: Unified Feed | YouTube | Instagram Reels | Facebook Videos | Google Trends)
    ├── /dashboard/content (ContentPage: List | Calendar)
    ├── /dashboard/inbox (InboxPage: Needs you | All | Direct Messages | Automations)
    ├── /dashboard/insights (InsightsPage: Performance | Strategy)
    ├── /dashboard/settings (SettingsPage: Profile | Niches | Connected accounts | Appearance)
    ├── /dashboard/instagram (InstagramWorkspace)
    └── /dashboard/youtube/history/:contentId (YoutubeWorkspace)
```
