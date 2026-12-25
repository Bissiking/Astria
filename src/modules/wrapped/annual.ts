import type { PlaybackSession } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { requireSession } from "@/modules/auth/session";
import { localClock, sourceZone } from "./time";

type Bucket = { seconds: number; sessions: number };
type Ranking = Map<string, Bucket & { name: string | null }>;
const empty = (): Bucket => ({ seconds: 0, sessions: 0 });
function add(bucket: Bucket, seconds: number) {
  bucket.sessions++;
  bucket.seconds += seconds;
}
function rank(map: Ranking, id: string, name: string | null, seconds: number) {
  const entry = map.get(id) ?? { ...empty(), name };
  entry.name ||= name;
  add(entry, seconds);
  map.set(id, entry);
}
function sorted(map: Ranking) {
  return [...map].map(([id, entry]) => ({ id, ...entry }))
    .sort((a, b) => b.seconds - a.seconds || b.sessions - a.sessions || a.id.localeCompare(b.id));
}

// Attribution à la date locale de début. PlayDuration ne dit pas quand ont eu lieu les pauses.
export function summarizeYear(rows: PlaybackSession[], year: number, zone = sourceZone) {
  const clock = localClock(zone);
  const total = empty();
  const months = Array.from({ length: 12 }, empty);
  const weekdays = Array.from({ length: 7 }, empty); // Lundi = 0
  const hours = Array.from({ length: 24 }, empty);
  const days: Ranking = new Map(), movies: Ranking = new Map(), series: Ranking = new Map(), genres: Ranking = new Map();
  const episodes = new Set<string>();
  let uncertainTimes = 0, missingSeries = 0, missingGenres = 0;
  for (const row of rows) {
    if (!row.startedAt && row.sourceZone !== zone) { uncertainTimes++; continue; }
    const local = row.startedAt ? clock(row.startedAt) : row.sourceDate;
    const day = local.slice(0, 10);
    if (Number(day.slice(0, 4)) !== year || row.durationSeconds <= 0) continue;
    if (!row.startedAt) uncertainTimes++;
    const seconds = row.durationSeconds;
    add(total, seconds);
    add(months[Number(local.slice(5, 7)) - 1], seconds);
    add(weekdays[(new Date(day + "T00:00:00Z").getUTCDay() + 6) % 7], seconds);
    add(hours[Number(local.slice(11, 13))], seconds);
    rank(days, day, day, seconds);
    if (row.kind === "Movie") {
      rank(movies, row.tmdbId ? "tmdb:" + row.tmdbId : "jf:" + row.jellyfinItemId, row.title, seconds);
    } else {
      const parent = row.seriesTmdbId ? "tmdb:" + row.seriesTmdbId : row.seriesId ? "jf:" + row.seriesId : null;
      if (parent) rank(series, parent, row.seriesName, seconds);
      else missingSeries++;
      episodes.add(parent && row.seasonNumber != null && row.episodeNumber != null
        ? `${parent}:${row.seasonNumber}:${row.episodeNumber}`
        : row.tmdbId ? "episode:" + row.tmdbId : "jf:" + row.jellyfinItemId);
    }
    if (!row.genres.length) missingGenres++;
    for (const genre of new Set(row.genres)) rank(genres, genre, genre, seconds);
  }
  return {
    year, zone, ...total, distinctMovies: movies.size, distinctEpisodes: episodes.size,
    topMovies: sorted(movies).slice(0, 5), topSeries: sorted(series).slice(0, 5),
    genres: sorted(genres), months, weekdays, hours, activeDays: days.size,
    busiestDay: sorted(days)[0] ?? null, uncertainTimes, missingSeries, missingGenres,
  };
}

// Aucune identité passée par le navigateur. Les deux identifiants doivent encore correspondre.
export async function myWrappedYear(year: number, zone = sourceZone) {
  if (!Number.isInteger(year) || year < 1900 || year > 9998) throw new RangeError("Année invalide");
  const session = await requireSession();
  const user = await db.user.findUniqueOrThrow({ where: { id: session.user.id }, select: { jellyfinUserId: true } });
  if (!user.jellyfinUserId) return null;
  const rows = await db.playbackSession.findMany({
    where: {
      userId: session.user.id, jellyfinUserId: user.jellyfinUserId, user: { isActive: true, jellyfinUserId: user.jellyfinUserId },
      durationSeconds: { gt: 0 },
      OR: [
        { startedAt: { gte: new Date(Date.UTC(year - 1, 11, 31)), lt: new Date(Date.UTC(year + 1, 0, 2)) } },
        { startedAt: null, sourceDate: { startsWith: year + "-" } },
      ],
    },
    orderBy: [{ sourceDate: "asc" }, { jellyfinItemId: "asc" }],
  });
  return summarizeYear(rows, year, zone);
}
