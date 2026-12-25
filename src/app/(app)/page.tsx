import Image from "next/image";
import Link from "next/link";
import { ChevronRight, Snowflake } from "lucide-react";
import { db } from "@/lib/db";
import { toRouteMediaType } from "@/lib/media-type";
import { requireSession } from "@/modules/auth/session";
import { can } from "@/modules/permissions";
import { allGenres, trending, type MediaSummary } from "@/modules/tmdb";
import { libraryScope } from "@/modules/media";
import { mediaStates } from "@/modules/media/catalog";
import { Hero } from "@/components/home/hero";
import { MediaCard } from "@/components/media/media-card";
import { CatalogAttribution } from "@/components/media/catalog-attribution";
import { RequestStatusBadge } from "@/components/requests/status-badge";
import { ChristmasToggle } from "@/components/layout/christmas-toggle";

export const metadata = { title: "Accueil" };

export default async function HomePage() {
  const session = await requireSession();
  const identity = { subject: session.user.sub, roles: session.user.roles ?? [] };
  const userId = session.user.id;
  const [user, recent, canRequest, movie, tv, movieGenres, tvGenres] = await Promise.all([
    db.user.findUniqueOrThrow({ where: { id: userId }, select: { jellyfinUserId: true, christmasMode: true } }),
    db.request.findMany({ where: { userId, mediaType: { in: ["MOVIE", "SERIES"] } }, orderBy: { createdAt: "desc" }, take: 3 }),
    can(identity, "request.movie"),
    trending("movie").catch(() => null),
    trending("tv").catch(() => null),
    allGenres("movie").catch(() => []),
    allGenres("tv").catch(() => []),
  ]);
  const genres = { movie: new Map(movieGenres), tv: new Map(tvGenres) };
  const mixed = new Map<string, MediaSummary>();
  for (let i = 0; i < 6; i++) {
    for (const item of [movie?.items[i], tv?.items[i]]) if (item) mixed.set(`${item.mediaType}:${item.tmdbId}`, item);
    if (mixed.size >= 6) break;
  }
  const trends = [...mixed.values()].slice(0, 6);
  const feature = movie?.items.find((item) => item.backdropPath) ?? trends.find((item) => item.backdropPath) ?? trends[0];
  const recentTitles = recent.map((request) => ({
    mediaType: request.mediaType === "MOVIE" ? "movie" as const : "tv" as const, tmdbId: request.tmdbId,
  }));
  const states = await mediaStates([...trends, ...recentTitles, ...(feature ? [feature] : [])], libraryScope(user.jellyfinUserId));
  const heroState = feature && states[`${feature.mediaType}:${feature.tmdbId}`];
  // Un film déjà demandé reste visible dans le suivi, quel que soit son statut.
  const movieRequest = feature?.mediaType === "movie" && await db.request.count({ where: { userId, mediaType: "MOVIE", tmdbId: feature.tmdbId } });

  return <div className="portal-shell pb-8 pt-6 sm:pt-8">
    {user.christmasMode && <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-pending/25 bg-pending/5 px-3 text-sm text-pending">
      <span className="inline-flex items-center gap-2 font-semibold"><Snowflake size={15} aria-hidden /> Mode Noël</span>
      <ChristmasToggle enabled banner />
    </div>}
    <div className="portal-columns">
      {feature ? <Hero item={feature} genres={feature.genreIds.flatMap((id) => genres[feature.mediaType].get(id) ?? [])}
        christmas={user.christmasMode} pending={feature.mediaType === "movie" && heroState?.requested && heroState.availability !== "available"}
        requestable={feature.mediaType === "movie" && canRequest && !movieRequest && heroState?.availability !== "available"} /> :
        <section className="flex min-h-60 flex-col justify-center gap-3 rounded-xl border border-border bg-card px-6 py-10 sm:px-10">
          <h1 className="portal-title">Accueil</h1>
          <p className="text-muted-foreground">Le catalogue est indisponible pour le moment.</p>
        </section>}
      <aside className="portal-panel space-y-4" aria-labelledby="home-requests">
        <h2 id="home-requests" className="portal-section-title">Mes demandes</h2>
        {recent.length ? <ul className="divide-y divide-border">{recent.map((request) => <li key={request.id} className="py-3 first:pt-0">
          <Link className="flex items-start gap-3 rounded hover:text-accent-foreground" href={`/media/${toRouteMediaType(request.mediaType)}/${request.tmdbId}`}>
            <span className="relative aspect-[2/3] w-10 shrink-0 overflow-hidden rounded bg-secondary">
              {request.posterPath && <Image src={`https://image.tmdb.org/t/p/w185${request.posterPath}`} alt="" fill sizes="40px" className="object-cover" />}
            </span>
            <span className="min-w-0">
              <strong className="line-clamp-1 text-sm">{request.title}</strong>
              <span className="my-0.5 block text-xs text-muted-foreground">{request.mediaType === "MOVIE" ? "Film" : request.scopeKey === "all" ? "Série complète" : `Saison ${request.requestedSeasons.join(", ")}`}</span>
              <RequestStatusBadge status={request.status} movieProgress={request.mediaType === "MOVIE" ? states[`movie:${request.tmdbId}`]?.movieProgress : undefined} plain />
            </span>
          </Link>
        </li>)}</ul> : <p className="text-sm text-muted-foreground">Vos dernières demandes apparaîtront ici.</p>}
        <Link className="portal-link flex items-center gap-1.5 border-t border-border pt-3" href="/requests">Voir le suivi <ChevronRight size={14} aria-hidden /></Link>
      </aside>
    </div>
    <section className="mt-7" aria-labelledby="trending">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h2 id="trending" className="portal-section-title">Tendances de la semaine</h2>
        <div className="flex gap-4">
          <Link className="portal-link inline-flex items-center gap-1" href="/films">Tous les films <ChevronRight size={13} aria-hidden /></Link>
          <Link className="portal-link inline-flex items-center gap-1" href="/series">Toutes les séries <ChevronRight size={13} aria-hidden /></Link>
        </div>
      </div>
      {trends.length ? <div className="portal-grid home-trends">{trends.map((item) => {
        const key = `${item.mediaType}:${item.tmdbId}`;
        return <MediaCard key={key} item={item} availability={states[key]?.availability ?? "unknown"} requested={states[key]?.requested}
          movieProgress={states[key]?.movieProgress} genre={genres[item.mediaType].get(item.genreIds[0])} className="w-full" />;
      })}</div> : <p className="text-sm text-muted-foreground">Aucune tendance à afficher pour le moment.</p>}
    </section>
    {!user.christmasMode && <div className="mt-7 flex justify-end border-t border-border pt-2 text-muted-foreground"><ChristmasToggle enabled={false} /></div>}
    <CatalogAttribution />
  </div>;
}
