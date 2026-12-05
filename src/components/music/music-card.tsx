/* eslint-disable @next/next/no-img-element */
import Link from "next/link";
import { Music } from "lucide-react";
import type { MusicSummary } from "@/modules/music";
import type { Availability } from "@/modules/media";
import { availabilityLabel } from "@/components/media/media-card";
import { cn } from "@/lib/utils";

const BEAM: Record<Availability, string> = {
  available: "bg-available",
  partial: "bg-available/60",
  missing: "bg-beam",
  unknown: "bg-muted-foreground/40",
};

export function MusicCard({
  item,
  availability,
  priority = false,
  className,
}: {
  item: MusicSummary;
  availability: Availability;
  priority?: boolean;
  className?: string;
}) {
  const label = availabilityLabel(availability);

  return (
    <Link
      href={`/music/${item.albumId}`}
      className={cn("group relative block min-w-0", className ?? "w-40 shrink-0 sm:w-44")}
      title={`${item.title} — ${item.artist}`}
      data-availability={availability}
    >
      <div className="relative aspect-square overflow-hidden rounded-xl border border-border/70 bg-card">
        {item.cover ? (
          <img
            src={item.cover}
            alt={item.title}
            loading={priority ? "eager" : "lazy"}
            className="size-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.04]"
          />
        ) : (
          <div className="flex size-full items-center justify-center text-muted-foreground">
            <Music aria-hidden="true" className="size-8" />
          </div>
        )}

        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-background/85 via-transparent to-transparent opacity-0 transition-opacity duration-300 group-hover:opacity-100" />

        <span aria-hidden="true" className={cn("absolute inset-x-0 bottom-0 h-[3px]", BEAM[availability])} />
        <span className="sr-only">{label}</span>

        <span className="absolute left-2 top-2 rounded-md bg-background/80 px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide text-muted-foreground backdrop-blur-sm">
          Album
        </span>
      </div>

      <div className="mt-2 space-y-0.5">
        <p className="min-h-10 line-clamp-2 break-words text-sm font-medium leading-snug text-foreground transition-colors group-hover:text-accent-foreground">
          {item.title}
        </p>
        <p className="truncate text-xs text-muted-foreground">
          {item.artist}
          {item.year ? ` · ${item.year}` : ""}
        </p>
      </div>
    </Link>
  );
}
