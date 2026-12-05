ALTER TABLE "User" ADD COLUMN "christmasMode" BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE "JellyfinSnapshot" (
  "scope" TEXT PRIMARY KEY,
  "syncedAt" TIMESTAMP(3) NOT NULL
);

CREATE TABLE "JellyfinTitle" (
  "scope" TEXT NOT NULL REFERENCES "JellyfinSnapshot"("scope") ON DELETE CASCADE ON UPDATE CASCADE,
  "key" TEXT NOT NULL,
  "jellyfinIds" TEXT[] NOT NULL,
  "episodes" JSONB NOT NULL,
  "expected" JSONB NOT NULL,
  PRIMARY KEY ("scope", "key")
);

CREATE TABLE "AvailabilityOverride" (
  "key" TEXT NOT NULL,
  "seasonNumber" INTEGER NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY ("key", "seasonNumber")
);

CREATE INDEX "Request_mediaType_tmdbId_idx" ON "Request"("mediaType", "tmdbId");

CREATE FUNCTION astria_priority(account "User", full_series BOOLEAN) RETURNS INTEGER
LANGUAGE SQL IMMUTABLE AS $$
  SELECT CASE
    WHEN full_series THEN 10
    WHEN account."isVip" OR EXISTS (
      SELECT FROM unnest(account.roles) AS role WHERE lower(role) IN ('vip', 'astria:vip')
    ) THEN 200 ELSE 100
  END
$$;

CREATE FUNCTION astria_request_priority() RETURNS TRIGGER LANGUAGE plpgsql AS $$
DECLARE account "User";
BEGIN
  SELECT * INTO account FROM "User" WHERE id = NEW."userId";
  IF TG_TABLE_NAME = 'Request' THEN
    NEW.priority := astria_priority(account, NEW."mediaType" = 'SERIES' AND NEW."scopeKey" = 'all');
  ELSE
    NEW.priority := astria_priority(account, false);
  END IF;
  RETURN NEW;
END
$$;

CREATE FUNCTION astria_refresh_account_priority() RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  UPDATE "Request" SET priority = astria_priority(NEW, "mediaType" = 'SERIES' AND "scopeKey" = 'all')
  WHERE "userId" = NEW.id AND priority <> astria_priority(NEW, "mediaType" = 'SERIES' AND "scopeKey" = 'all');
  UPDATE "GameRequest" SET priority = astria_priority(NEW, false)
  WHERE "userId" = NEW.id AND priority <> astria_priority(NEW, false);
  RETURN NEW;
END
$$;

UPDATE "Request" AS r SET priority = astria_priority(u, r."mediaType" = 'SERIES' AND r."scopeKey" = 'all')
FROM "User" AS u WHERE r."userId" = u.id;
UPDATE "GameRequest" AS r SET priority = astria_priority(u, false)
FROM "User" AS u WHERE r."userId" = u.id;

CREATE TRIGGER astria_request_priority_on_write
BEFORE INSERT OR UPDATE OF "userId", "mediaType", "scopeKey" ON "Request"
FOR EACH ROW EXECUTE FUNCTION astria_request_priority();
CREATE TRIGGER astria_game_priority_on_write
BEFORE INSERT OR UPDATE OF "userId" ON "GameRequest"
FOR EACH ROW EXECUTE FUNCTION astria_request_priority();
CREATE TRIGGER astria_account_priority_on_change
AFTER UPDATE OF roles, "isVip" ON "User" FOR EACH ROW
WHEN (OLD.roles IS DISTINCT FROM NEW.roles OR OLD."isVip" IS DISTINCT FROM NEW."isVip")
EXECUTE FUNCTION astria_refresh_account_priority();
