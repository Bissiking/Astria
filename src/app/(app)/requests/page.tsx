import Image from "next/image";
import Link from "next/link";
import { Inbox } from "lucide-react";
import { db } from "@/lib/db";
import { toRouteMediaType } from "@/lib/media-type";
import { isSectionEnabled } from "@/lib/sections";
import { requireSession } from "@/modules/auth/session";
import { getDictionary } from "@/lib/i18n";
import { RequestStatusBadge } from "@/components/requests/status-badge";
import { Button } from "@/components/ui/button";
import { scopeForSubject } from "@/modules/media";
import { movieProgressById } from "@/modules/media/movie-progress";

export const metadata = {
  title: "Mes demandes",
};

const DATE_FORMAT = new Intl.DateTimeFormat("fr-FR", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Europe/Paris",
});

export default async function RequestsPage() {
  const t = getDictionary();
  const session = await requireSession();

  const mediaRequests = await db.request.findMany({
    where: { userId: session.user.id },
    orderBy: { createdAt: "desc" },
    take: 100,
  });
  const gameRequests = await db.gameRequest.findMany({ where: { userId: session.user.id }, orderBy: { createdAt: "desc" }, take: 100 });
  const movieProgress = await movieProgressById(
    mediaRequests.filter((request) => request.mediaType === "MOVIE").map((request) => request.tmdbId),
    await scopeForSubject(session.user.sub),
  );
  // Sections Jeux et Musique coupées en production : leurs demandes restent
  // visibles dans le suivi, mais rendues sans lien mort.
  const gamesHref = isSectionEnabled("games") ? "/games" : null;
  const requests = [...mediaRequests.map((r) => {
    const isAlbum = r.mediaType === "ALBUM";
    const href = isAlbum
      ? (isSectionEnabled("music") ? `/music/${r.tmdbId}` : null)
      : `/media/${toRouteMediaType(r.mediaType)}/${r.tmdbId}`;
    const scope = r.mediaType === "SERIES"
      ? r.scopeKey === "all" ? "Toutes les saisons" : `Saison ${r.requestedSeasons.join(", ")}`
      : isAlbum ? "Album" : "Film";
    return { ...r, href, scope, isAlbum, movieProgress: r.mediaType === "MOVIE" ? movieProgress.get(r.tmdbId) : undefined };
  }), ...gameRequests.map((r) => ({ ...r, href: gamesHref, posterPath: null, year: null, scope: `Jeu · ${r.platformName}`, isAlbum: false, movieProgress: undefined }))].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());

  return (
    <div className="mx-auto max-w-[1600px] px-4 pb-20 pt-8 sm:px-6 lg:px-8">
      <div className="mb-6 space-y-1">
        <h1 className="font-display text-2xl font-semibold tracking-tight">{t.nav.requests}</h1>
        <p className="text-sm text-muted-foreground">
          {requests.length} demande{requests.length > 1 ? "s" : ""}
        </p>
      </div>

      {requests.length === 0 ? (
        <div className="flex flex-col items-center gap-4 rounded-2xl border border-border/70 bg-card/60 px-6 py-16 text-center">
          <Inbox aria-hidden="true" className="size-8 text-muted-foreground" />
          <div className="space-y-1">
            <p className="font-medium">Aucune demande pour le moment</p>
            <p className="text-sm text-muted-foreground">
              Cherchez un film ou une série et lancez votre première demande.
            </p>
          </div>
          <Button asChild>
            <Link href="/search">Rechercher un contenu</Link>
          </Button>
        </div>
      ) : (
        <ul className="divide-y divide-border/70 rounded-2xl border border-border/70 bg-card/60">
          {requests.map((request) => {
            const className = "flex flex-wrap items-center gap-4 px-4 py-3 transition-colors hover:bg-accent/40 sm:flex-nowrap sm:px-5";
            const row = (
              <>
                <div className="relative aspect-[2/3] w-11 shrink-0 overflow-hidden rounded-md border border-border/60 bg-background">
                  {request.posterPath ? (
                    <Image
                      src={request.isAlbum ? request.posterPath : `https://image.tmdb.org/t/p/w185${request.posterPath}`}
                      alt=""
                      fill
                      sizes="44px"
                      className="object-cover"
                    />
                  ) : null}
                </div>

                <div className="min-w-0 flex-1">
                  <p className="break-words text-sm font-medium">{request.title}</p>
                  <p className="text-xs text-muted-foreground">
                    {request.year ? `${request.year} · ` : ""}
                    {DATE_FORMAT.format(request.createdAt)}
                  </p>
                  <p className="text-xs text-muted-foreground">{request.scope} · {request.priority === 10 ? "Priorité basse" : request.priority >= 200 ? "Priorité VIP" : "Priorité normale"}</p>
                  {request.rejectionReason && <p className="mt-1 text-xs text-failure">{request.rejectionReason}</p>}
                </div>

                <RequestStatusBadge status={request.status} movieProgress={request.movieProgress} />
              </>
            );
            return (
              <li key={request.id}>
                {request.href ? (
                  <Link href={request.href} className={className}>{row}</Link>
                ) : (
                  <div className={className}>{row}</div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
