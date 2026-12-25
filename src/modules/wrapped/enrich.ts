import { db } from "@/lib/db";
import { libraryScope } from "@/modules/media";
import { guid, readItems, type Item } from "./reporting";

function tmdb(item?: Item) {
  const id = Object.entries(item?.ProviderIds ?? {}).find(([name]) => name.toLowerCase() === "tmdb")?.[1];
  return id && /^[1-9]\d*$/.test(id) && Number(id) <= 2147483647 ? Number(id) : null;
}

export async function enrich(owner: string, mediaIds: string[]) {
  const items = new Map<string, Item>();
  let errors = 0;
  async function load(ids: string[]) {
    const unique = [...new Set(ids)];
    for (let i = 0; i < unique.length; i += 50) {
      try {
        for (const item of await readItems(owner, unique.slice(i, i + 50))) items.set(guid(item.Id), item);
      } catch {
        // Une panne de métadonnées ne doit pas faire perdre les séances.
        errors++;
        break;
      }
    }
  }
  await load(mediaIds);
  const parents = [...items.values()].flatMap((item) => {
    if (!item.SeriesId) return [];
    try { return [guid(item.SeriesId)]; }
    catch { errors++; item.SeriesId = null; return []; }
  });
  await load(parents);
  const index = await db.jellyfinTitle.findMany({
    where: { scope: libraryScope(owner), jellyfinIds: { hasSome: [...mediaIds, ...parents] } },
    select: { key: true, jellyfinIds: true },
  });
  const indexed = new Map<string, number>();
  for (const { key, jellyfinIds } of index) {
    const [type, id] = key.split(":");
    if (Number(id) <= 2147483647) for (const value of jellyfinIds) indexed.set(type + ":" + value, Number(id));
  }
  return {
    errors,
    metadata(id: string, kind: string, title: string) {
      const item = items.get(id)?.Type === kind ? items.get(id) : undefined;
      const seriesId = kind === "Episode" && item?.SeriesId ? guid(item.SeriesId) : null;
      const series = seriesId && items.get(seriesId)?.Type === "Series" ? items.get(seriesId) : undefined;
      // Format du titre v19. « 00 » sert aussi de valeur inconnue et ne prouve aucun numéro.
      const label = kind === "Episode" ? /^(.+?) - s(\d{2,6})e(\d{2,6}) - /i.exec(title) : null;
      return {
        tmdbId: tmdb(item) ?? (kind === "Movie" ? indexed.get("movie:" + id) : null) ?? null,
        seriesId, seriesName: series?.Name ?? item?.SeriesName ?? label?.[1] ?? null,
        seriesTmdbId: seriesId ? tmdb(series) ?? indexed.get("tv:" + seriesId) ?? null : null,
        seasonNumber: kind === "Episode" ? item?.ParentIndexNumber ?? (Number(label?.[2]) || null) : null,
        episodeNumber: kind === "Episode" ? item?.IndexNumber ?? (Number(label?.[3]) || null) : null,
        genres: [...new Set(series?.Genres?.length ? series.Genres : item?.Genres ?? [])],
      };
    },
  };
}
