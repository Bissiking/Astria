import { cache } from "react";
import { db } from "@/lib/db";
import type { RouteMediaType } from "@/lib/media-type";
import type { Prisma } from "@/generated/prisma/client";
import { titleAvailability, type Availability, type ExpectedEpisodes, type LibraryState, type SeasonEpisodes } from "./library-state";

export type { Availability, LibraryState };
export type AvailabilityKey = string;
export const availabilityKey = (mediaType: RouteMediaType, id: number): AvailabilityKey => `${mediaType}:${id}`;
export const libraryScope = (jellyfinUserId?: string | null) => jellyfinUserId ? `user:${jellyfinUserId}` : "global";

export const scopeForSubject = cache(async (subject: string) => {
  const user = await db.user.findUniqueOrThrow({ where: { subject }, select: { jellyfinUserId: true } });
  return libraryScope(user.jellyfinUserId);
});

export async function readLibrary(keys: readonly AvailabilityKey[], scope = "global", tx: Prisma.TransactionClient = db) {
  if (!keys.length) return new Map<AvailabilityKey, LibraryState>();
  const [snapshot, titles, overrides] = await Promise.all([
    tx.jellyfinSnapshot.findUnique({ where: { scope }, select: { scope: true } }),
    tx.jellyfinTitle.findMany({ where: { scope, key: { in: [...keys] } } }),
    tx.availabilityOverride.findMany({ where: { key: { in: [...keys] } } }),
  ]);
  const byKey = new Map(titles.map((title) => [title.key, title]));
  const forcedByKey = new Map<string, number[]>();
  for (const { key, seasonNumber } of overrides) {
    const seasons = forcedByKey.get(key) ?? [];
    seasons.push(seasonNumber);
    forcedByKey.set(key, seasons);
  }
  return new Map(keys.map((key) => {
    const title = byKey.get(key);
    const state: LibraryState = {
      indexed: Boolean(snapshot),
      present: Boolean(title),
      episodes: (title?.episodes ?? {}) as SeasonEpisodes,
      expected: (title?.expected ?? {}) as ExpectedEpisodes,
      forced: forcedByKey.get(key) ?? [],
    };
    return [key, state];
  }));
}

export async function libraryState(mediaType: RouteMediaType, id: number, scope = "global", tx: Prisma.TransactionClient = db) {
  const key = availabilityKey(mediaType, id);
  return (await readLibrary([key], scope, tx)).get(key)!;
}

export const resolveAvailability = cache(async (keys: AvailabilityKey[], scope = "global"): Promise<Map<AvailabilityKey, Availability>> => {
  const states = await readLibrary(keys, scope);
  return new Map([...states].map(([key, state]) => [key, titleAvailability(state, key.startsWith("tv:"))]));
});

export async function availabilityOf(mediaType: RouteMediaType, id: number, scope = "global"): Promise<Availability> {
  return titleAvailability(await libraryState(mediaType, id, scope), mediaType === "tv");
}
