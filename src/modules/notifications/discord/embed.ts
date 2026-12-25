import type { MediaDetails } from "@/modules/tmdb";

type Title = Pick<MediaDetails, "mediaType" | "tmdbId" | "title"> & Partial<MediaDetails>;
export type Display = { artwork: boolean; synopsis: boolean; rating: boolean };

function clean(raw: string, length: number) {
  const value = raw.replace(/https?:\/\/\S+/gi, "").replace(/[@<>*_~`|[\]\\]/g, "").replace(/\s+/g, " ").trim();
  return value.length > length ? value.slice(0, length - 1).replace(/[\ud800-\udbff]$/, "").trimEnd() + "…" : value;
}

export function embed(item: Title, display: Display, origin: string, availability?: string) {
  const film = item.mediaType === "movie";
  const image = item.backdropPath;
  const poster = item.posterPath;
  const valid = (path?: string | null) => !!path && /^\/[a-zA-Z0-9_-]+\.(jpg|png|webp)$/.test(path);
  const fields: { name: string; value: string; inline: boolean }[] = [];
  if (availability) fields.push({ name: "Sur Jellyfin", value: availability, inline: true });
  else if (film && item.runtime) fields.push({ name: "Durée", value: Math.floor(item.runtime / 60) + " h " + String(item.runtime % 60).padStart(2, "0"), inline: true });
  const genres = clean(item.genres?.slice(0, 2).map(g => g.name).join(" · ") ?? "", 65);
  if (genres) fields.push({ name: "Genres", value: genres, inline: true });
  if (display.rating && item.voteCount && item.voteAverage != null)
    fields.push({ name: "TMDB", value: "★ " + item.voteAverage.toFixed(1).replace(".", ",") + "/10", inline: true });
  const description = display.synopsis && clean(item.overview ?? "", 270);
  return {
    color: film ? 0xb79aff : 0x54d9c0,
    author: { name: film ? "Nouveau film sur Jellyfin" : "Nouvelle série sur Jellyfin" },
    title: (clean(item.title, 150) || (film ? "Film" : "Série")) + (item.year ? " (" + item.year + ")" : ""),
    ...(item.tmdbId && { url: new URL("/media/" + item.mediaType + "/" + item.tmdbId, origin).href }),
    ...(description && { description }),
    fields,
    ...(display.artwork && valid(image) && { image: { url: "https://image.tmdb.org/t/p/w780" + image } }),
    ...(display.artwork && valid(poster) && { thumbnail: { url: "https://image.tmdb.org/t/p/w185" + poster } }),
    footer: { text: "Astria  •  Nouveautés Jellyfin" },
  };
}

export type Embed = ReturnType<typeof embed>;

export function customize(sample: Embed, options: Display): Embed {
  return {
    ...sample, description: options.synopsis ? sample.description : undefined,
    fields: sample.fields.filter(field => options.rating || field.name !== "TMDB"),
    image: options.artwork ? sample.image : undefined,
    thumbnail: options.artwork ? sample.thumbnail : undefined,
  };
}
