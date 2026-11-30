/* eslint-disable @next/next/no-img-element */
import Link from "next/link";
import { notFound } from "next/navigation";
import { Clock, Disc3 } from "lucide-react";
import { auth } from "@/modules/auth";
import { MusicError, musicDetails } from "@/modules/music";
import { availabilityKey, resolveAvailability } from "@/modules/media";
import { db } from "@/lib/db";
import { getDictionary } from "@/lib/i18n";
import { isSectionEnabled } from "@/lib/sections";
import { MusicRequestButton } from "@/components/music/request-button";
import { RequestedBadge } from "@/components/media/request-button";
import { availabilityLabel } from "@/components/media/media-card";
import { RequestStatusBadge } from "@/components/requests/status-badge";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";

type Params = { id: string };

export async function generateMetadata({ params }: { params: Promise<Params> }) {
  const { id } = await params;
  try {
    const details = await musicDetails(Number(id));
    return { title: `${details.title} — ${details.artist}` };
  } catch {
    return { title: "Album" };
  }
}

function formatDuration(totalSeconds: number | null): string | null {
  if (!totalSeconds || totalSeconds <= 0) return null;
  const minutes = Math.round(totalSeconds / 60);
  return minutes >= 60 ? `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, "0")}` : `${minutes} min`;
}

export default async function AlbumPage({ params }: { params: Promise<Params> }) {
  // Section Musique coupée en production (le proxy répond déjà 404) : défense
  // au rendu, comme pour les Jeux.
  if (!isSectionEnabled("music")) notFound();

  const { id } = await params;
  const albumId = Number(id);
  if (!Number.isInteger(albumId) || albumId <= 0) notFound();

  const t = getDictionary();

  let details;
  try {
    details = await musicDetails(albumId);
  } catch (error) {
    if (error instanceof MusicError && error.status === 404) notFound();
    throw error;
  }

  const availability = (await resolveAvailability([availabilityKey("album", albumId)])).get(
    availabilityKey("album", albumId),
  ) ?? "unknown";

  const session = await auth();
  const existingRequest = session?.user?.id
    ? await db.request.findFirst({
        where: { mediaType: "ALBUM", tmdbId: albumId, userId: session.user.id },
        orderBy: { createdAt: "desc" },
      })
    : null;

  const duration = formatDuration(details.duration);
  const cover = details.coverLarge ?? details.cover;

  return (
    <div className="pb-20">
      <div className="relative h-60 overflow-hidden sm:h-72 lg:h-80">
        {cover ? (
          <img src={cover} alt="" className="absolute inset-0 size-full object-cover object-top blur-2xl" aria-hidden="true" />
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
          <div className="relative mx-auto aspect-square w-40 overflow-hidden rounded-2xl border border-border/70 bg-card shadow-2xl shadow-black/40 sm:mx-0 sm:w-full">
            {cover ? (
              <img src={cover} alt={`Pochette de ${details.title}`} className="size-full object-cover" />
            ) : (
              <div className="flex size-full items-center justify-center text-muted-foreground">
                <Disc3 aria-hidden="true" className="size-10" />
              </div>
            )}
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
              <p className="text-sm font-medium text-accent-foreground">{details.artist}</p>
              <h1 className="break-words font-display text-3xl font-bold leading-tight tracking-tight sm:text-4xl">
                {details.title}
              </h1>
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
              {details.trackCount > 0 ? (
                <span className="inline-flex items-center gap-1">
                  <Disc3 aria-hidden="true" className="size-3.5" />
                  {details.trackCount} titre{details.trackCount > 1 ? "s" : ""}
                </span>
              ) : null}
              {duration ? (
                <span className="inline-flex items-center gap-1">
                  <Clock aria-hidden="true" className="size-3.5" />
                  {duration}
                </span>
              ) : null}
              {details.label ? <span>{details.label}</span> : null}
            </div>

            {details.genres.length > 0 ? (
              <ul className="flex flex-wrap gap-2">
                {details.genres.map((genre) => (
                  <li
                    key={genre}
                    className="rounded-full border border-border/70 bg-card px-2.5 py-1 text-xs text-muted-foreground"
                  >
                    {genre}
                  </li>
                ))}
              </ul>
            ) : null}

            <div className="flex flex-wrap items-center gap-4">
              {existingRequest ? (
                <div className="flex flex-col gap-2">
                  <RequestedBadge label={t.status.requested} />
                  <Link href="/requests" className="text-xs text-muted-foreground underline-offset-4 hover:text-foreground hover:underline">
                    {t.nav.requests}
                  </Link>
                </div>
              ) : session ? (
                <MusicRequestButton
                  albumId={albumId}
                  label={t.media.request}
                  disabledLabel="Retrouvez le suivi dans Mes demandes."
                />
              ) : null}

              {existingRequest ? <RequestStatusBadge status={existingRequest.status} /> : null}
            </div>
          </div>
        </div>

        {details.tracks.length > 0 ? (
          <section className="mt-10 space-y-3">
            <h2 className="font-display text-lg font-semibold">Titres</h2>
            <ol className="divide-y divide-border/70 overflow-hidden rounded-xl border border-border/70 bg-card/60">
              {details.tracks.map((track, index) => (
                <li key={`${track.trackNumber}-${index}`} className="flex items-center gap-4 px-4 py-2.5 text-sm">
                  <span className="w-6 text-right text-xs tabular-nums text-muted-foreground">{track.trackNumber || index + 1}</span>
                  <span className="min-w-0 flex-1 truncate">{track.title}</span>
                  {track.duration ? (
                    <span className="text-xs tabular-nums text-muted-foreground">
                      {Math.floor(track.duration / 60)}:{String(track.duration % 60).padStart(2, "0")}
                    </span>
                  ) : null}
                </li>
              ))}
            </ol>
          </section>
        ) : null}
      </div>
    </div>
  );
}