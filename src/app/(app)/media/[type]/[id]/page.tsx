import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Clock, Star } from "lucide-react";
import { auth } from "@/modules/auth";
import {
  TmdbError,
  backdropUrl,
  genreNames,
  mediaDetails,
  posterUrl,
  type TvDetails,
} from "@/modules/tmdb";
import { availabilityKey, resolveAvailability } from "@/modules/media";
import { db } from "@/lib/db";
import { toDbMediaType } from "@/lib/media-type";
import { getDictionary, translate } from "@/lib/i18n";
import { RequestButton, RequestedBadge } from "@/components/media/request-button";
import { availabilityLabel } from "@/components/media/media-card";
import { RequestStatusBadge } from "@/components/requests/status-badge";
import { cn } from "@/lib/utils";
import { seriesRequestOptions } from "@/modules/requests/series-scope";

export const dynamic = "force-dynamic";

type Params = { type: string; id: string };

export async function generateMetadata({ params }: { params: Promise<Params> }) {
  const { type, id } = await params;
  if (type !== "movie" && type !== "tv") return { title: "Contenu" };
  try {
    const details = await mediaDetails(type, Number(id));
    return { title: details.title };
  } catch {
    return { title: "Contenu" };
  }
}

export default async function MediaPage({ params }: { params: Promise<Params> }) {
  const { type, id } = await params;
  if (type !== "movie" && type !== "tv") notFound();

  const t = getDictionary();
  const tmdbId = Number(id);
  if (!Number.isInteger(tmdbId) || tmdbId <= 0) notFound();

  let details;
  try {
    details = await mediaDetails(type, tmdbId);
  } catch (error) {
    if (error instanceof TmdbError && error.status === 404) notFound();
    throw error;
  }

  const availabilityMap = await resolveAvailability([availabilityKey(type, tmdbId)]);
  const availability = availabilityMap.get(availabilityKey(type, tmdbId)) ?? "unknown";

  const session = await auth();
  const existingRequests = session?.user?.id
    ? await db.request.findMany({
        where: {
            mediaType: toDbMediaType(type),
            tmdbId,
            userId: session.user.id,
        },
        orderBy: { createdAt: "desc" },
      })
    : [];
  const existingRequest = existingRequests[0] ?? null;

  const genres = await genreNames(details.genreIds, type);
  const poster = posterUrl(details.posterPath, "w500");
  const backdrop = backdropUrl(details.backdropPath, "w1280");
  const isTv = type === "tv";
  const tv = isTv ? (details as TvDetails) : null;
  const seriesOptions = seriesRequestOptions(tv?.seasons ?? [], existingRequests);

  return (
    <div className="pb-20">
      <div className="relative h-60 overflow-hidden sm:h-72 lg:h-80">
        {backdrop ? (
          <Image src={backdrop} alt="" fill priority sizes="100vw" className="object-cover object-top" />
        ) : (
          <div aria-hidden="true" className="absolute inset-0 bg-card" />
        )}
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-[linear-gradient(to_top,var(--background)_2%,rgb(11_10_18/0.75)_55%,rgb(11_10_18/0.35)_100%)]"
        />
        <span
          aria-hidden="true"
          className="absolute inset-x-0 bottom-0 h-px bg-[linear-gradient(90deg,transparent,rgb(139_92_246/0.7),transparent)]"
        />
      </div>

      <div className="relative z-10 mx-auto -mt-16 max-w-[1600px] px-4 sm:px-6 lg:px-8">
        <div className="grid gap-6 sm:grid-cols-[13rem_minmax(0,1fr)] lg:grid-cols-[15rem_minmax(0,1fr)] lg:gap-10">
          <div className="relative mx-auto aspect-[2/3] w-40 overflow-hidden rounded-2xl border border-border/70 bg-card shadow-2xl shadow-black/40 sm:mx-0 sm:w-full">
            {poster ? (
              <Image
                src={poster}
                alt={`Affiche de ${details.title}`}
                fill
                sizes="(max-width: 640px) 160px, 240px"
                priority
                className="object-cover"
              />
            ) : null}
            <span
              aria-hidden="true"
              className={cn(
                "absolute inset-x-0 bottom-0 h-1",
                availability === "available" ? "bg-available" : availability === "missing" ? "bg-beam" : "bg-muted-foreground/40",
              )}
            />
          </div>

          <div className="min-w-0 space-y-5 pt-0 sm:pt-20">
            <div className="space-y-2">
              <h1 className="break-words font-display text-3xl font-bold leading-tight tracking-tight sm:text-4xl">
                {details.title}
              </h1>
              {details.originalTitle && details.originalTitle !== details.title ? (
                <p className="text-sm text-muted-foreground">{details.originalTitle}</p>
              ) : null}
            </div>

            <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-muted-foreground">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-border/70 bg-card px-2.5 py-1">
                <span
                  aria-hidden="true"
                  className={cn(
                    "size-1.5 rounded-full",
                    availability === "available" ? "bg-available" : availability === "missing" ? "bg-beam" : "bg-muted-foreground/40",
                  )}
                />
                {availabilityLabel(availability)}
              </span>
              {details.year ? <span>{details.year}</span> : null}
              {details.certification ? (
                <span className="rounded border border-border/70 px-1.5 py-0.5 text-xs">
                  {details.certification}
                </span>
              ) : null}
              {details.runtime ? (
                <span className="inline-flex items-center gap-1">
                  <Clock aria-hidden="true" className="size-3.5" />
                  {translate(t.media.runtime, { minutes: details.runtime })}
                </span>
              ) : null}
              {tv ? (
                <span>
                  {translate(t.media.seasons, { count: tv.numberOfSeasons })}
                  {" · "}
                  {translate(t.media.episodes, { count: tv.numberOfEpisodes })}
                </span>
              ) : null}
              {details.voteAverage > 0 ? (
                <span className="inline-flex items-center gap-1">
                  <Star aria-hidden="true" className="size-3.5 fill-pending text-pending" />
                  {details.voteAverage.toFixed(1)}
                  <span className="text-muted-foreground/70">({details.voteCount})</span>
                </span>
              ) : null}
              {details.status ? <span>{details.status}</span> : null}
            </div>

            {genres.length > 0 ? (
              <ul className="flex flex-wrap gap-2">
                {genres.map((genre) => (
                  <li
                    key={genre}
                    className="rounded-full border border-border/70 bg-card px-2.5 py-1 text-xs text-muted-foreground"
                  >
                    {genre}
                  </li>
                ))}
              </ul>
            ) : null}

            {details.overview ? (
              <p className="max-w-3xl text-sm leading-relaxed text-muted-foreground sm:text-base">
                {details.overview}
              </p>
            ) : null}

            <div className="flex flex-wrap items-center gap-4">
              {existingRequest && (!isTv || !seriesOptions.remaining.length) ? (
                <div className="flex flex-col gap-2">
                  <RequestedBadge label={t.status.requested} />
                  <Link href="/requests" className="text-xs text-muted-foreground underline-offset-4 hover:text-foreground hover:underline">
                    {t.nav.requests} · {t.status[statusKey(existingRequest.status)]}
                  </Link>
                </div>
              ) : session && (!isTv || seriesOptions.remaining.length > 0) ? (
                <RequestButton
                  label={t.media.request}
                  disabledLabel="Retrouvez le suivi dans Mes demandes."
                  seasons={isTv ? seriesOptions.remaining : undefined}
                  canRequestAll={seriesOptions.canRequestAll}
                  payload={{
                    mediaType: type,
                    tmdbId,
                    title: details.title,
                    originalTitle: details.originalTitle,
                    year: details.year,
                    posterPath: details.posterPath,
                    backdropPath: details.backdropPath,
                  }}
                />
              ) : null}

              {existingRequest && !isTv ? (
                <RequestStatusBadge status={existingRequest.status} />
              ) : null}
            </div>
          </div>
        </div>

        {details.crew.length > 0 ? (
          <section className="mt-10 space-y-3">
            <h2 className="font-display text-lg font-semibold">Équipe</h2>
            <ul className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
              {details.crew.map((member) => (
                <li key={`${member.id}-${member.job}`}>
                  <span className="font-medium">{member.name}</span>{" "}
                  <span className="text-muted-foreground">— {member.job}</span>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {details.cast.length > 0 ? (
          <section className="mt-10 space-y-3">
            <h2 className="font-display text-lg font-semibold">Casting</h2>
            <ul className="scrollbar-none flex gap-4 overflow-x-auto pb-2">
              {details.cast.map((member) => (
                <li key={member.id} className="w-24 shrink-0 text-center">
                  <div className="relative mx-auto aspect-[2/3] w-20 overflow-hidden rounded-full border border-border/70 bg-card sm:w-24">
                    {member.profilePath ? (
                      <Image
                        src={`https://image.tmdb.org/t/p/w185${member.profilePath}`}
                        alt=""
                        fill
                        sizes="96px"
                        className="object-cover"
                      />
                    ) : null}
                  </div>
                  <p className="mt-2 line-clamp-2 text-xs font-medium">{member.name}</p>
                  {member.character ? (
                    <p className="line-clamp-1 text-[11px] text-muted-foreground">{member.character}</p>
                  ) : null}
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {tv && tv.seasons.length > 0 ? (
          <section className="mt-10 space-y-3">
            <h2 className="font-display text-lg font-semibold">Saisons</h2>
            <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
              {tv.seasons.map((season) => (
                <li
                  key={season.id}
                  className="rounded-xl border border-border/70 bg-card/60 p-3 text-sm"
                >
                  <p className="font-medium">{season.name}</p>
                  {(() => { const request = existingRequests.find((r) => r.status !== "REJECTED" && (r.requestedSeasons.includes(season.seasonNumber) || (r.scopeKey === "all" && !r.requestedSeasons.length))); return request ? <RequestStatusBadge status={request.status} /> : null; })()}
                  <p className="text-xs text-muted-foreground">
                    {season.episodeCount} épisode{season.episodeCount > 1 ? "s" : ""}
                    {season.airDate ? ` · ${season.airDate.slice(0, 4)}` : ""}
                  </p>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {tv?.nextEpisode ? (
          <p className="mt-6 text-sm text-muted-foreground">
            {translate(t.media.nextEpisode, { date: tv.nextEpisode.airDate ?? "—" })}
          </p>
        ) : null}
      </div>
    </div>
  );
}

function statusKey(status: string): "pendingApproval" | "approved" | "refused" | "available" | "error" {
  switch (status) {
    case "APPROVED":
    case "SEARCHING":
    case "RELEASE_SELECTED":
    case "DOWNLOADING":
    case "IMPORTING":
      return "approved";
    case "REJECTED":
      return "refused";
    case "AVAILABLE":
    case "PARTIALLY_AVAILABLE":
      return "available";
    case "ERROR":
      return "error";
    default:
      return "pendingApproval";
  }
}
