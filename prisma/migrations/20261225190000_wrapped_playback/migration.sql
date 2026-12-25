-- CreateTable
CREATE TABLE "PlaybackSession" (
    "userId" TEXT NOT NULL,
    "jellyfinUserId" TEXT NOT NULL,
    "jellyfinItemId" TEXT NOT NULL,
    "sourceDate" TEXT NOT NULL,
    "startedAt" TIMESTAMPTZ(3),
    "sourceZone" TEXT NOT NULL,
    "durationSeconds" INTEGER NOT NULL,
    "kind" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "tmdbId" INTEGER,
    "seriesId" TEXT,
    "seriesName" TEXT,
    "seriesTmdbId" INTEGER,
    "seasonNumber" INTEGER,
    "episodeNumber" INTEGER,
    "genres" TEXT[],
    "collectedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PlaybackSession_pkey" PRIMARY KEY ("userId","jellyfinUserId","jellyfinItemId","sourceDate")
);

-- CreateTable
CREATE TABLE "PlaybackCursor" (
    "userId" TEXT NOT NULL,
    "jellyfinUserId" TEXT NOT NULL,
    "lastRow" BIGINT NOT NULL,
    "syncedAt" TIMESTAMPTZ(3) NOT NULL,
    "reconciledAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "PlaybackCursor_pkey" PRIMARY KEY ("userId")
);

-- CreateIndex
CREATE INDEX "PlaybackSession_userId_startedAt_idx" ON "PlaybackSession"("userId", "startedAt");

-- AddForeignKey
ALTER TABLE "PlaybackSession" ADD CONSTRAINT "PlaybackSession_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PlaybackCursor" ADD CONSTRAINT "PlaybackCursor_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;


ALTER TABLE "PlaybackSession" ADD CONSTRAINT "PlaybackSession_valid"
  CHECK ("durationSeconds" >= 0 AND kind IN ('Movie','Episode'));

-- Comme pour WatchedItem, une nouvelle association ne doit jamais hériter de l’ancienne.
CREATE FUNCTION astria_clear_playback() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  DELETE FROM "PlaybackSession" WHERE "userId" = OLD.id;
  DELETE FROM "PlaybackCursor" WHERE "userId" = OLD.id;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "User_clear_playback" BEFORE UPDATE OF "jellyfinUserId" ON "User"
  FOR EACH ROW WHEN (OLD."jellyfinUserId" IS DISTINCT FROM NEW."jellyfinUserId")
  EXECUTE FUNCTION astria_clear_playback();
