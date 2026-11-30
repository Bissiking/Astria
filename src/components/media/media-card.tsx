import Image from "next/image";
import Link from "next/link";
import { Star } from "lucide-react";
import type { MediaSummary } from "@/modules/tmdb";
import type { Availability } from "@/modules/media";
import { jellyfinConfigured } from "@/modules/jellyfin/client";
import { cn } from "@/lib/utils";

const BEAM: Record<Availability, string> = {
  available: "bg-available",
  missing: "bg-beam",
  unknown: "bg-muted-foreground/40",
};

export function availabilityLabel(availability: Availability): string {
  if (availability === "available") return "Disponible dans la bibliothèque";
  if (availability === "missing") return "Pas encore dans la bibliothèque";
  return jellyfinConfigured() ? "État non vérifié" : "Jellyfin non configuré";
}

export function MediaCard({
  item,
  availability,
  priority = false,
  className,
}: {
  item: MediaSummary;
  availability: Availability;
  priority?: boolean;
  className?: string;
}) {
  const typeLabel = item.mediaType === "movie" ? "Film" : "Série";
  const label = availabilityLabel(availability);

  return (
    <Link
      href={`/media/${item.mediaType}/${item.tmdbId}`}
      className={cn("group relative block min-w-0", className ?? "w-40 shrink-0 sm:w-44")}
      title={item.title}
      data-availability={availability}
    >
      <div className="relative aspect-[2/3] overflow-hidden rounded-xl border border-border/70 bg-card">
        {item.posterPath ? (
          <Image
            src={`https://image.tmdb.org/t/p/w342${item.posterPath}`}
            alt={item.title}
            fill
            sizes="(max-width: 640px) 40vw, 176px"
            className="object-cover transition-transform duration-500 ease-out group-hover:scale-[1.04]"
            priority={priority}
          />
        ) : (
          <div className="flex h-full items-center justify-center px-3 text-center text-xs text-muted-foreground">
            {item.title}
          </div>
        )}

        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-background/85 via-transparent to-transparent opacity-0 transition-opacity duration-300 group-hover:opacity-100" />

        <span
          aria-hidden="true"
          className={cn("absolute inset-x-0 bottom-0 h-[3px]", BEAM[availability])}
        />
        <span className="sr-only">{label}</span>

        <span className="absolute left-2 top-2 rounded-md bg-background/80 px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide text-muted-foreground backdrop-blur-sm">
          {typeLabel}
        </span>
      </div>

      <div className="mt-2 space-y-0.5">
        <p className="min-h-10 line-clamp-2 break-words text-sm font-medium leading-snug text-foreground transition-colors group-hover:text-accent-foreground">
          {item.title}
        </p>
        <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
          {item.year ? <span>{item.year}</span> : null}
          {item.year && item.voteAverage > 0 ? <span aria-hidden="true">·</span> : null}
          {item.voteAverage > 0 ? (
            <span className="inline-flex items-center gap-0.5">
              <Star aria-hidden="true" className="size-3 fill-pending text-pending" />
              {item.voteAverage.toFixed(1)}
            </span>
          ) : null}
        </p>
      </div>
    </Link>
  );
}
