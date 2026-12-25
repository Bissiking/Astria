import { db } from "@/lib/db";
import type { Prisma } from "@/generated/prisma/client";
import { mediaDetails, type MediaDetails, type MediaType } from "@/modules/tmdb";

export type Ref = { mediaType: MediaType; tmdbId: number };
export const key = ({ mediaType, tmdbId }: Ref) => mediaType + ":" + tmdbId;
export const ref = (mediaType: string, tmdbId: number): Ref => {
  if (mediaType !== "movie" && mediaType !== "tv") throw new Error("Type inconnu");
  return { mediaType, tmdbId };
};
const week = 7 * 86400000;

// Seules les métadonnées publiques sont mutualisées entre les comptes.
export async function fetchTasteMedia(input: Ref) {
  const details = await mediaDetails(input.mediaType, input.tmdbId);
  if (details.tmdbId !== input.tmdbId || !details.title) throw new Error("Fiche TMDB incohérente");
  const metadata = JSON.parse(JSON.stringify(details)) as Prisma.InputJsonValue;
  await db.tasteMedia.upsert({
    where: { mediaType_tmdbId: input }, create: { ...input, metadata }, update: { metadata },
  });
  return details;
}

export async function loadMedia(refs: Ref[], budget: number) {
  const unique = [...new Map(refs.map((item) => [key(item), ref(item.mediaType, item.tmdbId)])).values()];
  const rows = await db.tasteMedia.findMany({ orderBy: [{ updatedAt: "asc" }, { mediaType: "asc" }, { tmdbId: "asc" }], where: { OR: (["movie", "tv"] as const).map((mediaType) => ({
    mediaType, tmdbId: { in: unique.filter((item) => item.mediaType === mediaType).map((item) => item.tmdbId) },
  })) } });
  const result = new Map(rows.map((row) => [key(ref(row.mediaType, row.tmdbId)), row.metadata as unknown as MediaDetails]));
  const stale = rows.filter((row) => row.updatedAt.getTime() < Date.now() - week).map((row) => ref(row.mediaType, row.tmdbId));
  const pending = [...unique.filter((item) => !result.has(key(item))), ...stale];
  let failed = 0;
  for (let i = 0; i < Math.min(pending.length, budget); i += 4) {
    await Promise.all(pending.slice(i, Math.min(i + 4, budget)).map(async (item) => {
      try { result.set(key(item), await fetchTasteMedia(item)); }
      catch { failed++; }
    }));
    if (failed >= 3) break;
  }
  if (failed) console.warn("[taste] fiches indisponibles", { failed });
  return result;
}
