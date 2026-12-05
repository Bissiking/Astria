export type Availability = "available" | "partial" | "missing" | "unknown";
export type SeasonEpisodes = Record<string, number[]>;
export type ExpectedEpisodes = Record<string, number>;

export type LibraryState = {
  indexed: boolean;
  present: boolean;
  episodes: SeasonEpisodes;
  expected: ExpectedEpisodes;
  forced: number[];
};

export function seasonAvailability(library: LibraryState, seasonNumber: number, expected: number) {
  const observed = new Set(library.episodes[seasonNumber] ?? []);
  const forced = library.forced.includes(0) || library.forced.includes(seasonNumber);
  const availableCount = forced && expected > 0
    ? expected
    : [...observed].filter((number) => !expected || number <= expected).length;
  return { observed, forced, availableCount, available: forced || (expected > 0 && availableCount === expected) };
}

export function titleAvailability(library: LibraryState, isSeries: boolean): Availability {
  if (library.forced.includes(0)) return "available";
  if (!isSeries && library.present) return "available";
  if (isSeries) {
    const seasons = Object.entries(library.expected);
    if (seasons.length && seasons.every(([number, count]) => seasonAvailability(library, Number(number), count).available)) return "available";
    if (library.forced.length || Object.values(library.episodes).some((episodes) => episodes.length > 0)) return "partial";
  }
  return library.indexed ? "missing" : "unknown";
}
