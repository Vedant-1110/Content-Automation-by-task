# Pre-Procedure Document — Social Media Content Automation Platform

This document outlines all **prerequisites, stakeholder decisions, company-owned accounts, and environment setup** required before executing the Phase 1–4 development tasks (`D-01` to `D-06`, `C-01` to `C-08`) from the project workbook.

---

## 1. Stakeholder Decisions Required Before Coding

| # | Decision | Options | Impacted Task |
|---|----------|---------|---------------|
| 1 | **Instagram API Route** | **Route A** (Instagram Login — simpler, no FB Page needed, no hashtag search) vs. **Route B** (Facebook Login for Business — requires FB Page link, supports hashtag search & FB Pages) | `C-02`, `C-03`, `C-08` |
| 2 | **Staff Roles & Permissions** | Confirm exact permissions for `ADMIN`, `STRATEGIST`, and `APPROVER` | `D-03` |
| 3 | **Creator Tester Agreements** | Written agreement with each creator added as a Meta App Tester in Development Mode | `C-02` |
| 4 | **Creator Intake Forms** | Reuse existing Creator / Preferences / Topic forms vs. rebuild | `D-04` |
| 5 | **USP Test Timing** | Build USP text field in Phase 1 (`D-04`) and defer top-10 board test to Phase 2 (`R-01`) | `D-04` |

---

## 2. Company-Owned Accounts & Developer Portals (`P-02`)

All developer apps must be owned by **Rewamp company accounts** (never personal accounts) with at least **2 backup admins**:

1. **GitHub Organization** (`D-02`): Private repository with branch protection on `main` and CI checks.
2. **Google Cloud Console** (`C-04`):
   - Enable **YouTube Data API v3** and **YouTube Analytics API**.
   - Configure OAuth Consent Screen (`External`) with `youtube.readonly`, `yt-analytics.readonly`, and `youtube.force-ssl` (for comment replies).
   - Add Authorized Redirect URI: `http://localhost:4000/api/accounts/oauth/google/callback`.
3. **Meta for Developers** (`C-02`, `C-03`, `C-08`):
   - Create Meta App in **Development Mode** under company Business Portfolio.
   - Invite creators as **Testers** (accept via Facebook → Settings → Apps and Websites).
4. **LinkedIn Developer Portal** (`C-07`):
   - Associate app with Rewamp Company Page; request `Share on LinkedIn` (`w_member_social`) and `Sign In with LinkedIn`.

---

## 3. Environment & Security Prerequisites

- **Database**: PostgreSQL running locally (e.g., port `5433` or Docker Compose) with database `rewamp_dashboard`.
- **Secrets Management** (`backend/.env`, never committed to Git):
  - `DATABASE_URL`
  - `JWT_SECRET`
  - `ENCRYPTION_KEY` (32-byte key for AES-256-GCM token vault; back up in company password manager)
  - `YOUTUBE_API_KEY`
  - `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI`
  - `META_APP_ID`, `META_APP_SECRET` (when starting `C-02`)
- **Compliance Rules**:
  - No web scraping or storing raw social passwords.
  - Never log access tokens, refresh tokens, or API keys.

---

## 4. Recommended Execution Order

1. **Foundation (`M1`)**: `D-01` (Multi-tenant data model) → `D-02` (Repo & CI) → `D-03` (Auth & RBAC) → `D-06` (Audit log) → `D-04` (Creator profile) → `D-05` (Niche brief).
2. **Channel Connectors (`M2`)**: `C-01` (Token vault & renewal) → `C-05` (Quota & rate-limit guard) → `C-04` (YouTube) → `C-02` & `C-03` (Instagram) → `C-06` (Reconnect UI) → `C-07` (LinkedIn) → `C-08` (Facebook Pages).
