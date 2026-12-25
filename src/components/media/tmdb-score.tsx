import type { MediaSummary } from "@/modules/tmdb";

export function TmdbScore({ item, compact = false }: {
  item: Pick<MediaSummary, "voteAverage" | "voteCount">; compact?: boolean;
}) {
  const count = item.voteCount;
  if (!count) return compact ? null : <span className="text-muted-foreground">TMDB · Aucun vote</span>;
  return <span className="whitespace-nowrap text-teal-300">
    TMDB <strong>{item.voteAverage.toFixed(1).replace(".", ",")}/10</strong>
    {!compact && <span className="text-muted-foreground"> · {count.toLocaleString("fr-FR")} vote{count > 1 && "s"}</span>}
  </span>;
}
