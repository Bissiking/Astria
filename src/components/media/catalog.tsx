"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Bell, Check, LoaderCircle, Search, SlidersHorizontal } from "lucide-react";
import { catalogFilters, catalogHref, catalogQuery, catalogSorts, commonGenres, type CatalogFilters, type CatalogPage, type MediaState } from "@/lib/catalog";
import type { MediaType, MediaSummary } from "@/modules/tmdb";
import { MediaCard } from "./media-card";

type Snapshot = { data: CatalogPage; scroll: number };

export function Catalog({ type, initial, initialFilters, genres, account }: {
  type: MediaType;
  initial: CatalogPage | null;
  initialFilters: CatalogFilters;
  genres: [number, string][];
  account: string;
}) {
  const searchParams = useSearchParams();
  const parsed = catalogFilters.safeParse(Object.fromEntries(searchParams));
  const filters = parsed.success ? parsed.data : initialFilters;
  const [more, setMore] = useState(false);
  const query = catalogQuery(filters);
  const common = commonGenres[type];
  const otherGenres = genres.filter(([id]) => !common.some(([commonId]) => id === commonId));
  const title = type === "movie" ? "Films" : "Séries";
  const searchLabel = type === "movie" ? "Chercher un film" : "Chercher une série";

  function change(patch: Partial<CatalogFilters>) {
    const next = { ...filters, ...patch };
    if (catalogQuery(next) === query) return;
    window.history.replaceState(null, "", catalogHref(type, catalogQuery(next)));
    window.scrollTo(0, 0);
  }

  return <>
    <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
      <h1 className="portal-title">{title}</h1>
      <form className="relative w-full sm:max-w-67" role="search" aria-label={`Recherche dans ${title.toLowerCase()}`} onSubmit={(event) => {
        event.preventDefault();
        change({ q: String(new FormData(event.currentTarget).get("q") ?? "").trim() });
      }}>
        <input key={filters.q} type="search" name="q" className="form-input h-11 pr-11" aria-label={searchLabel} placeholder={searchLabel} maxLength={200} defaultValue={filters.q}
          onChange={(event) => { if (!event.target.value) change({ q: "" }); }} />
        <button type="submit" className="absolute inset-y-0 right-0 grid w-11 place-items-center rounded-lg text-muted-foreground hover:text-foreground" aria-label="Rechercher dans le catalogue"><Search size={16} aria-hidden /></button>
      </form>
    </div>
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-4">
      <div className="flex flex-wrap gap-2" role="group" aria-label="Genres">
        <button type="button" className="portal-control" aria-pressed={!filters.genre} onClick={() => change({ genre: 0 })}>Tous les genres</button>
        {common.map(([id, name]) => <button key={id} type="button" className="portal-control" aria-pressed={filters.genre === id} onClick={() => change({ genre: filters.genre === id ? 0 : id })}>{name}</button>)}
      </div>
      <button type="button" className="portal-control" aria-expanded={more} aria-controls="catalog-filters" onClick={() => setMore(!more)}>
        <SlidersHorizontal size={15} aria-hidden /> Filtres{filters.year || otherGenres.some(([id]) => id === filters.genre) ? " actifs" : ""}
      </button>
    </div>
    <form id="catalog-filters" hidden={!more} className="mt-4 rounded-lg border border-border bg-card p-4" onSubmit={(event) => {
      event.preventDefault();
      const values = new FormData(event.currentTarget);
      const year = String(values.get("year") ?? "");
      change({ year: year ? Number(year) : undefined, genre: Number(values.get("genre") ?? 0) });
    }}>
      <div className="flex flex-wrap items-end gap-3" key={`${filters.year}:${filters.genre}`}>
        <label className="form-label">Genre<select className="form-input" name="genre" defaultValue={filters.genre}>
          <option value="0">Tous les genres</option>
          {common.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          {otherGenres.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
        </select></label>
        <label className="form-label">Année<input type="number" name="year" min={1870} max={2100} defaultValue={filters.year} className="form-input" placeholder="Toutes les années" /></label>
        <button type="submit" className="portal-control">Appliquer</button>
        {filters.genre || filters.year ? <button type="button" className="portal-control" onClick={() => change({ genre: 0, year: undefined })}>Réinitialiser</button> : null}
      </div>
    </form>
    <div className="flex flex-wrap items-center justify-between gap-3 py-4 text-xs sm:text-sm">
      <div className="flex flex-wrap gap-x-4 gap-y-2" aria-label="Légende">
        <span className="inline-flex items-center gap-1.5 text-available"><Check size={14} aria-hidden /> Sur Jellyfin</span>
        <span className="inline-flex items-center gap-1.5 text-pending"><Bell size={14} aria-hidden /> Demandé</span>
        {type === "tv" && <span className="inline-flex items-center gap-1.5 text-available"><Check size={14} aria-hidden /> Partiellement disponible</span>}
      </div>
      <label className="flex items-center gap-1.5 text-muted-foreground">Trier par
        <select className="rounded-md bg-background px-1 py-1 font-semibold text-foreground" aria-label="Trier par" value={filters.q ? "relevance" : filters.sort} disabled={Boolean(filters.q)}
          onChange={(event) => change({ sort: event.target.value as CatalogFilters["sort"] })}>
          {filters.q && <option value="relevance">Pertinence</option>}
          {Object.entries(catalogSorts).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
        </select>
      </label>
    </div>
    <CatalogResults key={query} type={type} query={query} initial={query === catalogQuery(initialFilters) ? initial : undefined} genres={genres} account={account} />
  </>;
}

function mergeItems(previous: MediaSummary[], next: MediaSummary[]) {
  return [...new Map([...previous, ...next].map((item) => [item.tmdbId, item])).values()];
}

function CatalogResults({ type, query, initial, genres, account }: {
  type: MediaType; query: string; initial: CatalogPage | null | undefined; genres: [number, string][]; account: string;
}) {
  const [data, setData] = useState<CatalogPage | undefined>(initial ?? undefined);
  const [error, setError] = useState(initial === null);
  const [loading, setLoading] = useState(false);
  const [ready, setReady] = useState(false);
  const sentinel = useRef<HTMLDivElement>(null);
  const inFlight = useRef<AbortController | null>(null);
  const pageState = useRef({ page: initial?.page ?? 0, total: initial?.totalPages });
  const restore = useRef<number | null>(null);
  const href = catalogHref(type, query);
  const storageKey = `astria:catalog:${account}:${type}`;
  const hasMore = !data || data.page < data.totalPages;
  const genreNames = new Map<number, string>([...commonGenres[type], ...genres]);

  useEffect(() => {
    const controller = new AbortController();
    async function prepare() {
      try {
        const saved = JSON.parse(sessionStorage.getItem(storageKey) ?? "null") as (Snapshot & { query: string }) | null;
        if (saved?.query !== query) return;
        sessionStorage.removeItem(storageKey);
        restore.current = saved.scroll;
        pageState.current = { page: saved.data.page, total: saved.data.totalPages };
        setData(saved.data);
        setError(false);
        for (let start = 0; start < saved.data.items.length; start += 100) {
          const ids = saved.data.items.slice(start, start + 100).map((item) => item.tmdbId).join(",");
          const response = await fetch(`/api/tmdb/catalog?type=${type}&ids=${ids}`, { signal: AbortSignal.any([controller.signal, AbortSignal.timeout(20_000)]) });
          if (!response.ok) break;
          const { states } = await response.json() as { states: Record<string, MediaState> };
          if (!controller.signal.aborted) setData((current) => current && ({ ...current, states: { ...current.states, ...states } }));
        }
      } catch {
        // La liste reste utilisable quand le stockage est indisponible.
      }
    }
    const frame = requestAnimationFrame(() => { void prepare(); setReady(true); });
    return () => {
      cancelAnimationFrame(frame);
      controller.abort();
      inFlight.current?.abort();
      inFlight.current = null;
    };
  }, [query, storageKey, type]);

  useEffect(() => {
    if (!ready || !data || restore.current == null) return;
    const top = restore.current;
    restore.current = null;
    window.scrollTo(0, top);
  }, [data, ready]);

  const load = useCallback(async () => {
    const { page: loaded, total } = pageState.current;
    if (!ready || inFlight.current || (total !== undefined && loaded >= total)) return;
    const controller = new AbortController();
    inFlight.current = controller;
    setLoading(true);
    setError(false);
    const page = loaded + 1;
    const params = new URLSearchParams(query);
    params.set("type", type);
    params.set("page", String(page));
    try {
      const response = await fetch(`/api/tmdb/catalog?${params}`, { signal: AbortSignal.any([controller.signal, AbortSignal.timeout(20_000)]) });
      if (!response.ok) throw new Error("Catalogue indisponible");
      const next = await response.json() as CatalogPage;
      if (next.page !== page) throw new Error("Page inattendue");
      if (!controller.signal.aborted) {
        pageState.current = { page: next.page, total: next.totalPages };
        setData((previous) => ({
          ...next, items: mergeItems(previous?.items ?? [], next.items), states: { ...previous?.states, ...next.states },
        }));
      }
    } catch {
      if (!controller.signal.aborted) setError(true);
    } finally {
      if (!controller.signal.aborted) { inFlight.current = null; setLoading(false); }
    }
  }, [query, ready, type]);

  useEffect(() => {
    if (!ready || !hasMore || loading || error || !sentinel.current) return;
    if (!data) {
      const frame = requestAnimationFrame(() => void load());
      return () => cancelAnimationFrame(frame);
    }
    if (!data.items.length && data.page >= 3) return;
    if (typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(([entry]) => { if (entry.isIntersecting) void load(); }, { rootMargin: "250px" });
    observer.observe(sentinel.current);
    return () => observer.disconnect();
  }, [data, error, hasMore, load, loading, ready]);

  function remember() {
    if (!data) return;
    try {
      sessionStorage.setItem(storageKey, JSON.stringify({ query, data, scroll: window.scrollY }));
    } catch { /* Le lien garde les filtres même si le stockage est plein. */ }
  }

  return <section aria-label="Résultats du catalogue">
    <div className="portal-grid" aria-busy={loading}>
      {data?.items.map((item) => {
        const state = data.states[`${type}:${item.tmdbId}`];
        return <MediaCard key={item.tmdbId} item={item} availability={state?.availability ?? "unknown"} requested={state?.requested}
          movieProgress={state?.movieProgress} genre={genreNames.get(item.genreIds[0])} className="w-full" returnTo={href} onNavigate={remember} />;
      })}
    </div>
    <div ref={sentinel} className="mt-6 flex min-h-16 flex-col items-center justify-center gap-2 border-t border-border pt-3 text-center text-sm text-muted-foreground">
      <p role="status">
        {error ? "Le catalogue est indisponible." : loading || !data ? "Chargement du catalogue…" : !hasMore ? (data.items.length ? "Fin des résultats." : "Aucun titre ne correspond à ces critères.") :
          data.items.length === 0 ? "Aucun résultat dans les pages chargées." : null}
      </p>
      {hasMore && (loading ? <LoaderCircle aria-hidden className="size-4 animate-spin" /> :
        <button type="button" className="portal-control" onClick={() => void load()}>{error ? "Réessayer" : "Charger la suite"}</button>)}
    </div>
  </section>;
}
