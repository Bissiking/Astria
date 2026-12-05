import { db } from "@/lib/db";
import type { CatalogFilters, CatalogPage, MediaState } from "@/lib/catalog";
import { catalogMedia, type MediaSummary, type MediaType } from "@/modules/tmdb";
import { blocksSeriesScope } from "@/modules/requests/series-scope";
import { availabilityKey, resolveAvailability } from ".";
import { movieProgressById } from "./movie-progress";

export async function mediaStates(items: Pick<MediaSummary, "tmdbId" | "mediaType">[], userId: string, scope: string) {
  const keys = items.map((item) => availabilityKey(item.mediaType, item.tmdbId));
  if (!items.length) return {};
  const movieIds = items.filter((item) => item.mediaType === "movie").map((item) => item.tmdbId);
  const [available, requests] = await Promise.all([
    resolveAvailability(keys, scope),
    db.request.findMany({
      where: { OR: [
        { mediaType: "MOVIE", userId, tmdbId: { in: movieIds } },
        { mediaType: "SERIES", tmdbId: { in: items.filter((item) => item.mediaType === "tv").map((item) => item.tmdbId) } },
      ], status: { notIn: ["REJECTED", "AVAILABLE"] } },
      select: { mediaType: true, tmdbId: true, status: true },
    }),
  ]);
  const requested = new Set(requests.filter((request) => blocksSeriesScope(request.status))
    .map((request) => availabilityKey(request.mediaType === "MOVIE" ? "movie" : "tv", request.tmdbId)));
  const progress = await movieProgressById(movieIds, scope, available);
  return Object.fromEntries(items.map(({ mediaType, tmdbId }) => {
    const key = availabilityKey(mediaType, tmdbId);
    const state: MediaState = { availability: available.get(key) ?? "unknown", requested: requested.has(key) };
    if (mediaType === "movie") state.movieProgress = progress.get(tmdbId);
    return [key, state];
  }));
}

export async function getCatalogPage(type: MediaType, filters: CatalogFilters, page: number, userId: string, scope: string): Promise<CatalogPage> {
  const result = await catalogMedia(type, filters, page);
  return { ...result, totalPages: Math.min(500, result.totalPages), states: await mediaStates(result.items, userId, scope) };
}
