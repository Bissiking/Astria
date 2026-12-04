ALTER TABLE "Request" ADD COLUMN "attemptNumber" INTEGER NOT NULL DEFAULT 0;
DROP INDEX "Request_mediaType_tmdbId_userId_scopeKey_key";
CREATE UNIQUE INDEX "Request_scope_attempt_key" ON "Request"("mediaType", "tmdbId", "userId", "scopeKey", "attemptNumber");
