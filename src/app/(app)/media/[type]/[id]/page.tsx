import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Bell, Check, ChevronDown, ChevronRight, UserRound } from "lucide-react";
import { db } from "@/lib/db";
import { catalogPath } from "@/lib/catalog";
import { toDbMediaType } from "@/lib/media-type";
import { requireSession } from "@/modules/auth/session";
import { can } from "@/modules/permissions";
import { TmdbError, backdropUrl, mediaDetails, posterUrl, profileUrl, type TvDetails } from "@/modules/tmdb";
import { availabilityKey, libraryState, scopeForSubject } from "@/modules/media";
import { movieProgressById } from "@/modules/media/movie-progress";
import { titleAvailability } from "@/modules/media/library-state";
import { PendingMovieButton, PendingMoviePoster } from "@/components/media/pending-movie";
import { movieRequestWhere, CLOSED_STATUSES } from "@/modules/requests/policy";
import { RequestButton } from "@/components/media/request-button";
import { RequestStatusBadge } from "@/components/requests/status-badge";
import { ratingSummary } from "@/modules/taste/preferences";
import { TmdbScore } from "@/components/media/tmdb-score";
import { PersonalRating } from "@/components/media/personal-rating";
import { FavoriteButton } from "@/components/requests/favorite-button";
import { SeriesSeasons } from "@/components/media/series-seasons";
import { AvailabilityPanel } from "@/components/media/availability-panel";
import { buttonVariants } from "@/components/ui/button";
import type { RequestStatus } from "@/generated/prisma/client";

type Params = { type: string; id: string };
type Search = { saison?: string; retour?: string };

export async function generateMetadata({ params }: { params: Promise<Params> }) {
  const { type, id } = await params;
  if (type !== "movie" && type !== "tv") return { title: "Contenu" };
  try { return { title: (await mediaDetails(type, Number(id))).title }; }
  catch { return { title: "Contenu" }; }
}

function catalogReturn(value: string | undefined, path: string) {
  if (typeof value !== "string" || value.length > 1000 || !(value === path || value.startsWith(`${path}?`))) return;
  return value;
}

export default async function MediaPage({ params, searchParams }: { params: Promise<Params>; searchParams: Promise<Search> }) {
  const [{ type, id }, query, session] = await Promise.all([params, searchParams, requireSession()]);
  if (type !== "movie" && type !== "tv") notFound();
  const tmdbId = Number(id);
  if (!Number.isInteger(tmdbId) || tmdbId <= 0 || tmdbId > 2_147_483_647) notFound();

  const identity = { subject: session.user.sub, roles: session.user.roles ?? [] };
  const path = catalogPath[type];
  const returnTo = catalogReturn(query.retour, path);
  const scope = await scopeForSubject(session.user.sub);
  const [details, library, requests, ratings, favorites, admin, requestAllowed] = await Promise.all([
    mediaDetails(type, tmdbId).catch((error: unknown) => {
      if (error instanceof TmdbError && error.status === 404) notFound();
      throw error;
    }),
    libraryState(type, tmdbId, scope),
    db.request.findMany({
      where: { mediaType: toDbMediaType(type), tmdbId, ...(type === "movie" ? movieRequestWhere(session.user.id) : {}) },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      select: { userId: true, status: true, scopeKey: true, requestedSeasons: true },
    }),
    ratingSummary(session.user.id, { mediaType: type, tmdbId }),
    db.favorite.findMany({ where: { userId: session.user.id, mediaType: type, externalId: tmdbId }, select: { scopeKey: true } }),
    can(identity, "admin"), can(identity, type === "tv" ? "request.series" : "request.movie"),
  ]);
  const tv = type === "tv" ? details as TvDetails : null;
  if (tv) library.expected = Object.fromEntries(tv.seasons.map((season) => [season.seasonNumber, season.episodeCount]));
  const availability = titleAvailability(library, type === "tv");
  const progress = type === "movie" && availability !== "available"
    ? (await movieProgressById([tmdbId], scope, new Map([[availabilityKey("movie", tmdbId), availability]]))).get(tmdbId)
    : undefined;
  const latest = requests.find((request) => request.userId === session.user.id);
  const pending = !tv && availability !== "available" && requests.some((request) => !CLOSED_STATUSES.some((status) => status === request.status));
  const poster = posterUrl(details.posterPath);
  const backdrop = backdropUrl(details.backdropPath);
  const meta = [
    details.year,
    tv ? `${tv.numberOfSeasons} saison${tv.numberOfSeasons === 1 ? "" : "s"}` : details.runtime ? `${Math.floor(details.runtime / 60)} h ${String(details.runtime % 60).padStart(2, "0")}` : null,
    details.genres.slice(0, 3).map((genre) => genre.name).join(", "),
  ].filter(Boolean).join(" · ");

  return <div className="portal-shell pb-14 pt-5">
    <Link href={returnTo ?? path} className="portal-link mb-4 inline-flex items-center gap-2 rounded" prefetch={false}>
      <ArrowLeft size={15} aria-hidden />{type === "movie" ? "Films" : "Séries"}
    </Link>
    <section className="portal-hero relative isolate overflow-hidden rounded-xl border border-border bg-card">
      {backdrop && <Image src={backdrop} alt="" fill priority sizes="100vw" className="object-cover object-center" />}
      <div aria-hidden className="portal-detail-shade absolute inset-0" />
      <div className="relative grid items-center gap-4 px-4 py-6 sm:grid-cols-[minmax(110px,164px)_1fr] sm:gap-7 sm:px-7 sm:py-9">
        {poster && <div className="relative aspect-[2/3] w-24 overflow-hidden rounded-lg border border-white/15 sm:w-full">
          <Image src={poster} alt="" fill sizes="(max-width: 639px) 96px, 164px" priority className="object-cover" />
          {pending && <PendingMoviePoster />}
        </div>}
        <div className={poster ? "min-w-0" : "min-w-0 sm:col-span-2"}>
          {meta && <p className="mb-2 text-sm font-medium">{meta}</p>}
          <h1 className="portal-title break-words">{details.title}</h1>
          <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm">
            <TmdbScore item={details} />
            <span className="text-accent-foreground">Astria {ratings.average === null ? "· Aucun vote public" :
              <><strong>{ratings.average.toFixed(1).replace(".", ",")}/5</strong> · {ratings.votes} vote{ratings.votes > 1 && "s"}</>}</span>
          </div>
          {details.overview && <div className="portal-synopsis mt-4 max-w-[56ch] text-sm leading-relaxed">
            <p className={details.overview.length > 200 ? "portal-synopsis-preview line-clamp-3" : undefined}>{details.overview}</p>
            {details.overview.length > 200 && <details className="group mt-1.5">
              <summary className="portal-link cursor-pointer text-xs">
                <span className="group-open:hidden">Lire le synopsis</span>
                <span className="hidden group-open:inline">Réduire le synopsis</span>
              </summary>
              <p className="mt-2">{details.overview}</p>
            </details>}
          </div>}
          <div className="mt-4 flex flex-wrap items-start gap-2.5">
            {tv ? <Link href="#saisons" className={buttonVariants({ size: "lg", className: "portal-hero-button" })}><ChevronDown size={16} aria-hidden /> Voir les saisons</Link> :
              availability === "available" ? <span className="flex min-h-11 items-center gap-2 rounded-lg border border-available/35 bg-available/10 px-3 text-sm font-semibold text-available">
                <Check size={16} aria-hidden />{library.forced.length ? "Disponibilité forcée" : "Sur Jellyfin"}
              </span> : pending ? <PendingMovieButton /> : latest ? <RequestStatusBadge status={latest.status} movieProgress={progress} className="min-h-11 px-3 text-sm" /> :
                requestAllowed && <RequestButton mediaType={type} tmdbId={tmdbId} />}
            <FavoriteButton mediaType={type} tmdbId={tmdbId} saved={favorites.length > 0} />
          </div>
        </div>
      </div>
    </section>
    <div className="portal-columns mt-6">
      <div className="min-w-0 space-y-6">
        <PersonalRating mediaType={type} tmdbId={tmdbId} mine={ratings.mine} />
        {tv ? <SeriesSeasons details={tv} library={library} requests={requests} canRequest={requestAllowed}
          selected={Number(query.saison)} returnTo={returnTo} /> :
          latest && <MovieTracking status={latest.status} available={availability === "available"} />}
        {details.crew.length + details.cast.length > 0 && <section className="border-t border-border pt-4">
          <h2 className="portal-section-title">Équipe</h2>
          {details.crew.length > 0 && <ul className="mt-4 flex flex-wrap gap-x-8 gap-y-3 text-sm">
            {details.crew.map((member) => (
              <li key={`${member.id}-${member.job}`}>
                <strong>{member.name}</strong>
                <p className="mt-1 text-xs text-muted-foreground">{member.job === "Director" ? "Réalisation" : member.job === "Screenplay" ? "Scénario" : "Création"}</p>
              </li>
            ))}
          </ul>}
          {details.cast.length > 0 && <div className="mt-5">
            <h3 id="cast-title" className="mb-3 text-sm font-semibold">Distribution</h3>
            <ul aria-labelledby="cast-title" className="grid grid-cols-[repeat(auto-fill,minmax(6.5rem,1fr))] gap-x-3 gap-y-5 sm:grid-cols-[repeat(auto-fill,minmax(7.5rem,1fr))] sm:gap-x-4">
              {details.cast.map((member) => {
                const portrait = profileUrl(member.profilePath);
                return (
                  <li key={member.id} className="min-w-0">
                    <div className="relative grid aspect-[2/3] place-items-center overflow-hidden rounded-lg border border-border bg-card">
                      {portrait ? <Image src={portrait} alt="" fill sizes="128px" className="object-cover object-top" /> :
                        <UserRound className="size-8 text-muted-foreground/60" aria-hidden />}
                    </div>
                    <p className="mt-2 text-sm leading-tight font-semibold">{member.name}</p>
                    {member.character && <p className="mt-1 text-xs text-muted-foreground">{member.character}</p>}
                  </li>
                );
              })}
            </ul>
          </div>}
        </section>}
      </div>
      <AvailabilityPanel availability={availability} movieProgress={progress} library={library} type={type} tmdbId={tmdbId} admin={admin} seasons={tv?.seasons} />
    </div>
  </div>;
}

function MovieTracking({ status, available }: { status: RequestStatus; available: boolean }) {
  const decided = !["PENDING", "REJECTED"].includes(status);
  return <section className="border-t border-border pt-4">
    <h2 className="portal-section-title">Suivi de la demande</h2>
    <ol className="my-4 flex max-w-xl flex-wrap items-center gap-3 text-xs font-semibold sm:text-sm">
      <li className="inline-flex items-center gap-2"><Check size={16} aria-hidden className="text-accent-foreground" /> Envoyée</li>
      <li aria-hidden className="h-px flex-1 bg-border" />
      <li className="inline-flex items-center gap-2"><Bell size={16} aria-hidden className={decided ? "text-pending" : "text-muted-foreground"} />{decided ? "Approuvée" : status === "REJECTED" ? "Refusée" : "En attente"}</li>
      <li aria-hidden className="h-px flex-1 bg-border" />
      <li className="inline-flex items-center gap-2"><Check size={16} aria-hidden className={available ? "text-available" : "text-muted-foreground"} />{available ? "Disponible" : "Ajout à Jellyfin en attente"}</li>
    </ol>
    <Link href="/requests" className="portal-link inline-flex items-center gap-1">Voir dans Mes demandes <ChevronRight size={14} aria-hidden /></Link>
  </section>;
}
