import { db } from "@/lib/db";
import { libraryScope } from "@/modules/media";

export async function watchSummary(userId: string, jellyfinUserId: string) {
  const [[counts], recent] = await Promise.all([
    db.$queryRaw<{ movies: number; series: number; completed: number; episodes: number }[]>`
      SELECT count(*) FILTER (WHERE kind = 'Movie')::int AS movies,
        count(DISTINCT CASE WHEN kind = 'Series' THEN "jellyfinItemId" WHEN kind = 'Episode' THEN "seriesId" END)::int AS series,
        count(*) FILTER (WHERE kind = 'Series')::int AS completed,
        count(*) FILTER (WHERE kind = 'Episode')::int AS episodes
      FROM "WatchedItem" WHERE "userId" = ${userId}`,
    db.watchedItem.findMany({
      where: { userId }, take: 20,
      orderBy: [{ lastPlayedAt: { sort: "desc", nulls: "last" } }, { jellyfinItemId: "asc" }],
    }),
  ]);
  // Les épisodes pointent vers leur série. Pas de repli sur le catalogue global.
  const parentId = (item: typeof recent[number]) => item.kind === "Episode" ? item.seriesId : item.jellyfinItemId;
  const ids = recent.map(parentId).filter((id): id is string => !!id);
  const titles = ids.length ? await db.jellyfinTitle.findMany({
    where: { scope: libraryScope(jellyfinUserId), jellyfinIds: { hasSome: ids } },
    select: { key: true, jellyfinIds: true },
  }) : [];
  const keys = new Map(titles.flatMap((title) => title.jellyfinIds.map((id) => [id, title.key] as const)));
  return { ...counts, recent: recent.map((item) => {
    const key = keys.get(parentId(item) ?? "");
    const type = item.kind === "Movie" ? "movie" : "tv";
    const href = key?.startsWith(type + ":") ? `/media/${type}/${key.split(":")[1]}` : null;
    return { ...item, href };
  }) };
}
