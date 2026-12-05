import { randomUUID } from "node:crypto";
import { db } from "@/lib/db";
import { HttpError } from "@/lib/api";
import { activeWhere, isVip, requestPolicy, activeRequestCount } from "./policy";
import { createRequest } from "./service";
import { createGameRequest } from "./games";
import { can } from "@/modules/permissions";

export function nextQueueDate(createdAt: Date, completedAt: Date | null, promotedAt: Date | null, days: number): Date {
  return new Date(Math.max(createdAt.getTime(), completedAt?.getTime() ?? 0, promotedAt?.getTime() ?? 0) + days * 86_400_000);
}

/** Appel périodique par cron ; bail SQL partagé entre processus et instances. */
export async function processFavoriteQueue(): Promise<{ promoted: number; deferred: number; busy?: boolean }> {
  const token = randomUUID();
  const acquired = await db.$queryRaw<{ key: string }[]>`
    INSERT INTO "Setting" ("key", "value", "updatedAt") VALUES ('queue.lease', ${JSON.stringify(token)}::jsonb, NOW())
    ON CONFLICT ("key") DO UPDATE SET "value" = EXCLUDED."value", "updatedAt" = NOW()
    WHERE "Setting"."updatedAt" < NOW() - INTERVAL '10 minutes' RETURNING "key"`;
  if (!acquired.length) return { promoted: 0, deferred: 0, busy: true };
  let promoted = 0;
  let deferred = 0;
  try {
    const policy = await requestPolicy();
    const ranked = await db.$queryRaw<{ id: string }[]>`
      SELECT f.id FROM "Favorite" f JOIN "User" u ON u.id = f."userId"
      WHERE f."autoRequest" AND u."isActive"
      ORDER BY astria_priority(u, f."scopeKey" = 'all' AND f."mediaType" = 'tv') DESC,
        f."createdAt" ASC, f.id ASC
      LIMIT 1000`;
    const favorites = await db.favorite.findMany({
      where: { id: { in: ranked.map(({ id }) => id) }, autoRequest: true, user: { isActive: true } }, include: { user: true },
    });
    const byId = new Map(favorites.map((favorite) => [favorite.id, favorite]));
    const visited = new Set<string>();
    let attempts = 0;
    for (const { id } of ranked) {
      if (attempts >= 5) break;
      const favorite = byId.get(id);
      if (!favorite) continue;
      const [mediaLoad, gameLoad] = await Promise.all([db.request.count({ where: activeWhere }), db.gameRequest.count({ where: activeWhere })]);
      if (mediaLoad + gameLoad >= policy.maxQueueLoad) { deferred++; break; }
      if (visited.has(favorite.userId)) continue;
      const user = favorite.user;
      const identity = { subject: user.subject, roles: user.roles };
      const [latestMedia, latestGame] = await Promise.all([
        db.request.findFirst({ where: { userId: user.id, completedAt: { not: null } }, orderBy: { completedAt: "desc" }, select: { completedAt: true } }),
        db.gameRequest.findFirst({ where: { userId: user.id, completedAt: { not: null } }, orderBy: { completedAt: "desc" }, select: { completedAt: true } }),
      ]);
      const completed = new Date(Math.max(latestMedia?.completedAt?.getTime() ?? 0, latestGame?.completedAt?.getTime() ?? 0));
      const limit = user.requestLimit ?? (isVip(user.roles, user.isVip) ? policy.vipActiveLimit : policy.activeLimit);
      if (nextQueueDate(favorite.createdAt, completed, user.queueLastPromotedAt, policy.cooldownDays).getTime() > Date.now() || (!await can(identity, "request.unlimited") && await activeRequestCount(user.id) >= limit)) { deferred++; continue; }
      visited.add(user.id);
      attempts++;
      try {
        // Le favori doit encore être activé au moment de son traitement.
        if (!await db.favorite.findFirst({ where: { id: favorite.id, autoRequest: true } })) continue;
        if (favorite.mediaType === "game") await createGameRequest(identity, { title: favorite.title, platformId: favorite.externalId, notes: "Depuis les favoris" });
        else if (favorite.mediaType === "movie" || favorite.mediaType === "tv") await createRequest(identity, { mediaType: favorite.mediaType, tmdbId: favorite.externalId, allSeasons: favorite.scopeKey === "all", requestedSeasons: favorite.scopeKey.startsWith("season:") ? [Number(favorite.scopeKey.slice(7))] : [] });
        else continue;
        await db.$transaction([
          db.favorite.updateMany({ where: { id: favorite.id }, data: { autoRequest: false } }),
          db.user.update({ where: { id: user.id }, data: { queueLastPromotedAt: new Date() } }),
        ]);
        promoted++;
      } catch (error) {
        if (error instanceof HttpError && error.status === 409) await db.favorite.updateMany({ where: { id: favorite.id }, data: { autoRequest: false } });
        deferred++;
      }
    }
    return { promoted, deferred };
  } finally {
    await db.setting.deleteMany({ where: { key: "queue.lease", value: { equals: token } } });
  }
}
