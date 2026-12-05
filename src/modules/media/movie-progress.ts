import { db } from "@/lib/db";
import { nextJellyfinAvailability } from "@/lib/jellyfin-schedule";
import type { MovieProgress } from "@/lib/movie-progress";
import { availabilityKey, resolveAvailability } from ".";
import type { Availability } from "./library-state";

/** Combine les dernières observations Radarr avec le périmètre Jellyfin du lecteur. */
export async function movieProgressById(
  ids: number[], scope: string, knownAvailability?: Map<string, Availability>, now = new Date(),
): Promise<Map<number, MovieProgress>> {
  if (!ids.length) return new Map();
  const observations = await db.radarrMovieObservation.findMany({ where: { tmdbId: { in: ids } } });
  if (!observations.length) return new Map();
  const keys = observations.map(({ tmdbId }) => availabilityKey("movie", tmdbId));
  const availability = knownAvailability ?? await resolveAvailability(keys, scope);
  // Un film déjà indexé à l'échelle du serveur peut être masqué au compte lié.
  const global = scope === "global" ? availability : await resolveAvailability(keys, "global");
  const snapshots = observations.some((movie) => movie.status === "IMPORTED")
    ? await db.jellyfinSnapshot.findMany({ where: { scope: { in: [...new Set([scope, "global"])] } }, select: { syncedAt: true } })
    : [];
  const indexCheckedAt = new Date(Math.min(now.getTime(), ...snapshots.map((snapshot) => snapshot.syncedAt.getTime())));
  const progress = new Map<number, MovieProgress>();
  for (const movie of observations) {
    const key = availabilityKey("movie", movie.tmdbId);
    if (availability.get(key) === "available" || global.get(key) === "available") continue;
    if (movie.status === "DOWNLOADING") {
      progress.set(movie.tmdbId, { kind: "downloading" });
    } else {
      const expectedAt = movie.importedAt && availability.get(key) === "missing" && global.get(key) === "missing"
        ? nextJellyfinAvailability(movie.importedAt, indexCheckedAt) : undefined;
      progress.set(movie.tmdbId, expectedAt && expectedAt >= now
        ? { kind: "scheduled", expectedAt: expectedAt.toISOString() }
        : { kind: "waiting-index" });
    }
  }
  return progress;
}
