import { createHash } from "node:crypto";
import { db } from "@/lib/db";
import { libraryScope } from "@/modules/media";
import { personTitles, trending, type MediaSummary } from "@/modules/tmdb";
import { creators, rank, type Signal, type Suggestion } from "./engine";
import { key, loadMedia, ref } from "./media";

type Selection = { movie: Suggestion[]; tv: Suggestion[]; personalized: boolean };

async function watchedKeys(userId: string, remote: string | null) {
  if (!remote) return new Set<string>();
  const scope = libraryScope(remote);
  const rows = await db.$queryRaw<{ key: string }[]>`
    SELECT t.key FROM "JellyfinTitle" t
      CROSS JOIN LATERAL unnest(t."jellyfinIds") AS media(id)
      JOIN "WatchedItem" w ON media.id = CASE WHEN w.kind = 'Episode' THEN w."seriesId" ELSE w."jellyfinItemId" END
        AND split_part(t.key, ':', 1) = CASE WHEN w.kind = 'Movie' THEN 'movie' ELSE 'tv' END
      WHERE t.scope = ${scope} AND w."userId" = ${userId}
    UNION
    SELECT CASE WHEN kind = 'Movie' THEN 'movie:' || "tmdbId" ELSE 'tv:' || "seriesTmdbId" END
      FROM "PlaybackSession" WHERE "userId" = ${userId} AND "jellyfinUserId" = ${remote}
      AND "durationSeconds" > 0 AND ((kind = 'Movie' AND "tmdbId" IS NOT NULL) OR (kind = 'Episode' AND "seriesTmdbId" IS NOT NULL))`;
  return new Set(rows.map(row => row.key));
}

export async function recommendations(userId: string) {
  const user = await db.user.findUniqueOrThrow({ where: { id: userId, isActive: true }, select: {
    jellyfinUserId: true, watchSyncedAt: true, playbackCursor: { select: { syncedAt: true } }, tasteCache: true,
    ratings: { orderBy: [{ updatedAt: "desc" }, { id: "asc" }], select: { mediaType: true, tmdbId: true, stars: true } },
    favorites: { where: { mediaType: { in: ["movie","tv"] } }, orderBy: [{ createdAt: "desc" }, { id: "asc" }],
      select: { mediaType: true, externalId: true } },
    dismissals: { orderBy: [{ createdAt: "desc" }, { tmdbId: "asc" }, { mediaType: "asc" }] },
  } });
  const { tasteCache, dismissals, ...inputs } = user;
  const signature = createHash("sha256").update(JSON.stringify([inputs,dismissals])).digest("hex");
  if (tasteCache?.signature === signature && Date.now() - tasteCache.updatedAt.getTime() < 3 * 3600000) {
    return { ...tasteCache.selection as unknown as Selection, dismissals };
  }

  const favorites = inputs.favorites.map(f => ref(f.mediaType, f.externalId));
  const liked = new Set(favorites.map(key));
  const stars = new Map(inputs.ratings.map(r => [key(ref(r.mediaType, r.tmdbId)), r.stars]));
  const refs = [...new Map([...inputs.ratings.map(r => ref(r.mediaType, r.tmdbId)), ...favorites].map(r => [key(r), r])).values()];
  let degraded = false;
  async function trends(type: "movie" | "tv") {
    try { return (await trending(type)).items; }
    catch {
      console.warn("[taste] tendances indisponibles", { type });
      degraded = true;
      return [];
    }
  }
  const [watched, metadata, films, series] = await Promise.all([
    watchedKeys(userId, inputs.jellyfinUserId), loadMedia(refs, 6), trends("movie"), trends("tv"),
  ]);
  const excluded = new Set([...watched, ...refs.map(key), ...dismissals.map(d => key(ref(d.mediaType,d.tmdbId)))]);
  const signals: Signal[] = refs.flatMap(r => {
    const title = metadata.get(key(r));
    return title ? [{ title, favorite: liked.has(key(r)), watched: watched.has(key(r)), stars: stars.get(key(r)) }] : [];
  });
  const positive = signals.filter(s => s.stars ? s.stars >= 4 : s.favorite);
  async function byPerson(role: "cast" | "crew") {
    const people = positive.flatMap(s => role === "crew" ? creators(s.title).map(p => p.id) : s.title.cast.slice(0,3).map(p => p.id));
    const counts = new Map<number, number>();
    for (const id of people) counts.set(id, (counts.get(id) ?? 0) + 1);
    const person = [...counts].sort((a,b) => b[1] - a[1])[0];
    if (!person) return [];
    try { return await personTitles(person[0], role); }
    catch {
      console.warn("[taste] filmographie indisponible", { role });
      return [];
    }
  }
  const [cast, crew] = await Promise.all([byPerson("cast"), byPerson("crew")]);
  const pool = new Map<string, MediaSummary>();
  for (const item of [...cast.slice(0,2), ...crew.slice(0,2), ...positive.slice(0, 20).flatMap(s => s.title.related.slice(0, 6)), ...cast, ...crew, ...films, ...series]) {
    if (!excluded.has(key(item))) pool.set(key(item), item);
  }
  const items = [...pool.values()];
  const personalized = signals.some(s => s.stars ? s.stars !== 3 : s.favorite);
  async function select(type: "movie" | "tv") {
    const candidates = items.filter(item => item.mediaType === type);
    const details = personalized ? await loadMedia(candidates, 4) : null;
    return rank(signals, candidates.map(item => details?.get(key(item)) ?? item), excluded)
      .map(entry => ({ ...entry, item: pool.get(key(entry.item))! }));
  }
  const [movie, tv] = await Promise.all([select("movie"), select("tv")]);
  const selection = { movie, tv, personalized };
  const selectionData = { signature, selection: JSON.parse(JSON.stringify(selection)) };
  if (!degraded && (movie.length || tv.length)) {
    await db.tasteCache.upsert({ where: { userId }, create: { userId, ...selectionData }, update: selectionData });
  }
  console.info("[taste] sélection calculée", { films: movie.length, series: tv.length, degraded });
  return { ...selection, dismissals };
}
