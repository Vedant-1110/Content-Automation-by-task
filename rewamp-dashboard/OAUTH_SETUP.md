# OAuth setup

The dashboard uses one company-managed OAuth application per provider. A user clicks Connect, authenticates on the provider, and the backend stores only encrypted OAuth tokens. OAuth state is stored server-side as a short-lived, single-use transaction; the callback never trusts a user ID from the browser.

## Local setup

1. Copy `backend/.env.example` to `backend/.env`.
2. Set `DATABASE_URL`, `JWT_SECRET`, and a random `TOKEN_ENCRYPTION_KEY`.
3. Run the migration from `backend/prisma/migrations/202612160001_oauth_transactions/migration.sql` (or `npx prisma migrate deploy` after configuring Prisma migrations).
4. Start the API from `backend` and the Vite frontend from `frontend`.

Local callback URLs:

- Google/YouTube: `http://localhost:4000/api/accounts/oauth/google/callback`
- Meta/Facebook: `http://localhost:4000/api/accounts/oauth/facebook/callback`
- Meta/Instagram Login: `http://localhost:4000/api/accounts/oauth/instagram/callback`
- LinkedIn: `http://localhost:4000/api/accounts/oauth/linkedin/callback`

## Provider configuration

- Google Cloud: create a Web application OAuth client, add the Google callback, enable YouTube Data API v3, and request the least YouTube scopes required. Offline access is enabled for scheduled publishing and refresh. See [Google web-server OAuth](https://developers.google.com/identity/protocols/oauth2/web-server) and [YouTube authorization](https://developers.google.com/youtube/data/guides/authentication).
- Meta: create a company app, add Facebook Login and the Instagram product, add the two Meta callbacks, and submit required Page/Instagram permissions for App Review. Facebook connects managed Pages; personal-profile publishing is not assumed. Instagram Login requires an eligible professional account. See [Meta Graph API](https://developers.facebook.com/docs/graph-api/overview) and [Instagram Login](https://developers.facebook.com/docs/instagram/platform/instagram-api/changelog/).
- LinkedIn: create a 3-legged OAuth app, add the callback, and request only permissions enabled for the app. Organisation publishing and advanced analytics require additional LinkedIn products/approval. See [LinkedIn authorization code flow](https://learn.microsoft.com/en-us/linkedin/shared/authentication/authorization-code-flow).

## Environment variables

Provider secrets belong only in `backend/.env` or a production secret manager. Never put them in frontend environment variables. The relevant variables are `GOOGLE_CLIENT_ID/SECRET/REDIRECT_URI`, `FACEBOOK_APP_ID/SECRET/REDIRECT_URI`, `INSTAGRAM_APP_ID/SECRET/REDIRECT_URI`, `LINKEDIN_CLIENT_ID/SECRET/REDIRECT_URI`, and `TOKEN_ENCRYPTION_KEY`. `YOUTUBE_API_KEY` remains optional public-data access and is separate from private channel OAuth.

## Security and limitations

Tokens are encrypted with authenticated AES-256-GCM before persistence and are removed from account API responses. Ownership is checked by workspace on list, detail, sync, reconnect, refresh, publish, and disconnect operations. OAuth transactions expire after ten minutes and can be consumed once.

Meta and LinkedIn permissions are subject to App Review and account eligibility. Provider APIs may not issue refresh tokens or support every requested capability. The UI must surface those capability limitations instead of treating unavailable metrics or messaging as zero/supported.

## Production checklist

- Use HTTPS callback URLs and a production `FRONTEND_URL`.
- Store secrets in a managed secret store and rotate encryption keys with a migration plan.
- Complete provider App Review/business verification and configure test users.
- Configure rate limiting, webhook signature verification, background token refresh, and alerting in the deployment environment.
- Test duplicate callbacks, cancelled consent, revoked permissions, and cross-workspace access before release.
