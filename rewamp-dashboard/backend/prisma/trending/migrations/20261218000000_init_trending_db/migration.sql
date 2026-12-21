-- CreateEnum
CREATE TYPE "RunStatus" AS ENUM ('RUNNING', 'SUCCEEDED', 'PARTIAL', 'FAILED');

-- CreateEnum
CREATE TYPE "TrendClassification" AS ENUM ('new', 'rising', 'peak', 'declining');

-- CreateTable
CREATE TABLE "trend_sources" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "rate_limit_per_min" INTEGER NOT NULL DEFAULT 60,
    "daily_quota_limit" INTEGER,
    "poll_interval_min" INTEGER NOT NULL DEFAULT 60,
    "last_run_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "trend_sources_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ingestion_targets" (
    "id" TEXT NOT NULL,
    "source_id" TEXT NOT NULL,
    "region" TEXT NOT NULL DEFAULT 'IN',
    "category" TEXT,
    "query" TEXT NOT NULL DEFAULT '',
    "target_type" TEXT NOT NULL DEFAULT 'region',
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "interval_min" INTEGER NOT NULL DEFAULT 60,
    "last_fetched_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ingestion_targets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "api_usage" (
    "id" TEXT NOT NULL,
    "source_id" TEXT NOT NULL,
    "date" TEXT NOT NULL,
    "units_used" INTEGER NOT NULL DEFAULT 0,
    "cost_estimate" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "api_usage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ingestion_runs" (
    "id" TEXT NOT NULL,
    "source_id" TEXT NOT NULL,
    "started_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finished_at" TIMESTAMP(3),
    "status" "RunStatus" NOT NULL DEFAULT 'RUNNING',
    "items_fetched" INTEGER NOT NULL DEFAULT 0,
    "items_inserted" INTEGER NOT NULL DEFAULT 0,
    "items_updated" INTEGER NOT NULL DEFAULT 0,
    "error_message" TEXT,
    "params" JSONB NOT NULL DEFAULT '{}',

    CONSTRAINT "ingestion_runs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "trend_items" (
    "id" TEXT NOT NULL,
    "source_id" TEXT NOT NULL,
    "external_id" TEXT NOT NULL,
    "platform" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "url" TEXT NOT NULL,
    "thumbnail_url" TEXT,
    "author_name" TEXT,
    "author_id" TEXT,
    "region" TEXT NOT NULL DEFAULT 'IN',
    "language" TEXT,
    "category" TEXT,
    "hashtags" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "keywords" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "metrics" JSONB NOT NULL DEFAULT '{}',
    "views" BIGINT NOT NULL DEFAULT 0,
    "likes" BIGINT NOT NULL DEFAULT 0,
    "comments" BIGINT NOT NULL DEFAULT 0,
    "shares" BIGINT NOT NULL DEFAULT 0,
    "trend_score" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "confidence_score" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "growth_percent" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "classification" "TrendClassification" NOT NULL DEFAULT 'new',
    "published_at" TIMESTAMP(3),
    "first_seen_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_seen_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "raw_payload" JSONB NOT NULL DEFAULT '{}',
    "content_hash" TEXT NOT NULL,

    CONSTRAINT "trend_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "trend_snapshots" (
    "id" TEXT NOT NULL,
    "trend_item_id" TEXT NOT NULL,
    "captured_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "rank" INTEGER,
    "views" BIGINT NOT NULL DEFAULT 0,
    "likes" BIGINT NOT NULL DEFAULT 0,
    "comments" BIGINT NOT NULL DEFAULT 0,
    "shares" BIGINT NOT NULL DEFAULT 0,
    "score" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "growth_percent" DOUBLE PRECISION NOT NULL DEFAULT 0,

    CONSTRAINT "trend_snapshots_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "trend_keywords" (
    "id" TEXT NOT NULL,
    "source_id" TEXT NOT NULL,
    "keyword" TEXT NOT NULL,
    "region" TEXT NOT NULL DEFAULT 'IN',
    "captured_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "interest_score" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "interest_over_time" JSONB NOT NULL DEFAULT '[]',
    "related_queries" JSONB NOT NULL DEFAULT '[]',
    "is_rising" BOOLEAN NOT NULL DEFAULT false,
    "raw_payload" JSONB NOT NULL DEFAULT '{}',

    CONSTRAINT "trend_keywords_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "trend_sources_key_key" ON "trend_sources"("key");

-- CreateIndex
CREATE INDEX "ingestion_targets_source_id_is_active_idx" ON "ingestion_targets"("source_id", "is_active");

-- CreateIndex
CREATE UNIQUE INDEX "ingestion_targets_source_id_region_target_type_query_key" ON "ingestion_targets"("source_id", "region", "target_type", "query");

-- CreateIndex
CREATE INDEX "api_usage_date_idx" ON "api_usage"("date");

-- CreateIndex
CREATE UNIQUE INDEX "api_usage_source_id_date_key" ON "api_usage"("source_id", "date");

-- CreateIndex
CREATE INDEX "ingestion_runs_source_id_started_at_idx" ON "ingestion_runs"("source_id", "started_at" DESC);

-- CreateIndex
CREATE INDEX "ingestion_runs_status_idx" ON "ingestion_runs"("status");

-- CreateIndex
CREATE INDEX "trend_items_source_id_region_last_seen_at_idx" ON "trend_items"("source_id", "region", "last_seen_at" DESC);

-- CreateIndex
CREATE INDEX "trend_items_platform_category_idx" ON "trend_items"("platform", "category");

-- CreateIndex
CREATE INDEX "trend_items_trend_score_idx" ON "trend_items"("trend_score" DESC);

-- CreateIndex
CREATE INDEX "trend_items_growth_percent_idx" ON "trend_items"("growth_percent" DESC);

-- CreateIndex
CREATE INDEX "trend_items_hashtags_idx" ON "trend_items" USING GIN ("hashtags");

-- CreateIndex
CREATE INDEX "trend_items_keywords_idx" ON "trend_items" USING GIN ("keywords");

-- CreateIndex
CREATE UNIQUE INDEX "trend_items_source_id_external_id_region_key" ON "trend_items"("source_id", "external_id", "region");

-- CreateIndex
CREATE INDEX "trend_snapshots_trend_item_id_captured_at_idx" ON "trend_snapshots"("trend_item_id", "captured_at" DESC);

-- CreateIndex
CREATE INDEX "trend_snapshots_captured_at_idx" ON "trend_snapshots"("captured_at");

-- CreateIndex
CREATE INDEX "trend_keywords_source_id_keyword_region_captured_at_idx" ON "trend_keywords"("source_id", "keyword", "region", "captured_at" DESC);

-- CreateIndex
CREATE INDEX "trend_keywords_region_captured_at_idx" ON "trend_keywords"("region", "captured_at" DESC);

-- CreateIndex
CREATE INDEX "trend_keywords_interest_score_idx" ON "trend_keywords"("interest_score" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "trend_keywords_source_id_keyword_region_captured_at_key" ON "trend_keywords"("source_id", "keyword", "region", "captured_at");

-- AddForeignKey
ALTER TABLE "ingestion_targets" ADD CONSTRAINT "ingestion_targets_source_id_fkey" FOREIGN KEY ("source_id") REFERENCES "trend_sources"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "api_usage" ADD CONSTRAINT "api_usage_source_id_fkey" FOREIGN KEY ("source_id") REFERENCES "trend_sources"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ingestion_runs" ADD CONSTRAINT "ingestion_runs_source_id_fkey" FOREIGN KEY ("source_id") REFERENCES "trend_sources"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "trend_items" ADD CONSTRAINT "trend_items_source_id_fkey" FOREIGN KEY ("source_id") REFERENCES "trend_sources"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "trend_snapshots" ADD CONSTRAINT "trend_snapshots_trend_item_id_fkey" FOREIGN KEY ("trend_item_id") REFERENCES "trend_items"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "trend_keywords" ADD CONSTRAINT "trend_keywords_source_id_fkey" FOREIGN KEY ("source_id") REFERENCES "trend_sources"("id") ON DELETE CASCADE ON UPDATE CASCADE;
