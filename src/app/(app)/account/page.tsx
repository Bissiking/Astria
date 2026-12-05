import Link from "next/link";
import { db } from "@/lib/db";
import { requireSession } from "@/modules/auth/session";
import { activeRequestCount, isVip, requestPolicy } from "@/modules/requests/policy";
import { ActionForm } from "@/components/action-form";
import { ChristmasToggle } from "@/components/layout/christmas-toggle";
import { synchronizeWatch, updateFavorite, linkJellyfin } from "./actions";

export const metadata = { title: "Mon compte" };
const date = (value: Date) => new Intl.DateTimeFormat("fr-FR", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Paris" }).format(value);

export default async function AccountPage() {
  const session = await requireSession();
  const userId = session.user.id;
  const [user, media, games, favorites, watched, active, policy] = await Promise.all([
    db.user.findUniqueOrThrow({ where: { id: userId } }),
    db.request.groupBy({ by: ["status"], where: { userId }, _count: true }),
    db.gameRequest.groupBy({ by: ["status"], where: { userId }, _count: true }),
    db.favorite.findMany({ where: { userId }, orderBy: { createdAt: "asc" }, take: 500 }),
    db.watchedItem.findMany({ where: { userId }, orderBy: { lastPlayedAt: { sort: "desc", nulls: "last" } } }),
    activeRequestCount(userId), requestPolicy(),
  ]);
  const counts = [...media, ...games];
  const count = (statuses?: string[]) => counts.filter((row) => !statuses || statuses.includes(row.status)).reduce((sum, row) => sum + row._count, 0);
  const approved = ["APPROVED", "SEARCHING", "RELEASE_SELECTED", "DOWNLOADING", "IMPORTING", "AVAILABLE", "PARTIALLY_AVAILABLE"];
  const stats = [["Demandes au total", count()], ["Approuvées", count(approved)], ["En attente", count(["PENDING"])], ["Refusées", count(["REJECTED"])], ["Disponibles", count(["AVAILABLE"])], ["En erreur", count(["ERROR"])]];
  return <div className="page-shell">
    <h1 className="font-display text-3xl font-bold">Mon compte</h1>
    <p className="mt-3 break-words text-muted-foreground"><span className={isVip(user.roles, user.isVip) ? "vip-name" : undefined}>{user.name || user.nickname || "Mon profil"}</span>{user.email ? ` · ${user.email}` : ""}{isVip(user.roles, user.isVip) ? " · VIP" : ""}</p>
    <div className="mt-3 text-accent-foreground"><ChristmasToggle enabled={user.christmasMode} /></div>
    <section className="settings-section mt-8"><h2 className="font-display text-xl font-semibold">Mes demandes</h2>
      <dl className="grid grid-cols-2 gap-x-8 gap-y-5 sm:grid-cols-3">{stats.map(([label, value]) => <div key={label}><dt className="text-sm text-muted-foreground">{label}</dt><dd className="mt-1 text-2xl font-semibold tabular-nums">{value}</dd></div>)}</dl>
      <p className="text-sm text-muted-foreground">{active} demande(s) en cours · quota {user.requestLimit ?? (isVip(user.roles, user.isVip) ? policy.vipActiveLimit : policy.activeLimit)} (hors permission illimitée).</p>
      <Link className="text-sm text-accent-foreground underline underline-offset-4" href="/requests">Voir le suivi de mes demandes</Link>
    </section>
    <section className="settings-section"><h2 className="font-display text-xl font-semibold">Mes favoris et ma file d’attente</h2>
      <p className="max-w-prose text-sm leading-relaxed text-muted-foreground">Activez la demande automatique pour un favori. Après une demande terminée, le prochain favori pourra partir après {policy.cooldownDays} jour(s), si une place est libre et si la charge reste sous {policy.maxQueueLoad} demandes. Premier départ : au plus tôt {policy.cooldownDays} jour(s) après l’ajout du favori. Les VIP passent en premier, puis les favoris les plus anciens. Les séries complètes restent en priorité basse.</p>
      {!favorites.length ? <p className="text-sm text-muted-foreground">Ajoutez un favori depuis une fiche de film ou de série.</p> : <ul className="divide-y divide-border">{favorites.map((favorite) => <li key={favorite.id} className="flex flex-col justify-between gap-4 py-4 sm:flex-row">
        <div className="min-w-0"><p className="break-words font-medium">{favorite.title}</p><p className="text-xs text-muted-foreground">{favorite.mediaType === "game" ? favorite.platformName : favorite.scopeKey === "all" ? "Toutes les saisons · priorité basse" : favorite.scopeKey.replace("season:", "Saison ").replace("film", "Film")} · {favorite.autoRequest ? "Demande automatique activée" : "Conservé pour plus tard"}</p></div>
        <ActionForm action={updateFavorite} submitLabel="Appliquer"><input type="hidden" name="id" value={favorite.id} /><label className="sr-only" htmlFor={`favorite-${favorite.id}`}>Action pour {favorite.title}</label><select id={`favorite-${favorite.id}`} name="operation" className="form-input" defaultValue={favorite.autoRequest ? "pause" : "queue"}><option value="queue">Activer la demande automatique</option><option value="pause">Garder en favori uniquement</option><option value="remove">Retirer des favoris</option></select></ActionForm>
      </li>)}</ul>}
    </section>
    <section className="settings-section"><h2 className="font-display text-xl font-semibold">Mes lectures Jellyfin</h2>
      <p className="max-w-prose text-sm leading-relaxed text-muted-foreground">Films vus, séries commencées et dernière lecture connue. Jellyfin fournit un état de lecture et un compteur, pas l’historique complet de chaque séance comme Trakt.</p>
      {!user.jellyfinUserId ? <div className="space-y-4">
        <p className="text-sm text-pending">Votre compte Jellyfin n’est pas encore relié. Aucun identifiant à saisir : l’association se fait automatiquement à partir de votre nom Kyros.</p>
        <ActionForm action={linkJellyfin} submitLabel="Relier mon compte Jellyfin">
          <label className="form-label"><span>Nom de compte Jellyfin <span className="text-muted-foreground">(repli si l’association automatique échoue)</span></span>
            <input className="form-input" name="jellyfinName" maxLength={120} autoComplete="off" placeholder="Ex. Mathéo HEMERY" />
          </label>
        </ActionForm>
      </div> : <>
        <p className="text-sm">{watched.filter((w) => w.kind === "Movie").length} films vus · {new Set(watched.flatMap((w) => w.kind === "Series" ? [w.jellyfinItemId] : w.seriesId ? [w.seriesId] : [])).size} séries commencées · {watched.filter((w) => w.kind === "Episode").length} épisodes vus · {watched.filter((w) => w.kind === "Series").length} séries marquées vues</p>
        <p className="text-xs text-muted-foreground">{user.watchSyncedAt ? `Dernière synchronisation : ${date(user.watchSyncedAt)}` : "Aucune synchronisation pour le moment."}</p>
        <ActionForm action={synchronizeWatch} submitLabel="Synchroniser mes lectures" />
        <ul className="divide-y divide-border">{watched.slice(0, 20).map((item) => <li key={item.id} className="flex flex-wrap justify-between gap-2 py-3 text-sm"><span className="break-words">{item.title}</span><span className="text-muted-foreground">{item.lastPlayedAt ? date(item.lastPlayedAt) : "Date de lecture non fournie"} · {item.playCount} lecture(s)</span></li>)}</ul>
      </>}
    </section>
  </div>;
}
