BEGIN;
-- Conserver le favori le plus ancien de chaque série sans toucher aux demandes.
LOCK TABLE "Favorite" IN ACCESS EXCLUSIVE MODE;
WITH ranked AS (
  SELECT id, row_number() OVER (PARTITION BY "userId", "externalId" ORDER BY "createdAt", id) AS position
  FROM "Favorite" WHERE "mediaType" = 'tv'
)
DELETE FROM "Favorite" f USING ranked r WHERE f.id = r.id AND r.position > 1;
UPDATE "Favorite" SET "scopeKey" = 'all' WHERE "mediaType" = 'tv';
ALTER TABLE "Favorite" ADD CONSTRAINT "Favorite_title_scope" CHECK (
  ("mediaType" <> 'tv' OR "scopeKey" = 'all') AND ("mediaType" <> 'movie' OR "scopeKey" = 'film')
);
DELETE FROM "Setting" WHERE key = 'queue.lease';
UPDATE "Setting" SET value = value - 'cooldownDays' - 'maxQueueLoad'
  WHERE key = 'requests.policy' AND jsonb_typeof(value) = 'object';

-- DropIndex
DROP INDEX "Favorite_autoRequest_createdAt_idx";

-- AlterTable
ALTER TABLE "User" DROP COLUMN "queueLastPromotedAt";

-- AlterTable
ALTER TABLE "Favorite" DROP COLUMN "autoRequest";

-- CreateTable
CREATE TABLE "Rating" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "mediaType" TEXT NOT NULL,
    "tmdbId" INTEGER NOT NULL,
    "stars" INTEGER NOT NULL,
    "isPublic" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Rating_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RatingChange" (
    "id" TEXT NOT NULL,
    "ratingId" TEXT NOT NULL,
    "stars" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RatingChange_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Dismissal" (
    "userId" TEXT NOT NULL,
    "mediaType" TEXT NOT NULL,
    "tmdbId" INTEGER NOT NULL,
    "title" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Dismissal_pkey" PRIMARY KEY ("userId","mediaType","tmdbId")
);

-- CreateTable
CREATE TABLE "TasteMedia" (
    "mediaType" TEXT NOT NULL,
    "tmdbId" INTEGER NOT NULL,
    "metadata" JSONB NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TasteMedia_pkey" PRIMARY KEY ("mediaType","tmdbId")
);

-- CreateTable
CREATE TABLE "TasteCache" (
    "userId" TEXT NOT NULL,
    "signature" TEXT NOT NULL,
    "selection" JSONB NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TasteCache_pkey" PRIMARY KEY ("userId")
);

-- CreateIndex
CREATE INDEX "Rating_mediaType_tmdbId_isPublic_idx" ON "Rating"("mediaType", "tmdbId", "isPublic");

-- CreateIndex
CREATE UNIQUE INDEX "Rating_userId_mediaType_tmdbId_key" ON "Rating"("userId", "mediaType", "tmdbId");

-- CreateIndex
CREATE INDEX "RatingChange_ratingId_createdAt_idx" ON "RatingChange"("ratingId", "createdAt");

-- CreateIndex
CREATE INDEX "Favorite_userId_createdAt_idx" ON "Favorite"("userId", "createdAt");

-- AddForeignKey
ALTER TABLE "Rating" ADD CONSTRAINT "Rating_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RatingChange" ADD CONSTRAINT "RatingChange_ratingId_fkey" FOREIGN KEY ("ratingId") REFERENCES "Rating"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Dismissal" ADD CONSTRAINT "Dismissal_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TasteCache" ADD CONSTRAINT "TasteCache_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;


ALTER TABLE "Rating" ADD CONSTRAINT "Rating_valid" CHECK (
  stars BETWEEN 1 AND 5 AND "mediaType" IN ('movie','tv') AND "tmdbId" > 0
);
ALTER TABLE "RatingChange" ADD CONSTRAINT "RatingChange_valid" CHECK (stars BETWEEN 1 AND 5);
ALTER TABLE "Dismissal" ADD CONSTRAINT "Dismissal_valid" CHECK ("mediaType" IN ('movie','tv') AND "tmdbId" > 0);

CREATE FUNCTION astria_invalidate_taste_link() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  DELETE FROM "TasteCache" WHERE "userId" = OLD.id;
  RETURN NEW;
END;
$$;
CREATE TRIGGER "User_clear_taste_cache" BEFORE UPDATE OF "jellyfinUserId" ON "User"
  FOR EACH ROW WHEN (OLD."jellyfinUserId" IS DISTINCT FROM NEW."jellyfinUserId")
  EXECUTE FUNCTION astria_invalidate_taste_link();
COMMIT;
