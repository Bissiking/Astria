import { SearchX } from "lucide-react";
import { notFound } from "next/navigation";
import { requireIdentity } from "@/modules/auth/session";
import { HttpError } from "@/lib/api";
import { isSectionEnabled } from "@/lib/sections";
import { igdbSearchGames, type Game } from "@/modules/igdb/client";
import { rommPlatforms, type Platform } from "@/modules/romm/client";
import { ActionForm } from "@/components/action-form";
import { SearchInput } from "@/components/layout/search-input";
import { requestGame } from "./actions";
import { saveGameFavorite } from "@/app/(app)/account/actions";

export const metadata = { title: "Jeux · RomM" };

export default async function GamesPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  // Section Jeux coupée en production (le proxy répond déjà 404) : défense au rendu.
  if (!isSectionEnabled("games")) notFound();

  await requireIdentity();
  const { q = "" } = await searchParams;
  const query = q.trim();
  let games: Game[] = [];
  let problem = "";
  if (query.length >= 2) {
    try {
      games = await igdbSearchGames(query);
    } catch (error) {
      if (error instanceof HttpError && error.status === 503) problem = "La connexion IGDB doit être configurée par l’administrateur.";
      else { console.error("[games] échec IGDB", error); problem = "IGDB est indisponible. Réessayez plus tard."; }
    }
  }
  let platforms: Platform[] = [];
  let rommReady = true;
  if (query.length >= 2) {
    try { platforms = await rommPlatforms(); } catch { rommReady = false; }
  }
  const platformIdByName = new Map(platforms.map((p) => [p.name.toLowerCase(), p.id]));
  if (rommReady === false) problem = problem || "La connexion RomM doit être configurée par l’administrateur.";

  return (
    <div className="page-shell max-w-3xl">
      <h1 className="font-display text-3xl font-bold">Demander un jeu</h1>
      <div className="mb-6 max-w-md">
        <SearchInput basePath="/games" placeholder="Rechercher un jeu…" />
      </div>
      <p className="mb-8 mt-3 max-w-prose text-muted-foreground">Recherchez un jeu dans le catalogue, choisissez votre plateforme, et envoyez la demande. Votre demande sera examinée par l’équipe.</p>
      {problem ? <p role="status" className="mb-6 text-sm text-pending">{problem}</p> : null}
      {query.length < 2 ? (
        <p className="text-sm text-muted-foreground">Tapez au moins 2 caractères pour rechercher un jeu.</p>
      ) : games.length === 0 ? (
        <div className="flex flex-col items-center gap-3 py-16 text-center">
          <SearchX aria-hidden="true" className="size-8 text-muted-foreground" />
          <p className="text-sm text-muted-foreground">Aucun jeu trouvé pour « {query} ».</p>
        </div>
      ) : (
        <ul className="divide-y divide-border">
          {games.map((game) => {
            const platform = game.platforms[0];
            const rommPlatformId = platform ? platformIdByName.get(platform.name.toLowerCase()) : undefined;
            if (!rommPlatformId) return null;
            return (
              <li key={game.id} className="space-y-3 py-5">
                <p className="break-words font-medium">{game.name}</p>
                <div className="flex flex-wrap gap-2">
                  {game.platforms.map((p) => (
                    <span key={p.id} className="rounded-full bg-secondary px-2 py-0.5 text-xs text-muted-foreground">{p.name}</span>
                  ))}
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <ActionForm action={requestGame} submitLabel="Demander ce jeu" className="space-y-3">
                    <input type="hidden" name="title" value={game.name} />
                    <input type="hidden" name="platformId" value={String(rommPlatformId)} />
                  </ActionForm>
                  <ActionForm action={saveGameFavorite} submitLabel="Ajouter aux favoris" className="space-y-3">
                    <input type="hidden" name="title" value={game.name} />
                    <input type="hidden" name="platformId" value={String(rommPlatformId)} />
                  </ActionForm>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
