import Link from "next/link";
import { Bell, Check, ChevronDown } from "lucide-react";
import { RequestStatusBadge } from "@/components/requests/status-badge";
import { FavoriteButton } from "@/components/requests/favorite-button";
import { RequestButton } from "./request-button";
import { coversSeason, blocksSeriesScope, seriesRequestOptions } from "@/modules/requests/series-scope";
import { seasonAvailability, type LibraryState } from "@/modules/media/library-state";
import { tvSeasonEpisodes, type TvDetails } from "@/modules/tmdb";
import type { RequestStatus } from "@/generated/prisma/client";

type SeriesRequest = { status: RequestStatus; scopeKey: string; requestedSeasons: number[] };

export async function SeriesSeasons({ details, library, requests, selected, returnTo, canRequest, favorites }: {
  details: TvDetails; library: LibraryState; requests: SeriesRequest[]; selected?: number;
  returnTo?: string; canRequest: boolean; favorites: string[];
}) {
  const { tmdbId } = details;
  const fullRequest = requests.find((request) => request.scopeKey === "all" && blocksSeriesScope(request.status));
  const seasons = details.seasons.map((season) => {
    const availability = seasonAvailability(library, season.seasonNumber, season.episodeCount);
    const covering = !availability.available && requests.find((request) => blocksSeriesScope(request.status) && coversSeason(request, season.seasonNumber));
    return { ...season, ...availability, covering };
  });
  const selectedSeason = seasons.find((season) => season.seasonNumber === selected) ??
    seasons.find((season) => season.covering) ?? seasons[0];
  const options = seriesRequestOptions(seasons, requests);
  if (!selectedSeason) return <section id="saisons"><h2 className="portal-section-title">Saisons et épisodes</h2><p className="mt-3 text-sm text-muted-foreground">Aucune saison référencée.</p></section>;

  const episodes = await tvSeasonEpisodes(tmdbId, selectedSeason.seasonNumber).catch(() => null);
  const old = requests.find((request) => request.status === "REJECTED" && coversSeason(request, selectedSeason.seasonNumber));
  const links = [...seasons.slice(0, 3)];
  if (!links.includes(selectedSeason) && links.length) links[links.length - 1] = selectedSeason;
  const others = seasons.filter((season) => !links.includes(season));
  function seasonLink(season: typeof selectedSeason) {
    const query = new URLSearchParams({ saison: String(season.seasonNumber) });
    if (returnTo) query.set("retour", returnTo);
    return <Link key={season.seasonNumber} href={`/media/tv/${tmdbId}?${query}#saisons`} scroll={false} prefetch={false}
      aria-current={season === selectedSeason ? "true" : undefined} className="portal-control">
      {season.name}
      <span className={season.available ? "text-available" : season.covering ? "text-pending" : "text-muted-foreground"}>
        {season.available ? <Check size={13} aria-hidden /> : season.covering ? <Bell size={13} aria-hidden /> : null}
        <span className="sr-only">{season.available ? "Saison disponible. " : season.covering ? "Saison demandée. " : ""}Épisodes disponibles </span>
        {season.availableCount}/{season.episodeCount}
      </span>
    </Link>;
  }

  return <section id="saisons" className="scroll-mt-36 lg:scroll-mt-24">
    <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
      <h2 className="portal-section-title">Saisons et épisodes</h2>
      {fullRequest ? <span className="inline-flex items-center gap-1.5 text-sm font-medium text-pending"><Bell size={15} aria-hidden /> Série complète déjà demandée</span> :
        canRequest && options.canRequestAll && <RequestButton mediaType="tv" tmdbId={tmdbId} allSeasons compact secondary
          label={options.remaining.length === seasons.length ? "Demander la série complète" : "Demander les saisons restantes"} />}
    </div>
    <nav aria-label="Saisons de la série" className="mb-3 flex flex-wrap gap-2">
      {links.map(seasonLink)}
      {others.length > 0 && <details className="relative">
        <summary className="portal-control list-none">Autres saisons <ChevronDown size={14} aria-hidden /></summary>
        <div className="absolute left-0 z-10 mt-1 flex max-h-72 w-max max-w-[80vw] flex-col gap-1 overflow-auto rounded-lg border border-border bg-popover p-2 shadow-lg">
          {others.map(seasonLink)}
        </div>
      </details>}
    </nav>
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-t-lg border border-border bg-secondary px-3 py-2.5">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h3 className="text-sm font-semibold">{selectedSeason.name}</h3>
        <p className="text-xs text-muted-foreground">{selectedSeason.availableCount} sur {selectedSeason.episodeCount} épisodes disponibles</p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {selectedSeason.available ? <span className="inline-flex items-center gap-1.5 text-xs font-medium text-available"><Check size={15} aria-hidden /> Saison disponible</span> :
          selectedSeason.covering ? <>
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-pending"><Bell size={15} aria-hidden />
              {selectedSeason.covering.scopeKey === "all" ? "Incluse dans la demande complète" : "Saison déjà demandée"}
            </span>
            <RequestStatusBadge status={selectedSeason.covering.status} plain />
          </> : <>
            {old && <RequestStatusBadge status={old.status} plain />}
            {canRequest && <RequestButton key={selectedSeason.seasonNumber} mediaType="tv" tmdbId={tmdbId} season={selectedSeason.seasonNumber} compact />}
          </>}
        <FavoriteButton key={selectedSeason.seasonNumber} mediaType="tv" externalId={tmdbId} scopeKey={`season:${selectedSeason.seasonNumber}`}
          saved={favorites.includes(`season:${selectedSeason.seasonNumber}`)} compact />
      </div>
    </div>
    {episodes === null ? <p className="border-b border-border p-3 text-sm text-muted-foreground">Les épisodes n’ont pas pu être chargés. Actualisez la fiche pour réessayer.</p> :
      episodes.length === 0 ? <p className="border-b border-border p-3 text-sm text-muted-foreground">Aucun épisode référencé pour cette saison.</p> :
      <ol aria-label={`Épisodes de la ${selectedSeason.name.toLocaleLowerCase("fr")}`}>
        {episodes.map((episode) => {
          const available = selectedSeason.forced || selectedSeason.observed.has(episode.number);
          return <li key={episode.number} className="grid grid-cols-[2.4rem_minmax(0,1fr)] items-center gap-x-2 gap-y-1 border-b border-border px-3 py-2.5 text-sm sm:grid-cols-[2.4rem_minmax(0,1fr)_auto]">
            <span className="text-xs tabular-nums text-muted-foreground">E{String(episode.number).padStart(2, "0")}</span>
            <span className="font-medium">{episode.name || `Épisode ${episode.number}`}</span>
            <span className={`col-start-2 inline-flex items-center gap-1.5 text-xs sm:col-start-auto ${available ? "text-available" : selectedSeason.covering ? "text-pending" : "text-muted-foreground"}`}>
              {available ? <><Check size={15} aria-hidden />{selectedSeason.forced && !selectedSeason.observed.has(episode.number) ? "Disponibilité forcée" : "Sur Jellyfin"}</> :
                selectedSeason.covering ? <><Bell size={15} aria-hidden />Demandé avec la saison</> :
                library.indexed ? "Indisponible" : "Disponibilité non vérifiée"}
            </span>
          </li>;
        })}
      </ol>}
    {requests.length > 0 && <Link href="/requests" className="portal-link mt-3 inline-block">Voir dans Mes demandes</Link>}
  </section>;
}
