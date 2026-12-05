import type { LibraryItem } from "./client";
import type { ExpectedEpisodes, SeasonEpisodes } from "@/modules/media/library-state";

export type IndexedTitle = { key: string; jellyfinIds: string[]; episodes: SeasonEpisodes; expected: ExpectedEpisodes };

function providerKey(item: LibraryItem): string | undefined {
  const provider = item.Type === "MusicAlbum" ? "deezer" : "tmdb";
  const id = Object.entries(item.ProviderIds ?? {}).find(([name]) => name.toLowerCase() === provider)?.[1];
  if (!id || !/^[1-9]\d*$/.test(id)) return;
  return `${item.Type === "Movie" ? "movie" : item.Type === "Series" ? "tv" : "album"}:${id}`;
}

export function indexTitles(items: LibraryItem[]): IndexedTitle[] {
  const titles = new Map<string, IndexedTitle>();
  const seriesById = new Map<string, IndexedTitle>();
  const seasonsById = new Map<string, LibraryItem>();
  const real = items.filter((item) => !item.IsVirtualItem && item.LocationType !== "Virtual");

  for (const item of real) {
    if (item.Type === "Season") seasonsById.set(item.Id, item);
    if (item.Type === "Season" || item.Type === "Episode") continue;
    const key = providerKey(item);
    if (!key) continue;
    const title = titles.get(key) ?? { key, jellyfinIds: [], episodes: {}, expected: {} };
    title.jellyfinIds.push(item.Id);
    titles.set(key, title);
    if (item.Type === "Series") seriesById.set(item.Id, title);
  }

  for (const item of seasonsById.values()) {
    const title = item.SeriesId && seriesById.get(item.SeriesId);
    if (title && item.IndexNumber != null && item.IndexNumber >= 0) title.episodes[item.IndexNumber] ??= [];
  }

  const episodeSets = new Map<IndexedTitle, Map<number, Set<number>>>();
  for (const item of real) {
    if (item.Type !== "Episode" || !item.IndexNumber || item.IndexNumber < 1) continue;
    const parent = item.SeasonId ? seasonsById.get(item.SeasonId) : undefined;
    const seriesId = item.SeriesId ?? parent?.SeriesId;
    const title = seriesId ? seriesById.get(seriesId) : undefined;
    const season = item.ParentIndexNumber ?? parent?.IndexNumber;
    if (!title || season == null || season < 0) continue;
    const bySeason = episodeSets.get(title) ?? new Map<number, Set<number>>();
    const numbers = bySeason.get(season) ?? new Set<number>();
    const end = Math.min(item.IndexNumber + 1000, Math.max(item.IndexNumber, item.IndexNumberEnd ?? 0));
    for (let number = item.IndexNumber; number <= end; number++) numbers.add(number);
    bySeason.set(season, numbers);
    episodeSets.set(title, bySeason);
  }
  for (const [title, seasons] of episodeSets) {
    for (const [season, episodes] of seasons) title.episodes[season] = [...episodes].sort((a, b) => a - b);
  }
  return [...titles.values()];
}
