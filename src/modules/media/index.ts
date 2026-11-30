import { cache } from "react";
import { jellyfin, jellyfinConfigured } from "@/modules/jellyfin/client";

export type Availability = "available" | "missing" | "unknown";

export type AvailabilityKey = string;

export function availabilityKey(mediaType: "movie" | "tv" | "album", id: number): AvailabilityKey {
  return `${mediaType}:${id}`;
}

/**
 * État de disponibilité d'un ensemble de contenus dans la bibliothèque Jellyfin.
 * Une lecture unique de la bibliothèque est partagée par render (memoïsation React),
 * et toute erreur devient « unknown » : Jellyfin ne casse jamais l'affichage.
 */
export const resolveAvailability = cache(
  async (keys: AvailabilityKey[]): Promise<Map<AvailabilityKey, Availability>> => {
    const result = new Map<AvailabilityKey, Availability>();

    if (!jellyfinConfigured()) {
      for (const key of keys) result.set(key, "unknown");
      return result;
    }

    const hasMedia = keys.some((key) => !key.startsWith("album:"));
    const hasMusic = keys.some((key) => key.startsWith("album:"));

    let library = new Set<string>();
    let musicLibrary = new Set<string>();
    try {
      if (hasMedia) library = await jellyfin().tmdbIds();
      if (hasMusic) musicLibrary = await jellyfin().musicIds();
    } catch (error) {
      console.warn("[media] bibliothèque Jellyfin indisponible", error);
      for (const key of keys) result.set(key, "unknown");
      return result;
    }

    for (const key of keys) {
      const source = key.startsWith("album:") ? musicLibrary : library;
      result.set(key, source.has(key) ? "available" : "missing");
    }
    return result;
  },
);

export async function availabilityOf(
  mediaType: "movie" | "tv" | "album",
  id: number,
): Promise<Availability> {
  const map = await resolveAvailability([availabilityKey(mediaType, id)]);
  return map.get(availabilityKey(mediaType, id)) ?? "unknown";
}