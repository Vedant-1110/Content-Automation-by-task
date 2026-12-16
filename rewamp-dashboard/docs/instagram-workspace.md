# Instagram Automation (+ 1-Click Facebook Cross-Post)

Open `http://localhost:3000/dashboard/instagram` after signing in.

## Workflow

1. **Discover Top 10 Reels & Videos**: Search by niche chip, custom `#hashtag`, or trained search keywords. Toggle `Top Media` / `Recent Media` and pick **1 to 3 reference reels/videos** (or add custom Reel URLs/notes).
2. **Script Studio**: Generate an AI script synthesizing your 1–3 selected reels, refine with `Shorten` / `Expand` / `Change tone`, or **upload your own script** (`.txt`, `.md`, `.srt`).
3. **Cover & Thumbnail Studio**: Generate 3 AI cover concepts (`9:16` Reel Cover, `1:1` Square, or `16:9` Facebook/Video), **paste your own custom thumbnail prompt**, and save prompts + search keywords to **train the search engine & prompt library**. Edit layers, fonts, brand kit colors, and contrast in the live canvas editor.
4. **Video & AI Captions**: Upload a video from your computer (up to 70 MB via Cloudinary) or paste a public video URL, and generate AI hook titles, Instagram caption, Facebook cross-post caption, hashtags, search keywords, alt text, first comment, and audio tips.
5. **Schedule & Publish (+ 1-Click Facebook)**: Publish immediately or schedule for a future local date/time. Enable **1-Click Cross-Post to Facebook Page** to publish the same video to Facebook in the same click, or use **1-Click Upload to Facebook Only**.
6. **Reels, Stats & Comments**: View published Reels/Videos with live **Views/Plays, Likes, and Comments**, post new comments (including your AI first comment), reply to viewer comments with AI reply suggestions, manage the Scheduled Reels Queue, and reopen saved drafts from Content History.

## Database setup

Run once from `backend/` (with `backend/.env` configured):

```powershell
npx prisma generate
npx prisma db execute --schema prisma/schema.prisma --file prisma/instagram.sql
```

This creates `InstagramDraft` and `InstagramPromptTraining` without resetting existing tables.

## Verification

From `backend/`:

```powershell
npm run typecheck
npm run build
node --test instagram.test.cjs
node --test youtube.test.cjs
```

From `frontend/`:

```powershell
npm run build
npx eslint src/features/instagram
```
