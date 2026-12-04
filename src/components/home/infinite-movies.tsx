// src/components/home/infinite-movies.tsx
"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { MediaCard } from "@/components/media/media-card";
import type { SearchResult } from "@/modules/tmdb";
import type { Availability } from "@/modules/media";
type CatalogPage = SearchResult & { availability: Record<string, Availability> };
export function InfiniteMovies({ initial, initialAvailability }: { initial: SearchResult; initialAvailability: Record<string, Availability> }) {
  const [items, setItems] = useState(initial.items);
  const [availability, setAvailability] = useState(initialAvailability);
  const [page, setPage] = useState(initial.page);
  const [total, setTotal] = useState(Math.min(500, initial.totalPages));
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const sentinel = useRef<HTMLDivElement>(null);
  const inFlight = useRef(false);
  const hasMore = page < total;
  const loadMore = useCallback(async () => {
    if (inFlight.current || !hasMore) return;
    inFlight.current = true;
    setLoading(true);
    setError(false);
    try {
      const response = await fetch(`/api/tmdb/list?kind=popular&type=movie&page=${page + 1}`, { signal: AbortSignal.timeout(20000) });
      if (!response.ok) throw new Error("Catalogue indisponible");
      const data: CatalogPage = await response.json();
      if (data.page !== page + 1) throw new Error("Page inattendue");
      setItems((previous) => {
        const seen = new Set(previous.map((item) => item.tmdbId));
        return [...previous, ...data.items.filter((item) => {
          if (seen.has(item.tmdbId)) return false;
          seen.add(item.tmdbId);
          return true;
        })];
      });
      setAvailability((previous) => ({ ...previous, ...data.availability }));
      setPage(data.page);
      setTotal(Math.min(500, data.totalPages));
    } catch { setError(true); }
    finally { inFlight.current = false; setLoading(false); }
  }, [hasMore, page]);
  useEffect(() => {
    if (!hasMore || loading || error || !sentinel.current || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(([entry]) => { if (entry.isIntersecting) void loadMore(); }, { rootMargin: "200px" });
    observer.observe(sentinel.current);
    return () => observer.disconnect();
  }, [hasMore, loading, error, loadMore]);
  return <section className="space-y-5" aria-labelledby="movie-catalogue">
    <h2 id="movie-catalogue" className="font-display text-xl font-semibold">Explorer les films</h2>
    <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 xl:grid-cols-8">
      {items.map((item) => <MediaCard key={item.tmdbId} item={item} availability={availability[`movie:${item.tmdbId}`] ?? "unknown"} className="w-full" />)}
    </div>
    <div ref={sentinel} className="flex flex-col items-center gap-2 py-4" aria-live="polite">
      {error ? <p className="text-sm text-muted-foreground">Chargement indisponible. Réessayez dans quelques instants.</p> : null}
      {hasMore ? <button type="button" className="rounded-lg border border-border px-4 py-2 text-sm" disabled={loading} onClick={() => void loadMore()}>{loading ? "Chargement…" : error ? "Réessayer" : "Charger plus de films"}</button> : <p className="text-sm text-muted-foreground">Fin du catalogue.</p>}
    </div>
    <p className="text-xs text-muted-foreground">Données et images : <a className="underline" href="https://www.themoviedb.org">TMDB</a>. This product uses the TMDB API but is not endorsed or certified by TMDB.</p>
  </section>;
}
