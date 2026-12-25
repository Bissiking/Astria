import { TmdbScore } from "@/components/media/tmdb-score";
import Image from "next/image";
import Link from "next/link";
import { Bell, Check } from "lucide-react";
import type { MediaSummary } from "@/modules/tmdb";
import type { Availability } from "@/modules/media/library-state";
import { PendingMoviePoster } from "./pending-movie";
import { cn } from "@/lib/utils";
import { movieProgressLabel, type MovieProgress } from "@/lib/movie-progress";

export function availabilityLabel(availability: Availability): string {
  if (availability === "available") return "Sur Jellyfin";
  if (availability === "partial") return "Partiellement disponible";
  if (availability === "missing") return "Indisponible sur Jellyfin";
  return "Disponibilité non vérifiée";
}

export function MediaCard({ item, availability, requested = false, movieProgress, genre, priority = false, className, returnTo, onNavigate }: {
  item: MediaSummary;
  availability: Availability;
  requested?: boolean;
  movieProgress?: MovieProgress;
  genre?: string;
  priority?: boolean;
  className?: string;
  returnTo?: string;
  onNavigate?: () => void;
}) {
  const available = availability === "available" || availability === "partial";
  const pending = requested && availability !== "available";
  const link = `/media/${item.mediaType}/${item.tmdbId}`;
  return (
    <Link href={returnTo ? `${link}?retour=${encodeURIComponent(returnTo)}` : link}
      onNavigate={onNavigate} prefetch={false}
      className={cn("group relative block min-w-0 rounded-lg", className ?? "w-40 shrink-0 sm:w-44")} data-availability={availability}>
      <div className="poster-frame relative overflow-hidden rounded-lg bg-card">
        {item.posterPath ? <Image src={`https://image.tmdb.org/t/p/w342${item.posterPath}`} alt="" fill
          sizes="(max-width: 640px) 48vw, (max-width: 1023px) 30vw, 210px"
          className="object-cover" priority={priority} /> :
          <div className="flex h-full items-end bg-linear-to-b from-accent to-card p-3 font-display text-lg font-semibold">{item.title}</div>}
        {pending && item.mediaType === "movie" && <PendingMoviePoster />}
        <div className="absolute right-2 top-2 flex gap-1">
          {available && <span aria-hidden className="poster-status text-available"><Check size={15} /></span>}
          {pending && item.mediaType === "tv" && <span aria-hidden className="poster-status text-pending"><Bell size={14} /></span>}
        </div>
        {available || pending ? <div aria-hidden className="absolute inset-x-0 bottom-0 flex h-[3px] bg-border">
          {available && <span className={cn("bg-available", availability === "partial" ? "w-2/3" : "w-full")} />}
          {pending && <span className="flex-1 bg-pending" />}
        </div> : null}
      </div>
      <p className="mt-2 line-clamp-2 text-sm font-semibold leading-snug group-hover:text-accent-foreground">{item.title}</p>
      <p className="mt-0.5 text-xs text-muted-foreground">{[item.year, genre].filter(Boolean).join(" / ")} <TmdbScore compact item={item} /></p>
      {availability === "partial" ? <p className="mt-0.5 text-xs text-available">Partiellement disponible</p> :
        !movieProgress && <span className="sr-only">{availabilityLabel(availability)}</span>}
      {movieProgress && <p className="mt-0.5 text-xs text-pending">{movieProgressLabel(movieProgress)}</p>}
      {pending && item.mediaType === "tv" && <span className="sr-only">Demandé</span>}
    </Link>
  );
}
