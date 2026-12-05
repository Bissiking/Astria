type ExistingSeriesRequest = { status: string; scopeKey: string; requestedSeasons: readonly number[] };

// Une erreur d'envoi est reprise par l'administration sur la même demande.
export function blocksSeriesScope(status: string) {
  return status !== "REJECTED" && status !== "AVAILABLE" && status !== "CANCELLED";
}

export function coversSeason(request: ExistingSeriesRequest, seasonNumber: number) {
  if (request.requestedSeasons.length) return request.requestedSeasons.includes(seasonNumber);
  return request.scopeKey === "all" || request.scopeKey === `season:${seasonNumber}`;
}

export function seriesRequestOptions<T extends { seasonNumber: number; available?: boolean }>(
  seasons: readonly T[], requests: readonly ExistingSeriesRequest[],
) {
  const relevant = requests.filter((request) => blocksSeriesScope(request.status));
  const remaining = seasons.filter((season) => !season.available && !relevant.some((request) => coversSeason(request, season.seasonNumber)));
  return { remaining, canRequestAll: remaining.length > 0 && !relevant.some((request) => request.scopeKey === "all") };
}
