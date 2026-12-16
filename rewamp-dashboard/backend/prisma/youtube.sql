CREATE TABLE IF NOT EXISTS "YoutubeDraft" (
"id" TEXT PRIMARY KEY, "userId" TEXT NOT NULL, "workspaceId" TEXT NOT NULL,
"title" TEXT NOT NULL, "state" JSONB NOT NULL, "result" JSONB,
"status" TEXT NOT NULL DEFAULT 'Draft', "updatedAt" TIMESTAMP(3) NOT NULL
);
CREATE INDEX IF NOT EXISTS "YoutubeDraft_workspaceId_userId_idx" ON "YoutubeDraft"("workspaceId","userId");
