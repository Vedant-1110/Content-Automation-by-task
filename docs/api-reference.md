# Backend API Reference

Base URL: `http://localhost:4000/api` (proxied via `/api` in Vite dev server).
Authentication: HttpOnly cookie `auth_token` (or `Authorization: Bearer <token>`).

---

## 1. Health
- `GET /api/health` — Returns `{ ok, service, youtubeApiConfigured }`.

## 2. Authentication (`/api/auth`)
- `POST /api/auth/register` — `{ name, email, password }` → creates `USER` + default `Workspace`, sets `auth_token` cookie.
- `POST /api/auth/login` — `{ email, password }` → sets `auth_token` cookie, returns `{ user }`.
- `POST /api/auth/logout` — Clears `auth_token` cookie.
- `GET /api/auth/me` — *(Auth)* Returns current `{ user }`.

## 3. Admin (`/api/admin`, requires `ADMIN` role)
- `GET /api/admin/stats` — System-wide counts & API configuration status.
- `GET /api/admin/users` — List all users.
- `POST /api/admin/users` — `{ name, email, password, role }` → create user.
- `PATCH /api/admin/users/:id/status` — `{ isActive }` → activate/deactivate user.
- `GET /api/admin/accounts` — List all connected social accounts.
- `GET /api/admin/sync-jobs` — Recent synchronization jobs.
- `GET /api/admin/logs` — Activity & audit logs.

## 4. Connected Accounts & OAuth (`/api/accounts`, requires Auth)
- `GET /api/accounts` — List workspace's connected accounts.
- `POST /api/accounts/youtube/public` — `{ channelInput }` → resolve public YouTube channel & run initial sync.
- `POST /api/accounts/:id/sync` — Trigger manual sync for account.
- `DELETE /api/accounts/:id` — Disconnect account from workspace.
- `GET /api/accounts/oauth/google/status` — Check if Google OAuth 2.0 is configured.
- `GET /api/accounts/oauth/google/url` — Generate Google OAuth 2.0 consent URL.
- `GET /api/accounts/oauth/google/callback` — Handle Google OAuth callback, store encrypted tokens, sync channel.

## 5. Smart Inbox (`/api/inbox`, requires Auth)
- `GET /api/inbox/conversations` — Query params: `accountId`, `platform`, `status`, `search`.
- `GET /api/inbox/conversations/:id/messages` — Get thread & messages (marks `UNREAD` → `READ`).
- `PATCH /api/inbox/conversations/:id/status` — `{ status: 'UNREAD'|'READ'|'PENDING'|'REPLIED'|'RESOLVED' }`.
- `POST /api/inbox/conversations/:id/reply` — `{ text }` → posts real YouTube comment reply (requires `OAUTH_AUTHORIZED`).
- `POST /api/inbox/conversations/:id/smart-replies` — `{ tone }` → returns 3 AI-drafted reply suggestions.
- `GET /api/inbox/rules` — List workspace automation rules.
- `POST /api/inbox/rules` — `{ name, keyword, replyText }` → create keyword rule.
- `DELETE /api/inbox/rules/:id` — Delete automation rule.

## 6. Workspace Modules (`/api/workspace`, requires Auth)
- `GET /api/workspace/trends/youtube` — Query params: `q`, `regionCode`, `categoryId`.
- `GET /api/workspace/trends/categories` — Query param: `regionCode`.
- `GET /api/workspace/analytics/overview` — Query param: `accountId`.
- `GET /api/workspace/studio/drafts` — List content drafts.
- `POST /api/workspace/studio/drafts` — `{ title, body, platform, socialAccountId?, scheduledFor? }`.
- `GET /api/workspace/notifications` — List user notifications.
