# YouTube Automation

Open http://localhost:3000/dashboard/youtube after signing in. Use **Content History** to reopen a project. Choose **New video** to start a separate project. The final design remains editable. Check your layers and the small preview before publishing.

## Local development

Run in two PowerShell windows from the Documents checkout.

```powershell
Set-Location 'C:\Users\Asus\OneDrive\Documents\ChatGPT\Social Media\rewamp-dashboard\rewamp-dashboard\backend'
npm run dev
```

```powershell
Set-Location 'C:\Users\Asus\OneDrive\Documents\ChatGPT\Social Media\rewamp-dashboard\rewamp-dashboard\frontend'
npm run dev
```

The frontend proxies /api to port 4000. Keep the Desktop copy stopped. Existing installations can use the current node_modules. For a clean checkout run npm ci in each service first.

## Configuration and schema

Use backend/.env. Keep DATABASE_URL, JWT_SECRET and ENCRYPTION_KEY consistent with the existing installation. PORT defaults to 4000 and FRONTEND_URL defaults to http://localhost:3000. Use YOUTUBE_API_KEY for discovery, GEMINI_API_KEY for writing and concept design, CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN for FLUX, and GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET and GOOGLE_REDIRECT_URI for OAuth. Connected channels require youtube.upload authorization. No new paid package or application dependency was added.

The configured Neon database already has the new table. For another existing deployment, stop the backend before generating Prisma to avoid Windows engine locks. From backend run the following once.

```powershell
npx prisma generate
npx prisma db execute --schema prisma/schema.prisma --file prisma/youtube.sql
```

The SQL creates YoutubeDraft and a workspace/user index. It does not reset the database. Each row holds the draft JSON, including base64 image assets, plus server-managed upload status and provider result. The existing ContentPackage workflow remains available separately. Existing packages are not imported. Draft writes replace the full state, so avoid concurrent edits across tabs. Large images and duplicated variants increase storage and autosave traffic. Local video files must be reselected.

## Verification

From backend run npm run typecheck, npm run build and node --test youtube.test.cjs. The tests exercise mocked Google video and thumbnail calls, a rejected thumbnail, an omitted thumbnail, mock AI responses through the real FFmpeg binary, and template fallback. From frontend run npm run build and npx eslint src/features/youtube.

Live read-only YouTube discovery, Gemini script and SEO generation, three Gemini/FLUX concepts through FFmpeg, and a rolled-back Prisma save/read transaction succeeded. Chrome testing used mock session, channel, creative, draft and upload responses. Checks covered six steps, light/dark switching, 1440/820/375 px widths, editing, drag, undo/redo, duplication, uploaded image layers, downloads, approval dismissal and acceptance, and draft reopening. No real YouTube upload or schedule was requested.

## Publishing limits

The direct upload uses the existing 70 MB file ceiling. Progress tracks transfer to Express. Cancellation cannot retract an already accepted video. Confirm the channel in YouTube Studio after a lost connection before retrying. An interrupted server can leave a draft in Uploading. Scheduled status reflects the request and does not poll for final publication. Shorts detection uses video dimensions and duration when available. Review the Shorts checkbox before approval. The pinned comment is a suggestion for manual use.

Text fitting uses the browser's installed fonts. Manually positioned layers can overlap. Preview sizes, contrast samples, speaking time, thumbnail checks and trend scores are estimates. FLUX receives instructions to avoid lettering, but there is no OCR verification. Review subject accuracy, chapter timing and image content before approval.

