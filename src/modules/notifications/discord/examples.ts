import { env } from "@/lib/env";
import { loadMedia } from "@/modules/taste/media";
import { embed } from "./embed";

// Exemples fixes, indépendants de la bibliothèque et des préférences des comptes.
export async function examples() {
  const film = { mediaType: "movie", tmdbId: 157336 } as const;
  const series = { mediaType: "tv", tmdbId: 66732 } as const;
  const data = await loadMedia([film, series], 2);
  const display = { artwork: true, synopsis: true, rating: true };
  const origin = env().APP_URL;
  return {
    movie: embed(data.get("movie:157336") ?? { ...film, title: "Interstellar", year: 2014, runtime: 169,
      overview: "Une équipe d’explorateurs quitte la Terre à la recherche d’un nouveau foyer pour l’humanité.",
      genres: [{ id: 878, name: "Science-fiction" }] }, display, origin),
    tv: embed(data.get("tv:66732") ?? { ...series, title: "Stranger Things", year: 2016,
      overview: "À Hawkins, la disparition d’un garçon entraîne ses amis sur la piste d’un mystérieux laboratoire.",
      genres: [{ id: 9648, name: "Mystère" }] }, display, origin, "8 épisodes"),
  };
}
