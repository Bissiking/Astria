import { SearchX } from "lucide-react";
import { notFound } from "next/navigation";
import { MusicError, searchMusic } from "@/modules/music";
import { availabilityKey, resolveAvailability, scopeForSubject } from "@/modules/media";
import { requireIdentity } from "@/modules/auth/session";
import { getDictionary } from "@/lib/i18n";
import { isSectionEnabled } from "@/lib/sections";
import { MusicCard } from "@/components/music/music-card";
import { SearchInput } from "@/components/layout/search-input";

export const metadata = {
  title: "Musique",
};

export default async function MusicPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  // Section Musique coupée en production (le proxy répond déjà 404) : défense
  // au rendu, comme pour les Jeux.
  if (!isSectionEnabled("music")) notFound();

  const t = getDictionary();
  const { q = "" } = await searchParams;
  const query = q.trim();

  let items: Awaited<ReturnType<typeof searchMusic>>["items"] = [];
  let failed = false;

  if (query.length >= 2) {
    try {
      items = (await searchMusic(query)).items;
    } catch (error) {
      if (error instanceof MusicError && error.status === 503) {
        items = [];
      } else {
        console.error("[music] échec de recherche", error);
        failed = true;
      }
    }
  }

  const keys = items.map((item) => availabilityKey("album", item.albumId));
  const identity = await requireIdentity();
  const availability = await resolveAvailability(keys, await scopeForSubject(identity.subject));

  return (
    <div className="mx-auto max-w-[1600px] px-4 pb-20 pt-8 sm:px-6 lg:px-8">
      <div className="mb-6 space-y-1">
        <h1 className="font-display text-2xl font-semibold tracking-tight">Musique</h1>
        <p className="text-sm text-muted-foreground">
          Recherchez un album, consultez sa fiche et envoyez une demande.
        </p>
      </div>

      <div className="mb-8 max-w-md">
        <SearchInput basePath="/music" placeholder="Rechercher un artiste ou un album…" />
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
        <div className="grid grid-cols-2 gap-x-4 gap-y-8 sm:grid-cols-3 lg:grid-cols-5 xl:grid-cols-7">
          {items.map((item, index) => (
            <MusicCard
              key={item.albumId}
              item={item}
              availability={availability.get(availabilityKey("album", item.albumId)) ?? "unknown"}
              priority={index < 7}
              className="w-full"
            />
          ))}
        </div>
      )}
    </div>
  );
}
