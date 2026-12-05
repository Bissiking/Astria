import Link from "next/link";
import { SearchX } from "lucide-react";
import { TmdbError, searchMedia } from "@/modules/tmdb";
import { availabilityKey, scopeForSubject } from "@/modules/media";
import { mediaStates } from "@/modules/media/catalog";
import { requireSession } from "@/modules/auth/session";
import { getDictionary } from "@/lib/i18n";
import { MediaCard } from "@/components/media/media-card";
import { Button } from "@/components/ui/button";

export const metadata = {
  title: "Recherche",
};

export default async function SearchPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; page?: string }>;
}) {
  const t = getDictionary();
  const [{ q = "", page = "1" }, session] = await Promise.all([searchParams, requireSession()]);
  const query = q.trim();
  const currentPage = Math.min(Math.max(Number(page) || 1, 1), 500);

  let result = null;
  let failed = false;

  if (query.length >= 2) {
    try {
      result = await searchMedia(query, { page: currentPage });
    } catch (error) {
      if (error instanceof TmdbError && error.status === 503) {
        result = null;
      } else {
        console.error("[search] échec TMDB", error);
        failed = true;
      }
    }
  }

  const items = result?.items ?? [];
  const states = await mediaStates(items, session.user.id, await scopeForSubject(session.user.sub));

  return (
    <div className="mx-auto max-w-[1600px] px-4 pb-20 pt-8 sm:px-6 lg:px-8">
      <div className="mb-6 space-y-1">
        <h1 className="font-display text-2xl font-semibold tracking-tight">
          {query ? `« ${query} »` : t.nav.search}
        </h1>
        {result ? (
          <p className="text-sm text-muted-foreground">
            {result.totalResults} résultat{result.totalResults > 1 ? "s" : ""}
          </p>
        ) : null}
      </div>

      {query.length < 2 ? (
        <p className="text-sm text-muted-foreground">{t.search.hint}</p>
      ) : failed ? (
        <p className="text-sm text-failure">{t.errors.generic}</p>
      ) : items.length === 0 ? (
        <div className="flex flex-col items-center gap-3 py-16 text-center">
          <SearchX aria-hidden="true" className="size-8 text-muted-foreground" />
          <p className="text-sm text-muted-foreground">{t.search.empty.replace("{query}", query)}</p>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-x-4 gap-y-8 sm:grid-cols-3 lg:grid-cols-5 xl:grid-cols-7">
            {items.map((item, index) => (
              <MediaCard
                key={`${item.mediaType}-${item.tmdbId}`}
                item={item}
                availability={
                  states[availabilityKey(item.mediaType, item.tmdbId)]?.availability ?? "unknown"
                }
                requested={states[availabilityKey(item.mediaType, item.tmdbId)]?.requested}
                movieProgress={states[availabilityKey(item.mediaType, item.tmdbId)]?.movieProgress}
                priority={index < 7}
                className="w-full"
              />
            ))}
          </div>

          {(result?.page ?? 1) < (result?.totalPages ?? 1) ? (
            <div className="mt-10 flex justify-center">
              <Button variant="outline" asChild>
                <Link
                  href={`/search?q=${encodeURIComponent(query)}&page=${(result?.page ?? 1) + 1}`}
                >
                  Page suivante
                </Link>
              </Button>
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}
