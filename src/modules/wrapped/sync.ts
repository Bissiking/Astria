import { db } from "@/lib/db";
import type { Prisma } from "@/generated/prisma/client";
import { enrich } from "./enrich";
import { guid, inspectReporting, PlaybackError, readSessions } from "./reporting";

const day = 86400000;
type Owner = { userId: string; jellyfinUserId: string };

async function guard(tx: Prisma.TransactionClient, taskId: string, owner: Owner) {
  const lease = await tx.workflowTask.updateMany({
    where: { id: taskId, kind: "AION_PLAYBACK", status: "RUNNING" }, data: { lockedAt: new Date() },
  });
  if (!lease.count) throw new PlaybackError("AION_LEASE_EXPIRED");
  const users = await tx.$queryRaw<{ id: string }[]>`
    SELECT id FROM "User" WHERE id = ${owner.userId} AND "isActive"
      AND "jellyfinUserId" = ${owner.jellyfinUserId} FOR UPDATE`;
  if (!users.length) throw new PlaybackError("PLAYBACK_LINK");
}

async function saveBatch(tx: Prisma.TransactionClient, data: Prisma.PlaybackSessionCreateManyInput[]) {
  const created = await tx.playbackSession.createMany({ data, skipDuplicates: true });
  if (created.count === data.length) return { imported: created.count, updated: 0 };
  // La durée change pendant la séance. Ne jamais effacer les métadonnées si le média disparaît.
  const updated = await tx.$executeRaw`
    UPDATE "PlaybackSession" AS s SET
      "durationSeconds" = p."durationSeconds",
      "tmdbId" = COALESCE(p."tmdbId", s."tmdbId"),
      "seriesId" = COALESCE(p."seriesId", s."seriesId"),
      "seriesName" = COALESCE(p."seriesName", s."seriesName"),
      "seriesTmdbId" = COALESCE(p."seriesTmdbId", s."seriesTmdbId"),
      "seasonNumber" = COALESCE(p."seasonNumber", s."seasonNumber"),
      "episodeNumber" = COALESCE(p."episodeNumber", s."episodeNumber"),
      genres = CASE WHEN cardinality(p.genres)>0 THEN p.genres ELSE s.genres END
    FROM jsonb_populate_recordset(NULL::"PlaybackSession", ${JSON.stringify(data)}::jsonb) p
    WHERE (s."userId", s."jellyfinUserId", s."jellyfinItemId", s."sourceDate") =
          (p."userId", p."jellyfinUserId", p."jellyfinItemId", p."sourceDate")
      AND (s."durationSeconds" <> p."durationSeconds" OR
        (p."tmdbId" IS NOT NULL AND p."tmdbId" IS DISTINCT FROM s."tmdbId") OR
        (p."seriesId" IS NOT NULL AND p."seriesId" IS DISTINCT FROM s."seriesId") OR
        (p."seriesName" IS NOT NULL AND p."seriesName" IS DISTINCT FROM s."seriesName") OR
        (p."seriesTmdbId" IS NOT NULL AND p."seriesTmdbId" IS DISTINCT FROM s."seriesTmdbId") OR
        (p."seasonNumber" IS NOT NULL AND p."seasonNumber" IS DISTINCT FROM s."seasonNumber") OR
        (p."episodeNumber" IS NOT NULL AND p."episodeNumber" IS DISTINCT FROM s."episodeNumber") OR
        (cardinality(p.genres)>0 AND p.genres IS DISTINCT FROM s.genres))`;
  return { imported: created.count, updated };
}

export async function syncPlayback(taskId: string) {
  const syncedAt = new Date();
  const result = {
    version: "", earliest: null as string | null, synced: 0, failed: 0, imported: 0,
    updated: 0, scanned: 0, invalid: 0, metadataErrors: 0, reconciled: 0,
  };
  let failure: string | undefined;
  try {
    const { high, earliest, version } = await inspectReporting();
    Object.assign(result, { earliest, version });
    const accounts = await db.user.findMany({
      where: { jellyfinUserId: { not: null } },
      select: { id: true, isActive: true, jellyfinUserId: true, playbackCursor: true },
      orderBy: { playbackCursor: { syncedAt: "asc" } },
    });
    const owners = new Map<string, number>();
    for (const user of accounts) {
      const key = user.jellyfinUserId!.replaceAll("-", "").toLowerCase();
      owners.set(key, (owners.get(key) ?? 0) + 1);
    }
    for (const user of accounts) {
      if (!user.isActive) continue;
      const owner = { userId: user.id, jellyfinUserId: user.jellyfinUserId! };
      try {
        if (owners.get(guid(owner.jellyfinUserId)) !== 1) throw new PlaybackError("PLAYBACK_LINK");
        const cursor = user.playbackCursor;
        const full = !cursor || cursor.jellyfinUserId !== owner.jellyfinUserId || high < cursor.lastRow ||
          syncedAt.getTime() - cursor.reconciledAt.getTime() >= day;
        let rejected = 0;
        for await (const { valid: page, invalid } of readSessions(owner.jellyfinUserId, high, full ? undefined : cursor)) {
          rejected += invalid;
          result.invalid += invalid;
          result.scanned += page.length + invalid;
          if (!page.length) continue;
          const info = await enrich(owner.jellyfinUserId, [...new Set(page.map((r) => r.jellyfinItemId))]);
          result.metadataErrors += info.errors;
          const unique = new Map(page.map((r) => [r.jellyfinItemId + ":" + r.sourceDate, r]));
          const data = [...unique.values()].map((r) => ({ ...owner, ...r, ...info.metadata(r.jellyfinItemId, r.kind, r.title) }));
          const counts = await db.$transaction(async (tx) => {
            await guard(tx, taskId, owner);
            return saveBatch(tx, data);
          });
          result.imported += counts.imported;
          result.updated += counts.updated;
        }
        if (rejected) throw new PlaybackError("PLAYBACK_INVALID_ROWS");
        // Un échec avant la dernière page laisse le point de reprise intact.
        await db.$transaction(async (tx) => {
          await guard(tx, taskId, owner);
          const data = { ...owner, lastRow: high, syncedAt, reconciledAt: full ? syncedAt : cursor.reconciledAt };
          await tx.playbackCursor.upsert({ where: { userId: owner.userId }, create: data, update: data });
        });
        result.synced++;
        if (full) result.reconciled++;
      } catch (error) {
        if (error instanceof PlaybackError && error.code === "AION_LEASE_EXPIRED") throw error;
        result.failed++;
        failure ??= error instanceof PlaybackError ? error.code : "PLAYBACK_INCOMPLETE";
      }
    }
  } catch (error) {
    failure = error instanceof PlaybackError ? error.code : "PLAYBACK_FORMAT";
  }
  const finished = await db.workflowTask.updateMany({
    where: { id: taskId, status: "RUNNING" },
    data: { status: failure ? "FAILED" : "DONE", payload: result, lastError: failure ?? null },
  });
  if (!finished.count) throw new PlaybackError("AION_LEASE_EXPIRED");
  if (failure) throw new PlaybackError(failure);
  return result;
}
