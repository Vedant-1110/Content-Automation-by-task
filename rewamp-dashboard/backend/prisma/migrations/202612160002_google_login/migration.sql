ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "googleSubject" TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS "User_googleSubject_key" ON "User"("googleSubject");

CREATE TABLE IF NOT EXISTS "OAuthLoginTransaction" (
  "id" TEXT NOT NULL,
  "stateHash" TEXT NOT NULL,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "consumedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "OAuthLoginTransaction_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "OAuthLoginTransaction_stateHash_key" UNIQUE ("stateHash")
);
CREATE INDEX IF NOT EXISTS "OAuthLoginTransaction_expiresAt_idx" ON "OAuthLoginTransaction"("expiresAt");
