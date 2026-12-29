import Link from "next/link";
import { requireSession } from "@/modules/auth/session";
import { can } from "@/modules/permissions";
import { scopeForSubject } from "@/modules/media";
import { mediaStates } from "@/modules/media/catalog";
import { recommendations } from "@/modules/taste/recommendations";
import { key } from "@/modules/taste/media";
import { MediaCard, availabilityLabel } from "@/components/media/media-card";
import { CatalogAttribution } from "@/components/media/catalog-attribution";
import { ActionForm } from "@/components/action-form";
import { changeSuggestion } from "../account/actions";

export const metadata = { title: "Pour vous" };

function Interest({ mediaType, tmdbId, restore = false }: { mediaType: string; tmdbId: number; restore?: boolean }) {
  return <ActionForm action={changeSuggestion} submitVariant="ghost" submitLabel={restore ? "Rétablir" : "Pas intéressé"} className="mt-auto -ml-3 pt-1">
    <input type="hidden" name="mediaType" value={mediaType} />
    <input type="hidden" name="tmdbId" value={tmdbId} />
    <input type="hidden" name="operation" value={restore ? "restore" : "hide"} />
  </ActionForm>;
}

export default async function DiscoverPage() {
  const { user } = await requireSession();
  const identity = { subject: user.sub, roles: user.roles ?? [] };
  const [selection, scope, movie, tv] = await Promise.all([
    recommendations(user.id), scopeForSubject(user.sub), can(identity, "request.movie"), can(identity, "request.series"),
  ]);
  const items = [...selection.movie, ...selection.tv].map(entry => entry.item);
  const states = await mediaStates(items, scope);
  return <div className="page-shell pb-16">
    <h1 className="portal-title">Pour vous</h1>
    <p className="mt-3 max-w-2xl text-sm text-muted-foreground">{selection.refreshing && !selection.personalized ?
      "Notez un film ou une série pour affiner vos prochaines suggestions." : selection.personalized ?
      "L’affinité sur 100 mesure les points communs avec vos goûts. Vos notes privées comptent aussi." :
      "Découvrez les tendances de la semaine. Notez un titre ou ajoutez un cœur pour personnaliser cette sélection."}</p>
    {selection.updatedAt && <p className="mt-2 text-xs text-muted-foreground">
      Sélection du {selection.updatedAt.toLocaleString("fr-FR", { timeZone: "Europe/Paris", dateStyle: "medium", timeStyle: "short" })}
      {selection.refreshing && " · Actualisation au prochain passage"}
    </p>}
    {!!selection.dismissals.length && <details className="mt-4 max-w-xl text-sm">
      <summary className="cursor-pointer text-accent-foreground">Titres masqués ({selection.dismissals.length})</summary>
      {selection.dismissals.map(d => <div key={d.mediaType + d.tmdbId} className="flex items-center justify-between gap-4 border-b border-border">
        {d.title} · {d.mediaType === "movie" ? "Film" : "Série"}
        <Interest mediaType={d.mediaType} tmdbId={d.tmdbId} restore />
      </div>)}
    </details>}
    {!items.length && <div className="mt-8 space-y-3">
      <p>{selection.updatedAt ? "Vous avez parcouru cette sélection." : "Votre première sélection sera préparée lors du prochain passage du moteur de recommandations."}</p>
      <p className="flex gap-5"><Link className="portal-link" href="/films">Explorer les films</Link>
        <Link className="portal-link" href="/series">Explorer les séries</Link></p>
    </div>}
    {(["movie", "tv"] as const).map(type => selection[type].length > 0 && <section key={type} className="mt-8">
      <h2 className="portal-section-title">{type === "movie" ? "Films" : "Séries"}</h2>
      <ul className="mt-4 grid grid-cols-2 gap-x-4 gap-y-7 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
        {selection[type].map(({ item, score, reason }) => {
          const state = states[key(item)];
          const requestable = state.availability === "missing" && (type === "movie" ? movie : tv);
          return <li key={item.tmdbId} className="flex min-w-0 flex-col text-xs">
            <MediaCard item={item} {...state} className="w-full" />
            {state.availability !== "partial" && !state.movieProgress &&
              <p className="mt-1 text-muted-foreground">{state.availability === "available" ? "Sur Jellyfin" :
                state.requested ? "Demande en cours" : requestable ? "À demander sur la fiche" : availabilityLabel(state.availability)}</p>}
            {score !== null && <strong className="mt-3 text-accent-foreground">Affinité {score}/100</strong>}
            <p className="mt-1 leading-relaxed">{reason}</p>
            <Interest mediaType={type} tmdbId={item.tmdbId} />
          </li>;
        })}
      </ul>
    </section>)}
    <CatalogAttribution />
  </div>;
}
