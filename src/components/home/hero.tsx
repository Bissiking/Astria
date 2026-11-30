import Image from "next/image";
import Link from "next/link";
import { Star } from "lucide-react";
import type { MediaSummary } from "@/modules/tmdb";
import type { Availability } from "@/modules/media";
import { availabilityLabel } from "@/components/media/media-card";
import { cn } from "@/lib/utils";

const BEAM: Record<Availability, string> = {
  available: "bg-available",
  missing: "bg-beam",
  unknown: "bg-muted-foreground/40",
};

export function Hero({
  item,
  availability,
  genreNames,
  requestLabel,
}: {
  item: MediaSummary;
  availability: Availability;
  genreNames: string[];
  requestLabel: string;
}) {
  return (
    <section className="relative isolate -mx-4 mb-10 min-h-[68vh] overflow-hidden sm:-mx-6 lg:-mx-8">
      <Image
        src={`https://image.tmdb.org/t/p/w1280${item.backdropPath ?? item.posterPath ?? ""}`}
        alt=""
        fill
        priority
        sizes="100vw"
        className="object-cover object-top"
      />
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-[linear-gradient(to_top,var(--background)_2%,rgb(11_10_18/0.72)_45%,rgb(11_10_18/0.25)_100%)]"
      />
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-[linear-gradient(to_right,var(--background)_0%,rgb(11_10_18/0.55)_45%,transparent_85%)]"
      />

      <div className="relative flex min-h-[68vh] flex-col justify-end px-4 pb-10 pt-24 sm:px-6 sm:pb-14 lg:px-8">
        <div className="max-w-2xl space-y-5">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-muted-foreground">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-border/70 bg-background/60 px-2.5 py-1 backdrop-blur-sm">
              <span
                aria-hidden="true"
                className={cn("size-1.5 rounded-full", BEAM[availability])}
              />
              {availabilityLabel(availability)}
            </span>
            {item.year ? <span>{item.year}</span> : null}
            {genreNames.slice(0, 3).map((genre) => (
              <span key={genre}>{genre}</span>
            ))}
            {item.voteAverage > 0 ? (
              <span className="inline-flex items-center gap-1">
                <Star aria-hidden="true" className="size-3.5 fill-pending text-pending" />
                {item.voteAverage.toFixed(1)}
                <span className="text-muted-foreground/70">
                  ({item.voteCount})
                </span>
              </span>
            ) : null}
          </div>

          <h1 className="font-display text-4xl font-bold leading-[1.02] tracking-tight text-foreground sm:text-5xl lg:text-6xl">
            {item.title}
          </h1>

          {item.overview ? (
            <p className="max-w-xl text-sm leading-relaxed text-muted-foreground sm:text-base">
              {item.overview}
            </p>
          ) : null}

          <div className="flex flex-wrap items-center gap-3">
            <Link
              href={`/media/${item.mediaType}/${item.tmdbId}`}
              className="inline-flex h-11 items-center justify-center rounded-full bg-primary px-6 text-sm font-semibold text-primary-foreground shadow-[0_8px_30px_rgb(139_92_246/0.35)] transition-transform duration-200 hover:-translate-y-0.5 hover:bg-primary/90"
            >
              {requestLabel}
            </Link>
          </div>
        </div>
      </div>

      <span
        aria-hidden="true"
        className="absolute inset-x-0 bottom-0 h-px bg-[linear-gradient(90deg,transparent,rgb(139_92_246/0.8),transparent)]"
      />
    </section>
  );
}
