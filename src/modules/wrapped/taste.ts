import { requireSession } from "@/modules/auth/session";
import { db } from "@/lib/db";
import { key, loadMedia, ref } from "@/modules/taste/media";
import { creators } from "@/modules/taste/engine";
import { localClock, sourceZone } from "./time";

export async function myTasteYear(year: number, zone = sourceZone) {
  if (!Number.isInteger(year) || year < 1900 || year > 9998) throw new RangeError("Année invalide");
  const { user } = await requireSession();
  return tasteYear(user.id, year, zone);
}

// Service interne. Seul myTasteYear résout le compte pour le futur Wrapped.
export async function tasteYear(userId: string, year: number, zone = sourceZone) {
  const local = localClock(zone);
  const inYear = (date: Date) => local(date).startsWith(year + "-");
  const user = await db.user.findUniqueOrThrow({ where: { id: userId, isActive: true }, select: {
    jellyfinUserId: true,
    ratings: { select: { mediaType: true, tmdbId: true, changes: { orderBy: [{ createdAt: "asc" }, { id: "asc" }] } } },
    favorites: { where: { mediaType: { in: ["movie","tv"] } } },
  } });
  const first = user.jellyfinUserId ? await db.playbackSession.groupBy({
    by: ["kind","tmdbId","seriesTmdbId"], where: { userId, jellyfinUserId: user.jellyfinUserId, user: { isActive: true, jellyfinUserId: user.jellyfinUserId }, durationSeconds: { gt: 0 } },
    _min: { startedAt: true },
  }) : [];
  const discoveries = new Map<string, Date>();
  for (const row of first) {
    const movie = row.kind === "Movie";
    const n = movie ? row.tmdbId : row.seriesTmdbId;
    const date = row._min.startedAt;
    if (!n || !date) continue;
    const k = key(ref(movie ? "movie" : "tv", n));
    const previous = discoveries.get(k);
    if (!previous || previous > date) discoveries.set(k, date);
  }
  const timeline = user.ratings.flatMap(r => r.changes.filter(c => inYear(c.createdAt))
    .map(c => ({ ...ref(r.mediaType, r.tmdbId), stars: c.stars, date: c.createdAt })))
    .sort((a,b) => +a.date - +b.date || key(a).localeCompare(key(b)));
  const last = [...new Map(timeline.map(row => [key(row), row])).values()].sort((a,b) => b.stars - a.stars);
  const favorites = user.favorites.filter(f => inYear(f.createdAt)).map(f => ref(f.mediaType, f.externalId));
  const metadata = await loadMedia([...favorites, ...last], 0);
  const positive = new Set(favorites.map(key));
  for (const row of last) {
    if (row.stars >= 4) positive.add(key(row));
    else positive.delete(key(row));
  }
  const titles = [...positive].flatMap(k => metadata.get(k) ?? []);
  function top(values: { id: number; name: string }[]) {
    const counts = new Map<number, { id: number; name: string; count: number }>();
    for (const {id,name} of values) counts.set(id, { id, name, count: (counts.get(id)?.count ?? 0) + 1 });
    return [...counts.values()].sort((a,b) => b.count - a.count || a.id - b.id).slice(0,5);
  }
  return {
    movies: last.filter(r => r.mediaType === "movie").slice(0,5),
    series: last.filter(r => r.mediaType === "tv").slice(0,5),
    timeline, actors: top(titles.flatMap(t => t.cast)), creators: top(titles.flatMap(creators)),
    genres: top(titles.flatMap(t => t.genres)), missingMetadata: positive.size - titles.length,
    discoveries: [...discoveries].filter(([,date]) => inYear(date)).sort((a,b) => +a[1] - +b[1]),
  };
}
