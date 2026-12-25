import Link from "next/link";
import { Clapperboard, Tv, ListVideo, RefreshCw } from "lucide-react";
import { ActionForm } from "@/components/action-form";
import { watchSummary } from "@/modules/jellyfin/watch-summary";
import type { User } from "@/generated/prisma/client";
import { synchronizeWatch, linkJellyfin } from "./actions";

const date = new Intl.DateTimeFormat("fr-FR", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Paris" });

export async function WatchPanel({ user }: { user: Pick<User, "id" | "jellyfinUserId" | "watchSyncedAt"> }) {
  const summary = user.jellyfinUserId ? await watchSummary(user.id, user.jellyfinUserId) : null;
  const rows = summary?.recent.map((item) => {
    const Icon = item.kind === "Movie" ? Clapperboard : item.kind === "Episode" ? ListVideo : Tv;
    const label = item.kind === "Movie" ? "Film" : item.kind === "Episode" ? "Épisode" : "Série";
    return <li key={item.id} className="flex items-center gap-3 py-3 text-sm">
      <Icon aria-hidden className="size-5 shrink-0 text-accent-foreground" />
      <div className="min-w-0 wrap-anywhere">
        {item.href ? <Link className="font-medium hover:text-accent-foreground hover:underline" href={item.href}>{item.title}</Link> : item.title}
        <p className="mt-1 text-xs text-muted-foreground">{label} · {item.lastPlayedAt ? date.format(item.lastPlayedAt) : "Date inconnue"}{item.playCount > 1 && ` · ${item.playCount} lectures`}</p>
      </div>
    </li>;
  });
  return <section className="portal-panel self-start sm:p-6">
    <h2 className="portal-section-title">Mes lectures Jellyfin</h2>
    {!summary ? <div className="mt-4 space-y-4">
      <p className="text-sm text-muted-foreground">Retrouvez ici vos films et épisodes vus. Astria cherche votre compte Jellyfin avec votre nom Kyros.</p>
      <ActionForm action={linkJellyfin} submitLabel="Relier mon compte Jellyfin">
        <label className="form-label">Nom Jellyfin si différent (facultatif)
          <input className="form-input" name="jellyfinName" maxLength={120} autoComplete="off" />
        </label>
      </ActionForm>
    </div> : <>
      <dl className="my-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {([["Films vus", summary.movies], ["Séries suivies", summary.series], ["Séries vues", summary.completed], ["Épisodes vus", summary.episodes]] as const).map(([label, value]) =>
          <div key={label} className="flex flex-col-reverse"><dt className="text-xs text-muted-foreground">{label}</dt>
            <dd className="text-2xl font-semibold tabular-nums text-accent-foreground">{value}</dd></div>)}
      </dl>
      <h3 className="border-t border-border pt-4 font-medium">Dernières lectures</h3>
      {rows?.length ? <><ul className="divide-y divide-border">{rows.slice(0, 5)}</ul>
        {rows.length > 5 && <details><summary className="portal-link cursor-pointer">Lectures précédentes ({rows.length - 5})</summary>
          <ul className="divide-y divide-border">{rows.slice(5)}</ul></details>}</> :
        <p className="mt-2 text-sm text-muted-foreground">{user.watchSyncedAt ? "Aucune lecture enregistrée." : "En attente de la première synchronisation."}</p>}
      <div className="mt-5 space-y-3 border-t border-border pt-4">
        {user.watchSyncedAt && <p className="text-xs text-muted-foreground">Mis à jour le {date.format(user.watchSyncedAt)}</p>}
        <ActionForm action={synchronizeWatch} submitLabel="Actualiser mes lectures" submitVariant="outline" submitIcon={<RefreshCw aria-hidden />} />
      </div>
    </>}
  </section>;
}
