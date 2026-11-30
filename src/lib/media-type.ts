import type { MediaType } from "@/generated/prisma/client";

/** Type de média dans les URLs et les appels d'API. */
export type RouteMediaType = "movie" | "tv" | "album";

/** `movie`/`tv`/`album` → enum Prisma (`MOVIE`/`SERIES`/`ALBUM`). */
export function toDbMediaType(type: RouteMediaType): MediaType {
  return type === "tv" ? "SERIES" : type === "album" ? "ALBUM" : "MOVIE";
}

/** Enum Prisma (`MOVIE`/`SERIES`/`ALBUM`) → type d'URL. */
export function toRouteMediaType(type: MediaType): RouteMediaType {
  return type === "SERIES" ? "tv" : type === "ALBUM" ? "album" : "movie";
}