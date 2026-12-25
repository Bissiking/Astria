import { TmdbScore } from "@/components/media/tmdb-score";
import Image from "next/image";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { PendingMovieButton } from "@/components/media/pending-movie";
import { RequestButton } from "@/components/media/request-button";
import { backdropUrl, type MediaSummary } from "@/modules/tmdb";

const flakes = [
  [7, 9], [18, 30], [28, 62], [35, 18], [42, 78], [47, 42], [54, 6], [60, 90],
  [63, 24], [67, 55], [72, 75], [76, 35], [81, 11], [85, 69], [91, 28], [95, 51],
];

export function Hero({ item, genres, christmas, pending, requestable }: {
  item: MediaSummary; genres: string[]; christmas: boolean; pending: boolean; requestable: boolean;
}) {
  const visual = backdropUrl(item.backdropPath ?? item.posterPath);
  const href = `/media/${item.mediaType}/${item.tmdbId}`;
  return <section className={`portal-hero relative isolate flex min-h-90 items-center overflow-hidden rounded-xl border border-border bg-card sm:min-h-101 ${christmas ? "portal-hero-christmas" : ""}`}>
    {visual && <Image src={visual} alt="" fill sizes="(max-width: 1023px) 100vw, 75vw" className="object-cover object-center" priority />}
    <div className="portal-hero-shade absolute inset-0" aria-hidden />
    {christmas && <div className="hero-snow" aria-hidden="true">
      {flakes.map(([x, y], i) => <span key={x} style={{ left: `${x}%`, top: `${y}%`, animationDelay: `-${i * 1.37}s`, animationDuration: `${8 + i % 5}s` }} />)}
    </div>}
    <div className="relative w-full max-w-[32rem] px-5 py-9 sm:px-10">
      <p className="mb-2 text-sm font-medium">{["À la une", genres.slice(0, 2).join(", ")].filter(Boolean).join(" · ")}</p>
      <h1 className="portal-title text-balance">{item.title}</h1>
      <div className="mt-2 text-sm"><TmdbScore item={item} /></div>
      {item.overview && <p className="mt-4 line-clamp-3 max-w-[39ch] text-sm leading-relaxed sm:text-base">{item.overview}</p>}
      <div className="mt-5 flex flex-wrap items-start gap-2.5">
        {pending ? <PendingMovieButton /> : requestable && <RequestButton mediaType="movie" tmdbId={item.tmdbId} />}
        <Link href={href} className={buttonVariants({ variant: "outline", size: "lg", className: "portal-hero-button" })}>Voir la fiche <ChevronRight aria-hidden size={15} /></Link>
      </div>
    </div>
  </section>;
}
