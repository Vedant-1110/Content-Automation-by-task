# Apify \$5/Month Free-Tier Optimization — Implementation Report

## 1. Summary of Implemented Features
- **Centralized Apify Budget & Cache Service** (`backend/src/services/apify-budget-cache.service.ts`):
  - **24-Hour Shared PostgreSQL Cache** (`APIFY_CACHE_TTL_HOURS=24`): Reuses existing `Trending_db` (`TrendItem` & `TrendSource`) to cache Instagram and Facebook trending results by `(platform, normalizedQuery, region)` so multiple users with overlapping niches share cached results.
  - **Monthly Budget Manager**: Enforces `\$5.00` monthly allowance, `\$4.50` operational cap (`\$0.50` emergency reserve), `\$3.00` Instagram cap, and `\$1.50` Facebook cap using `Trending_db` `ApiUsage` (`YYYY-MM`).
  - **In-Flight Request Deduplication**: `runDeduplicatedApify` ensures concurrent identical requests trigger only 1 Apify Actor run.
  - **Admin Usage Stats**: `getApifyUsageStats()` exposes monthly spend, remaining budget, cache hits/misses, duplicates prevented, and 80% warning flag.
- **Frontend Optimization** (`frontend/src/features/strategy/StrategyCenterPage.tsx`):
  - Strategy Center now passes `cacheOnly=1` when loading Instagram and Facebook creators on page load, consuming **0 Apify credits** on automatic page loads.

## 2. Modified & Created Files
- **Created**: `rewamp-dashboard/backend/src/services/apify-budget-cache.service.ts`
- **Modified**: `rewamp-dashboard/backend/src/routes/instagram-workspace.ts`
- **Modified**: `rewamp-dashboard/frontend/src/features/strategy/StrategyCenterPage.tsx`

## 3. Database Schema
- **Zero new tables or destructive migrations**: Reused existing `Trending_db` models (`TrendSource`, `TrendItem`, `ApiUsage`).

## 4. Verification
- **Backend TypeScript**: `npm run typecheck` (`tsc --noEmit`) passed with exit code `0`.

## 5. Remaining Limitations
- Apify's free \$5.00/month credit covers ~25–35 uncached combined runs/month; if 25–100+ users run completely unique, uncached Instagram/Facebook searches, the `\$4.50` operational cap will block new paid runs and fall back to cached `Trending_db` records + YouTube Data API v3.
