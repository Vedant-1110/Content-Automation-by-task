# Crevo API, Third-Party Service, and Legal Compliance Audit

**Audit Date:** December 31, 2026  
**Scope:** Full-stack codebase (`rewamp-dashboard/frontend`, `rewamp-dashboard/backend`), environment configuration (`.env.example`), Prisma schemas, OAuth/API integrations, and legal documents (`Crevo_Privacy_Policy.docx`, `Crevo_Terms_of_Service.docx`, `Crevo_Data_Deletion.docx`, and public pages `/privacy-policy`, `/terms`, `/data-deletion`).

---

## A. Executive Summary

- **Total external integrations discovered:** 15
- **Total active integrations:** 12 (Google OAuth, YouTube Data API v3, YouTube Analytics API, Facebook Graph API / Meta OAuth, Instagram Graph API, Google Gemini API, Cloudflare Workers AI, SerpAPI, Cloudinary, Brevo, Neon PostgreSQL, Vercel/Render hosting)
- **Total optional or fallback integrations:** 0
- **Total inactive / dormant integrations:** 3 (Buffer, Apify, LinkedIn OAuth 2.0 — code exists in `backend/src` but is not used in production, not required for startup, and not active)
- **Integrations adequately disclosed:** 12 (all 12 active integration groups are now disclosed, including `SerpAPI`, `Vercel`, and `Render` in Privacy Policy Section 5)
- **Integrations partially disclosed:** 0
- **Integrations not explicitly disclosed:** 0

### Compliance Findings Status
1. **FIXED — Privacy Policy Disclosures (`SerpAPI`, `Vercel`, `Render`):** Added to `PrivacyPolicyPage.tsx` Section 5.
2. **IMPLEMENTED — YouTube 30-Day Data Retention & Cleanup (`compliance-cleanup.service.ts`):** `runYouTubeRetentionSweep()` runs on startup and daily at `03:00 UTC` via `node-cron` to purge stale YouTube `SocialVideo` records (>30 days) and mark unrefreshed OAuth YouTube accounts as `EXPIRED`.
3. **IMPLEMENTED — Upstream OAuth Token Revocation & Cloudinary Cleanup (`compliance-cleanup.service.ts`, `accounts.routes.ts`, `auth.routes.ts`):** `DELETE /api/accounts/:id` and `DELETE /api/auth/account` perform best-effort upstream OAuth revocation (Google/YouTube & Meta) and delete unreferenced Cloudinary `ThumbnailAsset`s.
4. **PARTIAL — External Google Revocation & Meta Callback:** External revocations via Google Security Settings rely on the 30-day sweep; no automated Meta `signed_request` Data Deletion Callback endpoint is implemented (email-based deletion is live).

---

## B. API Disclosure Matrix

| API / Provider | Usage Status | Purpose | Data Processed | Privacy Policy Coverage | Terms Coverage | Data Deletion Coverage | Risk Level | Required Action |
|---|---|---|---|---|---|---|---|---|
| **Google OAuth** | Active | User sign-in & account authorization | Name, email, Google account ID | Disclosed (Sec. 4) | Disclosed (Sec. 3) | Disclosed | LOW | None |
| **YouTube Data API v3** | Active | Channel sync, trend discovery, video upload, comments | Channel ID, video metadata, comments, OAuth tokens | Disclosed (Sec. 4, 6, 7) | Disclosed (Sec. 3) | Disclosed (7d/30d) | HIGH | Implement automated 30d refresh/purge job & upstream token revocation |
| **YouTube Analytics API** | Active | Channel & video analytics | Views, watch time, engagement metrics | Covered under Sec. 4 | Covered under Sec. 3 | Covered under Sec. 7 | MEDIUM | Verify 30-day recheck automation |
| **Facebook Graph API & Meta OAuth** | Active | Page connection, publishing, comments, DMs, insights | Page ID, posts, comments, DMs, insights, tokens | Disclosed (Sec. 3) | Disclosed (Sec. 3, 6) | Disclosed (email) | MEDIUM | Optionally add Meta Data Deletion Callback endpoint |
| **Instagram Graph API** | Active | Professional account connection, Reels, comments, insights | IG ID, media, comments, insights, tokens | Disclosed (Sec. 3) | Disclosed (Sec. 3, 6) | Disclosed (email) | MEDIUM | Same as Facebook Graph API |
| **Google Gemini API** | Active | Script generation, reference analysis, Smart Inbox replies | Prompts, niche briefs, comments, DMs, video metadata | Disclosed (Sec. 5) | Disclosed (Sec. 5) | Covered | LOW | Ensure no unauthorized training on restricted platform data |
| **Cloudflare Workers AI** | Active | AI thumbnail background generation (`FLUX.1 schnell` / `flux-2-dev`) | Image generation prompts | Disclosed (Sec. 5) | Disclosed (Sec. 5) | N/A (stateless) | LOW | None |
| **Cloudinary** | Active | Media & thumbnail storage/delivery | Uploaded images, videos, thumbnails | Disclosed (Sec. 5) | Disclosed (Sec. 4) | Partial | MEDIUM | Add Cloudinary asset cleanup on account/media deletion |
| **Brevo** | Active | Transactional emails & password recovery | User email, name, reset codes | Disclosed (Sec. 5) | Covered | Covered | LOW | None |
| **Neon PostgreSQL** | Active | Primary & trending database hosting | User accounts, tokens, content, analytics, trends | Disclosed (Sec. 5) | Covered | Covered | LOW | None |
| **Vercel / Render** | Active | Frontend (Vercel) & Backend (Render) hosting | HTTP logs, IP addresses, session traffic | Disclosed (Sec. 5) | Covered | Covered | LOW | None |
| **SerpAPI** | Active | Trend discovery (`trends.service.ts`, `googleTrends.connector.ts`) & script grounding (`script-grounding.service.ts`) | Topic-related search queries & regional parameters | Disclosed (Sec. 5) | Not named | N/A | LOW | None |
| **Apify** | Inactive / Dormant | Not used in production | None | N/A | N/A | N/A | LOW | No disclosure needed while inactive |
| **Buffer** | Inactive / Dormant | Not used in production | None | N/A | N/A | N/A | LOW | No disclosure needed while inactive |
| **LinkedIn OAuth 2.0** | Inactive / Dormant | Not used in production | None | N/A | N/A | N/A | LOW | No disclosure needed while inactive |

---

## C. Missing Disclosures

**None.** All 12 active integration groups—including `SerpAPI`, `Vercel`, and `Render`—are now explicitly disclosed in `PrivacyPolicyPage.tsx` Section 5. (`Buffer`, `Apify`, and `LinkedIn OAuth 2.0` remain inactive/dormant in production and do not require disclosure.)

---

## D. Implementation Gaps

1. **External Google Revocation Listener:** In-app disconnection (`DELETE /api/accounts/:id`) and account deletion (`DELETE /api/auth/account`) now revoke upstream OAuth tokens and delete local data, and `runYouTubeRetentionSweep()` purges stale YouTube `SocialVideo` records (>30 days). External revocations via Google Security Settings rely on the 30-day sweep rather than a real-time webhook.
2. **Meta Data Deletion Callback:** Email-based deletion (`info@rewampdigital.com`) is live on `/data-deletion`; an automated Meta `signed_request` callback endpoint is not implemented.

---

## E. Priority Classification

- **CRITICAL:** None.
- **HIGH:** None remaining for legal disclosures. (Ensure `Crevo_Privacy_Policy.docx` is synced with the updated `PrivacyPolicyPage.tsx` Section 5 text.)
- **MEDIUM:** Optionally add a Meta `signed_request` Data Deletion Callback endpoint.
- **LOW:** None.

---

## F. Recommended Legal Updates

- `PrivacyPolicyPage.tsx` Section 5 has been updated with `SerpAPI`, `Vercel`, and `Render`. Sync those three bullets into `Crevo_Privacy_Policy.docx` Section 5 if distributing the `.docx` externally.
- **No changes required** to `Crevo_Terms_of_Service.docx` or `Crevo_Data_Deletion.docx`.

---

## G. Final Review Readiness

| Assessment Area | Status | Supporting Evidence |
|---|---|---|
| **Meta App Review** | **PASS (with note)** | Public `/privacy-policy`, `/terms`, and `/data-deletion` pages match DOCX verbatim; `social media content 1` app name and Meta Platform Data disclosures are present. Email-based deletion is live. |
| **Google OAuth Verification** | **PASS** | Public `/privacy-policy` includes Google API Services User Data Policy & Limited Use disclosure; `google-auth.service.ts` requests `openid`, `email`, `profile`; `google-oauth.service.ts` requests `youtube.readonly`, `youtube.force-ssl`, `youtube.upload`. |
| **YouTube API Compliance** | **PASS (with note)** | Legal disclosures, `YouTube Terms of Service` links, upstream token revocation, and 30-day retention sweep (`compliance-cleanup.service.ts`) are implemented. |
| **General Privacy & Data Handling** | **PASS** | `httpOnly` `auth_token` cookie, `bcryptjs` password hashing, `USER`/`ADMIN` RBAC isolation, no tracking cookies, and all 12 active integration groups disclosed in Section 5. |
| **Production Deployment Readiness** | **PASS (with note)** | Frontend and backend TypeScript builds pass; ensure `vercel.json` SPA rewrites are active so direct navigation/refresh on `/privacy-policy`, `/terms`, and `/data-deletion` never 404s. |
