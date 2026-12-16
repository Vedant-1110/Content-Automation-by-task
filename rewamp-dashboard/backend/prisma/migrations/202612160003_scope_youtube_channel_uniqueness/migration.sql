DROP INDEX IF EXISTS "YouTubeChannel_channelId_key";
CREATE UNIQUE INDEX IF NOT EXISTS "YouTubeChannel_socialAccountId_channelId_key" ON "YouTubeChannel"("socialAccountId", "channelId");
