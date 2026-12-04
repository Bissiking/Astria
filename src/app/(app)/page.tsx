import {
  TmdbError,
  genreNames,
  popularMovies,
  popularTv,
  trending,
  upcomingMovies,
  type MediaSummary,
  type SearchResult,
} from "@/modules/tmdb";
import { availabilityKey, resolveAvailability, type Availability } from "@/modules/media";
import { getDictionary } from "@/lib/i18n";
import { Hero } from "@/components/home/hero";
import { Carousel } from "@/components/home/carousel";
import { MediaCard } from "@/components/media/media-card";
import { InfiniteMovies } from "@/components/home/infinite-movies";
import { AlertCircle } from "lucide-react";

export const metadata = {
  title: "Accueil",
};

async function safe(fetcher: () => Promise<SearchResult>): Promise<SearchResult | null> {
  try {
    return await fetcher();
  } catch (error) {
    if (error instanceof TmdbError && error.status === 503) return null;
    console.error("[home] échec de chargement TMDB", error);
    return null;
  }
}

export default async function HomePage() {
  const t = getDictionary();

  const [trend, movies, series, upcoming] = await Promise.all([
    safe(() => trending("movie", "week")),
    safe(() => popularMovies()),
    safe(() => popularTv()),
    safe(() => upcomingMovies()),
  ]);

  const sections = [
    { title: t.home.sections.trending, items: trend?.items ?? [] },
    { title: t.home.sections.movies, items: movies?.items ?? [] },
    { title: t.home.sections.series, items: series?.items ?? [] },
    { title: t.home.sections.upcoming, items: upcoming?.items ?? [] },
  ].filter((section) => section.items.length > 0);

  const allItems = sections.flatMap((section) => section.items);
  const keys = [...new Set(allItems.map((item) => availabilityKey(item.mediaType, item.tmdbId)))];
  const availability = await resolveAvailability(keys);

  const heroItem = pickHero(trend?.items ?? movies?.items ?? []);
  const heroAvailability: Availability = heroItem
    ? (availability.get(availabilityKey(heroItem.mediaType, heroItem.tmdbId)) ?? "unknown")
    : "unknown";
  const heroGenres = heroItem ? await genreNames(heroItem.genreIds, heroItem.mediaType) : [];

  if (sections.length === 0) {
    return (
      <div className="mx-auto flex max-w-lg flex-col items-center gap-3 px-4 py-24 text-center">
        <AlertCircle aria-hidden="true" className="size-8 text-pending" />
        <h1 className="font-display text-2xl font-semibold">{t.home.heroFallbackTitle}</h1>
        <p className="text-sm leading-relaxed text-muted-foreground">{t.home.empty}</p>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-[1600px] space-y-12 px-4 pb-20 pt-4 sm:px-6 lg:px-8">
      {heroItem ? (
        <Hero
          item={heroItem}
          availability={heroAvailability}
          genreNames={heroGenres}
          requestLabel={t.media.request}
        />
      ) : null}

      <div className="space-y-12">
        {sections.map((section, index) => (
          <Carousel key={section.title} title={section.title}>
            {section.items.map((item) => (
              <MediaCard
                key={`${item.mediaType}-${item.tmdbId}`}
                item={item}
                availability={
                  availability.get(availabilityKey(item.mediaType, item.tmdbId)) ?? "unknown"
                }
                priority={index === 0}
              />
            ))}
          </Carousel>
        ))}
      </div>
      {movies ? <InfiniteMovies initial={movies} initialAvailability={Object.fromEntries(availability)} /> : null}
    </div>
  );
}

/** Hero : premier contenu disposant d'un backdrop, sinon la première affiche. */
function pickHero(items: MediaSummary[]): MediaSummary | null {
  if (items.length === 0) return null;
  return items.find((item) => item.backdropPath) ?? items[0];
}
