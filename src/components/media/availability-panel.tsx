import { Check, Clock3, Download } from "lucide-react";
import { ActionForm } from "@/components/action-form";
import { changeAvailability } from "@/app/(app)/media/[type]/[id]/actions";
import type { Availability, LibraryState } from "@/modules/media";
import type { MediaType, TvDetails } from "@/modules/tmdb";
import { availabilityLabel } from "./media-card";
import { movieProgressLabel, type MovieProgress } from "@/lib/movie-progress";

export function AvailabilityPanel({ availability, movieProgress, library, type, tmdbId, admin, seasons }: {
  availability: Availability; library: LibraryState; type: MediaType; tmdbId: number;
  movieProgress?: MovieProgress; admin: boolean; seasons?: TvDetails["seasons"];
}) {
  const root = type === "movie" ? "Film" : "Série entière";
  const forcedSeasons = library.forced;
  return <aside className="portal-panel self-start" aria-labelledby="availability-heading">
    <h2 id="availability-heading" className="text-base font-semibold">Dans Jellyfin</h2>
    <p className={`mt-1 flex items-start gap-1.5 text-sm ${availability === "available" || availability === "partial" ? "text-available" : movieProgress ? "text-pending" : "text-muted-foreground"}`}>
      {(availability === "available" || availability === "partial") && <Check size={15} aria-hidden />}
      {movieProgress?.kind === "downloading" && <Download size={15} className="mt-0.5 shrink-0" aria-hidden />}
      {movieProgress && movieProgress.kind !== "downloading" && <Clock3 size={15} className="mt-0.5 shrink-0" aria-hidden />}
      {movieProgress ? movieProgressLabel(movieProgress) : availabilityLabel(availability)}
    </p>
    {forcedSeasons.length > 0 && <p className="mt-2 text-xs text-pending">Disponibilité ajustée par l’administration.</p>}
    {type === "tv" && <p className="mt-2 text-sm leading-relaxed text-muted-foreground">Le détail de la disponibilité figure dans la liste des épisodes.</p>}
    {admin && <section className="mt-4 space-y-3 border-t border-border pt-4">
      <h3 className="font-semibold">Administration</h3>
      {(!forcedSeasons.includes(0) || seasons?.some((season) => !forcedSeasons.includes(season.seasonNumber))) &&
        <ActionForm action={changeAvailability} className="space-y-2" submitLabel="Forcer la disponibilité">
          <input type="hidden" name="mediaType" value={type} />
          <input type="hidden" name="tmdbId" value={tmdbId} />
          <input type="hidden" name="operation" value="add" />
          {seasons ? <label className="form-label text-xs">Périmètre<select name="seasonNumber" className="form-input">
            {!forcedSeasons.includes(0) && <option value="0">{root}</option>}
            {seasons.filter((season) => !forcedSeasons.includes(season.seasonNumber)).map((season) => <option key={season.seasonNumber} value={season.seasonNumber}>{season.name}</option>)}
          </select></label> : <input name="seasonNumber" type="hidden" value="0" />}
        </ActionForm>}
      {forcedSeasons.length > 0 && <ActionForm action={changeAvailability} className="space-y-2" submitLabel="Retirer le forçage">
        <input type="hidden" name="mediaType" value={type} />
        <input type="hidden" name="tmdbId" value={tmdbId} />
        <input type="hidden" name="operation" value="remove" />
        {type === "tv" ? <label className="form-label text-xs">Forçage actif<select name="seasonNumber" className="form-input">
          {forcedSeasons.map((number) => <option key={number} value={number}>{number === 0 ? root : seasons?.find((season) => season.seasonNumber === number)?.name ?? `Saison ${number}`}</option>)}
        </select></label> : <input name="seasonNumber" type="hidden" value="0" />}
      </ActionForm>}
    </section>}
  </aside>;
}
