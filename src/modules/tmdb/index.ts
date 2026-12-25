import { tmdb, TmdbError } from "./client";
import type { CatalogFilters } from "@/lib/catalog";
import type {
  TmdbListItem,
  TmdbListResponse,
  TmdbMovieDetail,
  TmdbTvDetail,
} from "./types";

export { TmdbError };
export type { TmdbMovieDetail, TmdbTvDetail };

export type MediaType = "movie" | "tv";

/** Modèle normalisé utilisé par l'UI (cartes, recherche, fiches). */
export interface MediaSummary {
  tmdbId: number;
  mediaType: MediaType;
  title: string;
  originalTitle: string;
  posterPath: string | null;
  backdropPath: string | null;
  year: number | null;
  overview: string;
  voteAverage: number;
  voteCount: number;
  popularity: number;
  genreIds: number[];
  releaseDate: string | null;
}

export interface MediaDetails extends MediaSummary {
  keywords: { id: number; name: string }[];
  collection: { id: number; name: string } | null;
  related: MediaSummary[];
  status: string;
  tagline: string;
  runtime: number | null;
  genres: { id: number; name: string }[];
  certification: string | null;
  language: string;
  cast: { id: number; name: string; character: string; profilePath: string | null }[];
  crew: { id: number; name: string; job: string }[];
}

export interface TvDetails extends MediaDetails {
  seasons: {
    id: number;
    name: string;
    seasonNumber: number;
    airDate: string | null;
    episodeCount: number;
    posterPath: string | null;
  }[];
  numberOfSeasons: number;
  numberOfEpisodes: number;
  nextEpisode: { airDate: string | null; name: string; episodeNumber: number; seasonNumber: number } | null;
}

export interface SearchResult {
  items: MediaSummary[];
  page: number;
  totalPages: number;
  totalResults: number;
}

const IMAGE_BASE = "https://image.tmdb.org/t/p";

export function posterUrl(path: string | null, size: "w342" | "w500" | "w780" = "w500") {
  return path ? `${IMAGE_BASE}/${size}${path}` : null;
}

export function backdropUrl(path: string | null, size: "w780" | "w1280" = "w1280") {
  return path ? `${IMAGE_BASE}/${size}${path}` : null;
}

export function profileUrl(path: string | null, size: "w185" | "w342" = "w185") {
  return path ? `${IMAGE_BASE}/${size}${path}` : null;
}

function yearOf(date: string | undefined | null): number | null {
  if (!date) return null;
  const year = Number(date.slice(0, 4));
  return Number.isFinite(year) && year > 1870 ? year : null;
}

function toMediaType(item: TmdbListItem): MediaType | null {
  if (item.media_type === "movie" || item.media_type === "tv") return item.media_type;
  if (item.media_type === "person") return null;
  if (item.title !== undefined) return "movie";
  if (item.name !== undefined) return "tv";
  return null;
}

function summarize(item: TmdbListItem, fallbackType?: MediaType): MediaSummary | null {
  const mediaType = fallbackType ?? toMediaType(item);
  if (!mediaType) return null;

  const title = mediaType === "movie" ? (item.title ?? item.original_title ?? "") : (item.name ?? item.original_name ?? "");
  const originalTitle = mediaType === "movie" ? (item.original_title ?? "") : (item.original_name ?? "");
  const releaseDate = mediaType === "movie" ? (item.release_date ?? null) : (item.first_air_date ?? null);

  return {
    tmdbId: item.id,
    mediaType,
    title,
    originalTitle,
    posterPath: item.poster_path ?? null,
    backdropPath: item.backdrop_path ?? null,
    year: yearOf(releaseDate),
    overview: item.overview ?? "",
    voteAverage: item.vote_average ?? 0,
    voteCount: item.vote_count ?? 0,
    popularity: item.popularity ?? 0,
    genreIds: item.genre_ids ?? [],
    releaseDate: releaseDate || null,
  };
}

function certificationOf(movie: TmdbMovieDetail | null, tv: TmdbTvDetail | null, countries = ["FR", "US", "GB"]): string | null {

  for (const country of countries) {
    const release = movie?.release_dates?.results
      .find((entry) => entry.iso_3166_1 === country)
      ?.release_dates?.[0]?.certification;
    if (release) return release;
    const rating = tv?.content_ratings?.results.find((entry) => entry.iso_3166_1 === country)?.rating;
    if (rating) return rating;
  }
  return null;
}

function commonDetails(detail: TmdbMovieDetail | TmdbTvDetail, mediaType: MediaType): MediaDetails {
  const movie = mediaType === "movie" ? detail as TmdbMovieDetail : null;
  const tv = movie ? null : (detail as TmdbTvDetail);

  const title = movie ? movie.title : tv!.name;
  const originalTitle = movie ? movie.original_title : tv!.original_name;
  const releaseDate = movie ? movie.release_date : tv!.first_air_date;

  const cast = (detail.credits?.cast ?? [])
    .slice(0, 12)
    .map((member) => ({
      id: member.id,
      name: member.name,
      character: member.character ?? "",
      profilePath: member.profile_path ?? null,
    }));

  const crew = (detail.credits?.crew ?? [])
    .filter((member) => member.job === "Director" || member.job === "Creator" || member.job === "Screenplay")
    .slice(0, 6)
    .map((member) => ({ id: member.id, name: member.name, job: member.job ?? "" }));

  return {
    tmdbId: detail.id,
    mediaType,
    title,
    originalTitle,
    posterPath: detail.poster_path ?? null,
    backdropPath: detail.backdrop_path ?? null,
    year: yearOf(releaseDate),
    overview: detail.overview ?? "",
    voteAverage: detail.vote_average ?? 0,
    voteCount: detail.vote_count ?? 0,
    popularity: detail.popularity ?? 0,
    genreIds: (detail.genres ?? []).map((genre) => genre.id),
    releaseDate: releaseDate || null,
    status: detail.status ?? "Inconnu",
    tagline: detail.tagline ?? "",
    runtime: movie?.runtime ?? null,
    genres: (detail.genres ?? []).map((genre) => ({ id: genre.id, name: genre.name })),
    certification: certificationOf(movie, tv),
    language: detail.original_language ?? "",
    cast,
    crew: [...crew, ...(tv?.created_by ?? []).map(({ id, name }) => ({ id, name, job: "Creator" }))]
      .filter((member, i, members) => i === members.findIndex(other => other.job === member.job && other.id === member.id)),
    keywords: movie?.keywords?.keywords ?? tv?.keywords?.results ?? [],
    collection: movie?.belongs_to_collection ?? null,
    related: (detail.recommendations?.results ?? []).filter((item) => !item.adult)
      .map((item) => summarize(item, mediaType)).filter((item): item is MediaSummary => !!item),
  };
}

function pageParams(page: number | undefined) {
  const safePage = Math.min(Math.max(page ?? 1, 1), 500);
  return { page: safePage };
}

/** Recherche multi (films + séries), personnes exclues. */
export async function searchMedia(
  query: string,
  options: { page?: number; includeAdult?: boolean } = {},
): Promise<SearchResult> {
  const trimmed = query.trim();
  if (trimmed.length < 2) return { items: [], page: 1, totalPages: 0, totalResults: 0 };

  const response = await tmdb().get<TmdbListResponse>(
    "/search/multi",
    { query: trimmed, include_adult: options.includeAdult ?? false, ...pageParams(options.page) },
    60,
  );

  return {
    items: response.results
      .map((item) => summarize(item))
      .filter((item): item is MediaSummary => item !== null),
    page: response.page,
    totalPages: response.total_pages,
    totalResults: response.total_results,
  };
}

async function list(
  path: string,
  query: Record<string, string | number | undefined>,
  fallbackType?: MediaType,
): Promise<SearchResult> {
  const response = await tmdb().get<TmdbListResponse>(path, query);
  return {
    items: response.results
      .map((item) => summarize(item, fallbackType))
      .filter((item): item is MediaSummary => item !== null),
    page: response.page,
    totalPages: response.total_pages,
    totalResults: response.total_results,
  };
}

export async function personTitles(personId: number, role: "cast" | "crew") {
  const credits = await tmdb().get<{ cast: TmdbListItem[]; crew: (TmdbListItem & { job: string })[] }>(
    "/person/" + personId + "/combined_credits", {}, 86400,
  );
  const items = role === "cast" ? credits.cast : credits.crew.filter(c => c.job === "Director" || c.job === "Creator");
  return items.filter(item => !item.adult).map(item => summarize(item))
    .filter((item): item is MediaSummary => !!item && !!item.title)
    .sort((a,b) => b.popularity - a.popularity).slice(0, 6);
}

export function trending(mediaType: MediaType, window: "day" | "week" = "week", page?: number) {
  return list(`/trending/${mediaType}/${window}`, { ...pageParams(page) }, mediaType);
}

export function popularMovies(page?: number) {
  return list("/movie/popular", { ...pageParams(page) }, "movie");
}

export function popularTv(page?: number) {
  return list("/tv/popular", { ...pageParams(page) }, "tv");
}

export function upcomingMovies(page?: number) {
  return list("/movie/upcoming", { ...pageParams(page) }, "movie");
}

export function nowPlayingMovies(page?: number) {
  return list("/movie/now_playing", { ...pageParams(page) }, "movie");
}

export function onTheAirTv(page?: number) {
  return list("/tv/on_the_air", { ...pageParams(page) }, "tv");
}

export async function catalogMedia(type: MediaType, filters: CatalogFilters, page: number) {
  const year = type === "movie" ? { primary_release_year: filters.year } : { first_air_date_year: filters.year };
  if (filters.q) {
    const result = await list(`/search/${type}`, { query: filters.q, include_adult: "false", ...year, ...pageParams(page) }, type);
    return { ...result, items: filters.genre ? result.items.filter((item) => item.genreIds.includes(filters.genre)) : result.items };
  }
  const sort = filters.sort === "recent" ? (type === "movie" ? "primary_release_date.desc" : "first_air_date.desc")
    : filters.sort === "rated" ? "vote_average.desc" : "popularity.desc";
  return list(`/discover/${type}`, {
    ...pageParams(page), ...year, include_adult: "false", with_genres: filters.genre || undefined, sort_by: sort,
    "vote_count.gte": filters.sort === "rated" ? 50 : undefined,
  }, type);
}

export async function movieDetails(id: number): Promise<MediaDetails> {
  const detail = await tmdb().get<TmdbMovieDetail>(`/movie/${id}`, { append_to_response: "credits,release_dates,keywords,recommendations" });
  return commonDetails(detail, "movie");
}

export async function tvDetails(id: number): Promise<TvDetails> {
  const detail = await tmdb().get<TmdbTvDetail>(`/tv/${id}`, { append_to_response: "credits,content_ratings,keywords,recommendations" });
  const base = commonDetails(detail, "tv");

  return {
    ...base,
    runtime: detail.episode_run_time?.[0] ?? null,
    seasons: (detail.seasons ?? [])
      .filter((season) => season.season_number > 0)
      .map((season) => ({
        id: season.id,
        name: season.name,
        seasonNumber: season.season_number,
        airDate: season.air_date ?? null,
        episodeCount: season.episode_count,
        posterPath: season.poster_path ?? null,
      })),
    numberOfSeasons: detail.number_of_seasons ?? 0,
    numberOfEpisodes: detail.number_of_episodes ?? 0,
    nextEpisode: detail.next_episode_to_air
      ? {
          airDate: detail.next_episode_to_air.air_date ?? null,
          name: detail.next_episode_to_air.name ?? "",
          episodeNumber: detail.next_episode_to_air.episode_number ?? 0,
          seasonNumber: detail.next_episode_to_air.season_number ?? 0,
        }
      : null,
  };
}

/** Détails quel que soit le type, pour les routes dynamiques. */
export async function expectedTvEpisodes(id: number) {
  const detail = await tmdb().get<TmdbTvDetail>(`/tv/${id}`, {}, 21_600);
  if (!Array.isArray(detail.seasons)) throw new TmdbError(502, "TMDB_INCOMPLETE", "Saisons TMDB manquantes");
  return Object.fromEntries(detail.seasons.filter((season) => season.season_number > 0)
    .map((season) => [season.season_number, season.episode_count]));
}

export async function tvSeasonEpisodes(id: number, season: number) {
  const result = await tmdb().get<{ episodes: { episode_number: number; name: string; air_date: string | null }[] }>(`/tv/${id}/season/${season}`);
  return result.episodes.map((episode) => ({ number: episode.episode_number, name: episode.name, airDate: episode.air_date }));
}

export async function mediaDetails(mediaType: MediaType, id: number): Promise<MediaDetails | TvDetails> {
  return mediaType === "movie" ? movieDetails(id) : tvDetails(id);
}

type GenreListResponse = { genres: { id: number; name: string }[] };

async function genreList(mediaType: MediaType): Promise<Map<number, string>> {
  const path = mediaType === "movie" ? "/genre/movie/list" : "/genre/tv/list";
  const response = await tmdb().get<GenreListResponse>(path, {}, 86_400);
  return new Map(response.genres.map((genre) => [genre.id, genre.name]));
}

export async function allGenres(mediaType: MediaType) {
  return [...await genreList(mediaType)];
}

/** Noms de genres pour des identifiants TMDB (lecture de listes mise en cache). */
export async function genreNames(ids: number[], mediaType: MediaType): Promise<string[]> {
  if (ids.length === 0) return [];
  try {
    const genres = await genreList(mediaType);
    return ids.map((id) => genres.get(id)).filter((name): name is string => Boolean(name));
  } catch {
    return [];
  }
}
