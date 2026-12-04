// src/modules/requests/series-scope.ts
type ExistingSeriesRequest = { status: string; scopeKey: string; requestedSeasons: readonly number[] };
export function seriesRequestOptions<T extends { seasonNumber: number }>(seasons: readonly T[], requests: readonly ExistingSeriesRequest[]) {
  const relevant = requests.filter((r) => r.status !== "REJECTED");
  const remaining = seasons.filter((season) => !relevant.some((r) =>
    r.requestedSeasons.includes(season.seasonNumber) || (r.scopeKey === "all" && !r.requestedSeasons.length)));
  return { remaining, canRequestAll: remaining.length > 0 && !relevant.some((r) => r.scopeKey === "all" && r.status !== "AVAILABLE") };
}
