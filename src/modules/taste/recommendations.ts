import { db } from "@/lib/db";
import { Prisma } from "@/generated/prisma/client";
import { libraryScope } from "@/modules/media";
import type { MediaSummary } from "@/modules/tmdb";
import type { Suggestion } from "./engine";
import { key, ref, type Ref } from "./media";

export type Selection = { movie: Suggestion[]; tv: Suggestion[]; personalized: boolean };
export const trendsKey = "taste.trends.v1";
export const maxAge = 6 * 3600000;

// La page limite la jointure aux titres proposés. Le job lit tout le périmètre lié.
export async function watchedKeys(userId: string, remote: string | null, keys?: string[]) {
  if (!remote || keys?.length === 0) return new Set<string>();
  const scope = libraryScope(remote);
  const rows = await db.$queryRaw<{ key: string }[]>`
    SELECT t.key FROM "JellyfinTitle" t
      CROSS JOIN LATERAL unnest(t."jellyfinIds") AS media(id)
      JOIN "WatchedItem" w ON media.id = CASE WHEN w.kind = 'Episode' THEN w."seriesId" ELSE w."jellyfinItemId" END
        AND split_part(t.key, ':', 1) = CASE WHEN w.kind = 'Movie' THEN 'movie' ELSE 'tv' END
      WHERE t.scope = ${scope} AND w."userId" = ${userId}
        ${keys ? Prisma.sql`AND t.key IN (${Prisma.join(keys)})` : Prisma.empty}
    UNION
    SELECT CASE WHEN kind = 'Movie' THEN 'movie:' || "tmdbId" ELSE 'tv:' || "seriesTmdbId" END
      FROM "PlaybackSession" WHERE "userId" = ${userId} AND "jellyfinUserId" = ${remote}
      AND "durationSeconds" > 0 AND ((kind = 'Movie' AND "tmdbId" IS NOT NULL) OR (kind = 'Episode' AND "seriesTmdbId" IS NOT NULL))
      ${keys ? Prisma.sql`AND (CASE WHEN kind = 'Movie' THEN 'movie:' || "tmdbId" ELSE 'tv:' || "seriesTmdbId" END)
          IN (${Prisma.join(keys)})` : Prisma.empty}`;
  return new Set(rows.map(row => row.key));
}

export function neutral(item: MediaSummary): Suggestion {
  return { item, score: null, reason: "À découvrir cette semaine" };
}

// Lecture exclusivement locale, y compris au premier affichage et quand le cache expire.
export async function recommendations(userId: string) {
  const user = await db.user.findUniqueOrThrow({ where: { id: userId, isActive: true }, select: {
    jellyfinUserId: true, tasteCache: true,
    ratings: { select: { mediaType: true, tmdbId: true } },
    favorites: { where: { mediaType: { in: ["movie","tv"] } }, select: { mediaType: true, externalId: true } },
    dismissals: { orderBy: [{ createdAt: "desc" }, { tmdbId: "asc" }, { mediaType: "asc" }] },
  } });
  const cache = user.tasteCache;
  const fallback = cache ? null : await db.setting.findUnique({ where: { key: trendsKey } });
  const selection = (cache?.selection ?? fallback?.value ?? { movie: [], tv: [], personalized: false }) as unknown as Selection;
  const excluded = await watchedKeys(userId, user.jellyfinUserId, [...selection.movie,...selection.tv].map(s => key(s.item)));
  for (const row of [...user.ratings,...user.dismissals]) excluded.add(key(ref(row.mediaType,row.tmdbId)));
  for (const row of user.favorites) excluded.add(key(ref(row.mediaType,row.externalId)));
  const visible = (list: Suggestion[]) => list.filter(s => !excluded.has(key(s.item))).slice(0,12);
  return {
    movie: visible(selection.movie), tv: visible(selection.tv), personalized: selection.personalized,
    dismissals: user.dismissals, updatedAt: cache?.updatedAt ?? fallback?.updatedAt,
    refreshing: !cache || !cache.signature || Date.now() - cache.updatedAt.getTime() >= maxAge,
  };
}

export async function suggestionTitle(userId: string, item: Ref) {
  const selection = await recommendations(userId);
  return selection[item.mediaType].find(s => s.item.tmdbId === item.tmdbId)?.item.title;
}
