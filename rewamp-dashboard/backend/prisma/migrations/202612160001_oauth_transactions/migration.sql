ALTER TYPE "AccountStatus" ADD VALUE IF NOT EXISTS 'CONNECTED';
ALTER TYPE "AccountStatus" ADD VALUE IF NOT EXISTS 'EXPIRED';
ALTER TYPE "AccountStatus" ADD VALUE IF NOT EXISTS 'REAUTH_REQUIRED';
ALTER TYPE "AccountStatus" ADD VALUE IF NOT EXISTS 'REVOKED';

ALTER TABLE "SocialAccount"
  ADD COLUMN IF NOT EXISTS "refreshTokenExpiresAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "accountType" TEXT,
  ADD COLUMN IF NOT EXISTS "scopes" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN IF NOT EXISTS "capabilities" JSONB;

CREATE TABLE IF NOT EXISTS "OAuthTransaction" (
  "id" TEXT NOT NULL,
  "stateHash" TEXT NOT NULL,
  "provider" "Platform" NOT NULL,
  "userId" TEXT NOT NULL,
  "workspaceId" TEXT NOT NULL,
  "redirectPath" TEXT,
  "codeVerifier" TEXT,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "consumedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "OAuthTransaction_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "OAuthTransaction_stateHash_key" UNIQUE ("stateHash"),
  CONSTRAINT "OAuthTransaction_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "OAuthTransaction_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX IF NOT EXISTS "OAuthTransaction_workspaceId_provider_idx" ON "OAuthTransaction"("workspaceId", "provider");
CREATE INDEX IF NOT EXISTS "OAuthTransaction_expiresAt_idx" ON "OAuthTransaction"("expiresAt");
