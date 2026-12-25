import { configuration, recordTitles } from "@/modules/notifications/discord/config";
import { publish } from "@/modules/notifications/discord/publish";
import { db } from "@/lib/db";
import { toRouteMediaType } from "@/lib/media-type";
import type { Prisma } from "@/generated/prisma/client";
import { availabilityKey, libraryScope } from "@/modules/media";
import { lockLibraryPublication } from "@/modules/media/locks";
import { seasonAvailability } from "@/modules/media/library-state";
import { expectedTvEpisodes, TmdbError } from "@/modules/tmdb";
import { jellyfin, type LibraryItem } from "./client";
import { indexTitles, type IndexedTitle } from "./library";

export async function syncJellyfinLibrary({
  readItems = (userId?: string) => jellyfin().libraryItems(userId),
  readExpected = expectedTvEpisodes,
  sendDiscord,
  taskId,
}: {
  readItems?: (userId?: string) => Promise<LibraryItem[]>;
  readExpected?: typeof expectedTvEpisodes;
  sendDiscord?: typeof import("@/modules/notifications/discord/webhook").send;
  taskId?: string;
} = {}) {
  const accounts = await db.user.findMany({
    where: { isActive: true, jellyfinUserId: { not: null } },
    select: { jellyfinUserId: true },
  });
  const names = new Map<string,string>();
  const snapshots = new Map<string, IndexedTitle[]>();
  const metadata = new Map<string, IndexedTitle["expected"]>();

  for (const userId of [undefined, ...accounts.map((user) => user.jellyfinUserId!)]) {
    const items = await readItems(userId);
    if (!userId) for (const item of items) {
      if (item.Type === "Movie" || item.Type === "Series") names.set(item.Id, item.Name);
    }
    const titles = indexTitles(items);
    for (const title of titles) {
      if (!title.key.startsWith("tv:")) continue;
      if (!metadata.has(title.key)) {
        const expected = await readExpected(Number(title.key.slice(3))).catch((error: unknown) => {
          if (error instanceof TmdbError && error.status === 404) return {};
          throw error;
        });
        metadata.set(title.key, expected);
      }
      title.expected = metadata.get(title.key)!;
    }
    snapshots.set(libraryScope(userId), titles);
  }

  const publication = await db.$transaction(async (tx) => {
    await lockLibraryPublication(tx);
    if (taskId) {
      const current = await tx.workflowTask.updateMany({ where: { id: taskId, status: "RUNNING" }, data: { lockedAt: new Date() } });
      if (!current.count) throw new Error("Bail de synchronisation expiré");
    }
    const config = await configuration(tx);
    const baseline = config.enabled && !(await tx.jellyfinSnapshot.findUnique({ where: { scope: "global" } }));
    const syncedAt = new Date();
    for (const [scope, titles] of snapshots) {
      await tx.jellyfinSnapshot.upsert({ where: { scope }, create: { scope, syncedAt }, update: { syncedAt } });
      await tx.jellyfinTitle.deleteMany({ where: { scope } });
      for (let offset = 0; offset < titles.length; offset += 1000) {
        await tx.jellyfinTitle.createMany({ data: titles.slice(offset, offset + 1000).map((title) => ({ scope, ...title })) });
      }
    }
    await recordTitles(tx, config, baseline);
    const completed = await reconcileRequests(tx, snapshots, syncedAt);
    const global = snapshots.get("global") ?? [];
    const episodeCount = global.reduce((count, title) => count + Object.values(title.episodes).reduce((sum, episodes) => sum + episodes.length, 0), 0);
    const result = { titles: global.length, episodes: episodeCount, scopes: snapshots.size, completed };
    if (taskId) await tx.workflowTask.update({ where: { id: taskId }, data: { status: "DONE", payload: { ...result, dryRun: false } } });
    return { result, announce: config.enabled, syncedAt };
  }, { timeout: 120_000 });

  if (publication.announce) {
    // Aucun appel Discord dans la transaction de publication Jellyfin.
    try { await publish(snapshots.get("global") ?? [], names, publication.syncedAt, sendDiscord); }
    catch { console.warn("[discord] Publication indisponible après indexation"); }
  }
  return publication.result;
}

async function reconcileRequests(tx: Prisma.TransactionClient, snapshots: Map<string, IndexedTitle[]>, syncedAt: Date) {
  const index = new Map([...snapshots].map(([scope, titles]) => [scope, new Map(titles.map((title) => [title.key, title]))]));
  const requests = await tx.request.findMany({
    where: { status: { in: ["PENDING", "APPROVED", "SEARCHING", "RELEASE_SELECTED", "DOWNLOADING", "IMPORTING", "PARTIALLY_AVAILABLE", "ERROR"] } },
    include: { user: { select: { isActive: true, jellyfinUserId: true } }, items: true },
  });
  let completed = 0;
  for (const request of requests) {
    if (!request.user.isActive) continue;
    const type = toRouteMediaType(request.mediaType);
    const title = index.get(libraryScope(request.user.jellyfinUserId))?.get(availabilityKey(type, request.tmdbId));
    if (!title) continue;
    const state = { indexed: true, present: true, ...title, forced: [] };
    const scope = request.requestedSeasons.length ? request.requestedSeasons
      : request.scopeKey.startsWith("season:") ? [Number(request.scopeKey.slice(7))]
      : Object.keys(title.expected).map(Number);
    const seasons = new Map(scope.map((number) => [number, seasonAvailability(state, number,
      title.expected[number] ?? request.items.find((item) => item.seasonNumber === number)?.episodeCount ?? 0)]));
    const complete = type !== "tv" || (seasons.size > 0 && [...seasons.values()].every((season) => season.available));
    const updated = await tx.request.updateMany({ where: { id: request.id, status: request.status }, data: {
      availabilitySyncAt: syncedAt, jellyfinItemId: title.jellyfinIds[0],
      ...(complete ? { status: "AVAILABLE", isComplete: true, completedAt: syncedAt } : {}),
    } });
    if (!updated.count) continue;
    for (const item of request.items) {
      const season = item.seasonNumber != null ? seasons.get(item.seasonNumber) : undefined;
      await tx.requestItem.update({ where: { id: item.id }, data: {
        availableCount: season?.availableCount ?? (type !== "tv" ? 1 : 0),
        ...(complete || season?.available ? { status: "AVAILABLE" } : {}),
      } });
    }
    if (complete) {
      completed++;
      await tx.requestStatusHistory.create({ data: {
        requestId: request.id, fromStatus: request.status, toStatus: "AVAILABLE", message: "Disponibilité confirmée par Jellyfin",
      } });
      await tx.workflowTask.updateMany({
        where: { requestId: request.id, status: "PENDING" }, data: { status: "CANCELLED" },
      });
    }
  }
  return completed;
}
