CREATE TYPE "RadarrMovieStatus" AS ENUM ('DOWNLOADING', 'IMPORTED');

CREATE TABLE "RadarrMovieObservation" (
  "tmdbId" INTEGER PRIMARY KEY,
  "status" "RadarrMovieStatus" NOT NULL,
  "fileId" INTEGER,
  "importedAt" TIMESTAMP(3)
);
