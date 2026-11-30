-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "IntegrationKind" ADD VALUE 'ROMM';
ALTER TYPE "IntegrationKind" ADD VALUE 'FILEBROWSER';

-- DropIndex
DROP INDEX "Request_mediaType_tmdbId_userId_key";

-- AlterTable
ALTER TABLE "Request" ADD COLUMN     "priority" INTEGER NOT NULL DEFAULT 100,
ADD COLUMN     "scopeKey" TEXT NOT NULL DEFAULT 'all';

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "isVip" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "jellyfinUserId" TEXT,
ADD COLUMN     "queueLastPromotedAt" TIMESTAMP(3),
ADD COLUMN     "requestLimit" INTEGER,
ADD COLUMN     "watchSyncedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "GameRequest" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "normalizedTitle" TEXT NOT NULL,
    "platformId" INTEGER NOT NULL,
    "platformName" TEXT NOT NULL,
    "notes" TEXT,
    "status" "RequestStatus" NOT NULL DEFAULT 'PENDING',
    "rejectionReason" TEXT,
    "priority" INTEGER NOT NULL DEFAULT 100,
    "completedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "GameRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Favorite" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "mediaType" TEXT NOT NULL,
    "externalId" INTEGER NOT NULL,
    "scopeKey" TEXT NOT NULL DEFAULT 'film',
    "title" TEXT NOT NULL,
    "platformName" TEXT,
    "autoRequest" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Favorite_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WatchedItem" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "jellyfinItemId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "seriesId" TEXT,
    "lastPlayedAt" TIMESTAMP(3),
    "playCount" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "WatchedItem_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "GameRequest_status_createdAt_idx" ON "GameRequest"("status", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "GameRequest_userId_normalizedTitle_platformId_key" ON "GameRequest"("userId", "normalizedTitle", "platformId");

-- CreateIndex
CREATE INDEX "Favorite_autoRequest_createdAt_idx" ON "Favorite"("autoRequest", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "Favorite_userId_mediaType_externalId_scopeKey_key" ON "Favorite"("userId", "mediaType", "externalId", "scopeKey");

-- CreateIndex
CREATE INDEX "WatchedItem_userId_lastPlayedAt_idx" ON "WatchedItem"("userId", "lastPlayedAt");

-- CreateIndex
CREATE UNIQUE INDEX "WatchedItem_userId_jellyfinItemId_key" ON "WatchedItem"("userId", "jellyfinItemId");

-- CreateIndex
CREATE INDEX "Request_priority_createdAt_idx" ON "Request"("priority", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "Request_mediaType_tmdbId_userId_scopeKey_key" ON "Request"("mediaType", "tmdbId", "userId", "scopeKey");

-- CreateIndex
CREATE UNIQUE INDEX "User_jellyfinUserId_key" ON "User"("jellyfinUserId");

-- AddForeignKey
ALTER TABLE "GameRequest" ADD CONSTRAINT "GameRequest_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Favorite" ADD CONSTRAINT "Favorite_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WatchedItem" ADD CONSTRAINT "WatchedItem_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Préserve les demandes existantes et normalise leur portée.
UPDATE "Request" SET "scopeKey" = CASE
  WHEN "mediaType" = 'MOVIE' THEN 'film'
  WHEN cardinality("requestedSeasons") = 1 THEN 'season:' || "requestedSeasons"[1]::text
  ELSE 'all' END;
UPDATE "Request" SET "priority" = 10 WHERE "mediaType" = 'SERIES' AND "scopeKey" = 'all';
UPDATE "Request" SET "priority" = 200 FROM "User" WHERE "Request"."userId" = "User"."id" AND 'vip' = ANY("User"."roles") AND "Request"."priority" = 100;
ALTER TABLE "User" ADD CONSTRAINT "User_requestLimit_check" CHECK ("requestLimit" IS NULL OR "requestLimit" BETWEEN 1 AND 100);
