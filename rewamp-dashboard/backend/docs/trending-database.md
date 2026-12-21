# Trending Database (`trending_db`) Architecture & Operations

`trending_db` is a dedicated PostgreSQL database on Neon that stores normalized cross-platform trend signals, historical snapshots, keyword time series, ingestion run logs, and API quota usage. It is completely isolated from `neondb` (users, workspaces, drafts, approvals).

---

## Architecture Diagram

```mermaid
flowchart LR
    YT["YouTube Data API v3"] --> W["Standalone Worker<br/>(trendingIngest.ts + node-cron)"]
    GT["SerpApi Google Trends"] --> W
    IG["Apify Instagram Scraper"] --> W
    FB["Apify Facebook Scraper"] --> W

    W -->|"pg_try_advisory_lock +<br/>TRENDING_INGEST_DATABASE_URL (pooled)"| TDB[("Neon: trending_db")]
    API["Express Read API<br/>(/api/trends/*, requireAuth + rateLimit)"] -->|"TRENDING_API_DATABASE_URL<br/>(read-only pooled)"| TDB
    API --> UI["React Trend Discovery<br/>(Pagination, Filters, Stale Banner)"]
    NEON[("Neon: neondb")] -.->|"Plain string keyword sync<br/>(no cross-DB FKs)"| W
```

---

## Tables

| Table | Purpose |
|---|---|
| `trend_sources` | Registered connectors (`youtube`, `google_trends`, `instagram`, `facebook`), active flag, rate limits, `daily_quota_limit`, poll intervals. |
| `ingestion_targets` | What the worker fetches per source (`region`, `category`, `query`, `target_type`, `interval_min`). Can be seeded from `neondb` `ResearchKeyword` / Niche Brief pillars using plain strings. |
| `api_usage` | Daily (`YYYY-MM-DD` UTC) API quota units and estimated cost per source. Ingestion stops when `units_used >= daily_quota_limit`. |
| `ingestion_runs` | Audit log for every connector run (`started_at`, `finished_at`, `status`, `items_fetched`, `items_inserted`, `items_updated`, `error_message`). |
| `trend_items` | Deduplicated trend items keyed by `(source_id, external_id, region)`. Stores typed metrics (`views`, `likes`, `comments`, `shares`), `trend_score`, `confidence_score`, `growth_percent`, `classification` (`new` / `rising` / `peak` / `declining`), `content_hash`, and `raw_payload`. |
| `trend_snapshots` | Time-series snapshots per `trend_item_id` so growth percentage and trajectory can be computed over time. |
| `trend_keywords` | Historical keyword interest snapshots keyed by `(source_id, keyword, region, captured_at)` so keyword history is preserved. |

### `content_hash` & Google "Trending Now" Rule
- **`content_hash`**: SHA-256 hash of `title|description|url|thumbnailUrl|authorName`. On re-fetch, metadata columns are only rewritten if `content_hash` changed.
- **Google "Trending Now"**: Stored in `trend_items` (`platform = 'GOOGLE_TRENDS'`, `kind = 'query'`) for unified feed filtering **and** recorded in `trend_keywords` (`is_rising = true`) for keyword history.

---

## Scoring & First-Fetch Behaviour
- **`trendScore` (0–100)**: Log-scaled engagement + search volume score.
- **`confidenceScore` (0–100)**: Completeness of metrics + historical snapshot backing.
- **First fetch (no previous snapshot)**: `growthPercent = 0`, `classification = 'new'`.
- **Subsequent fetches**: `growthPercent = ((trendScore - prevScore) / max(1, prevScore)) * 100`:
  - `>= 15%` → `rising`
  - `<= -10%` → `declining`
  - otherwise → `peak`

---

## Security & Neon Roles

Create two dedicated roles inside `trending_db` (run via Neon SQL Editor on `trending_db`):

```sql
-- 1. Ingestion role (read/write on trending_db only)
CREATE ROLE trending_ingest_role WITH LOGIN PASSWORD 'REPLACE_WITH_STRONG_PASSWORD';
GRANT CONNECT ON DATABASE trending_db TO trending_ingest_role;
GRANT USAGE ON SCHEMA public TO trending_ingest_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO trending_ingest_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO trending_ingest_role;

-- 2. API role (read-only on trending_db)
CREATE ROLE trending_api_role WITH LOGIN PASSWORD 'REPLACE_WITH_STRONG_PASSWORD';
GRANT CONNECT ON DATABASE trending_db TO trending_api_role;
GRANT USAGE ON SCHEMA public TO trending_api_role;
GRANT SELECT ON ALL TABLES IN SCHEMA public TO trending_api_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT ON TABLES TO trending_api_role;
```

### Pooled vs Direct Connection Strings
- **`TRENDING_DATABASE_URL`** / **`TRENDING_API_DATABASE_URL`** / **`TRENDING_INGEST_DATABASE_URL`**: Use Neon's **pooled (`-pooler`)** host with `?sslmode=require` for API & worker runtime.
- **`TRENDING_DIRECT_URL`**: Use Neon's **direct (non-pooler)** host with `?sslmode=require` for Prisma migrations (`prisma migrate deploy`).

---

## Running Migrations, Seed & Worker Deployment

```powershell
cd rewamp-dashboard/backend
npm run trending:generate
npm run trending:migrate:deploy
npm run trending:seed
```

### Deploying the Ingestion Worker
`src/workers/trendingIngest.ts` is a **standalone always-on process** (not started inside `src/index.ts`).
- One-off run: `npm run trending:ingest -- --once`
- Always-on scheduled worker (`node-cron`): `npm run trending:ingest` (deploy as a Render Background Worker, Railway Worker service, or PM2/systemd process).
- Concurrency: `pg_try_advisory_lock` per source prevents overlapping runs across instances.

---

## Retention & Neon Storage Limits
Neon's free tier provides **0.5 GB** of storage. To stay comfortably within limits:
- `TRENDING_SNAPSHOT_RETENTION_DAYS=90` (deletes `trend_snapshots` older than 90 days)
- `TRENDING_ITEM_RETENTION_DAYS=30` (deletes `trend_items` not seen for 30 days)
- `TRENDING_STALE_HOURS=6` (flags stored data as stale in the UI after 6 hours)

---

## Per-Source Terms of Use & Caching Notes
- **YouTube Data API v3**: YouTube API Terms limit caching/storing API data to 30 days; our 30-day `TrendItem` retention satisfies this.
- **SerpApi / Google Trends**: Public Google Trends data subject to SerpApi plan rate limits and monthly search credits (`SERPAPI_DAILY_QUOTA_LIMIT`).
- **Meta / Instagram & Facebook (Apify)**: Only public hashtag/Page posts returned via Apify actors are stored; never ingest private user data or bypass Meta access controls.

---

## Adding a New Source
1. Implement `TrendConnector` (`{ sourceKey, fetch(target) }`) in `backend/src/trending/connectors/<source>.connector.ts`.
2. Register it in `CONNECTORS` in `backend/src/workers/trendingIngest.ts`.
3. Add a row to `trend_sources` (via `prisma/trending/seed.ts` or SQL) — **no schema migration required**.
