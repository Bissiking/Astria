import { z } from "zod";
import type { MediaType, SearchResult } from "@/modules/tmdb";
import type { Availability } from "@/modules/media/library-state";
import type { MovieProgress } from "@/lib/movie-progress";

export const catalogPath = { movie: "/films", tv: "/series" } as const;

export const commonGenres = {
  movie: [[28, "Action"], [12, "Aventure"], [16, "Animation"], [35, "Comédie"], [18, "Drame"], [878, "Science-fiction"]],
  tv: [[10759, "Action et aventure"], [16, "Animation"], [35, "Comédie"], [18, "Drame"], [10765, "Science-fiction et fantastique"], [9648, "Mystère"]],
} as const;

export const catalogSorts = { popular: "Popularité", recent: "Plus récents", rated: "Mieux notés" } as const;
export const catalogFilters = z.object({
  q: z.string().trim().max(200).default(""),
  genre: z.coerce.number().int().min(0).max(100_000).default(0),
  year: z.coerce.number().int().min(1870).max(2100).optional(),
  sort: z.enum(["popular", "recent", "rated"]).default("popular"),
});

export type CatalogFilters = z.infer<typeof catalogFilters>;
export type MediaState = { availability: Availability; requested: boolean; movieProgress?: MovieProgress };
export type CatalogPage = SearchResult & { states: Record<string, MediaState> };

export function catalogQuery(filters: CatalogFilters): string {
  const params = new URLSearchParams();
  if (filters.q) params.set("q", filters.q);
  if (filters.genre) params.set("genre", String(filters.genre));
  if (filters.year) params.set("year", String(filters.year));
  if (filters.sort !== "popular") params.set("sort", filters.sort);
  return params.toString();
}

export function catalogHref(type: MediaType, query: string) {
  return `${catalogPath[type]}${query ? `?${query}` : ""}`;
}
