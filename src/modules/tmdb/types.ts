/** Réponses brutes de l'API TMDB (sous-ensemble utilisé par JellyWish). */

export type TmdbMediaType = "movie" | "tv" | "person";

export interface TmdbListItem {
  id: number;
  media_type?: TmdbMediaType;
  adult?: boolean;
  backdrop_path?: string | null;
  poster_path?: string | null;
  overview?: string;
  original_language?: string;
  popularity?: number;
  vote_average?: number;
  vote_count?: number;
  genre_ids?: number[];
  title?: string;
  original_title?: string;
  release_date?: string;
  name?: string;
  original_name?: string;
  first_air_date?: string;
}

export interface TmdbListResponse {
  page: number;
  results: TmdbListItem[];
  total_pages: number;
  total_results: number;
}

export interface TmdbGenre {
  id: number;
  name: string;
}

export interface TmdbCastMember {
  id: number;
  name: string;
  character?: string;
  profile_path?: string | null;
  order?: number;
}

export interface TmdbCrewMember {
  id: number;
  name: string;
  job?: string;
  department?: string;
}

export interface TmdbCredits {
  cast: TmdbCastMember[];
  crew: TmdbCrewMember[];
}

export interface TmdbSeason {
  id: number;
  name: string;
  season_number: number;
  air_date?: string | null;
  episode_count: number;
  poster_path?: string | null;
  overview?: string;
}

export interface TmdbMovieDetail {
  id: number;
  title: string;
  original_title: string;
  overview: string;
  poster_path?: string | null;
  backdrop_path?: string | null;
  release_date?: string;
  runtime?: number | null;
  status?: string;
  tagline?: string;
  vote_average?: number;
  vote_count?: number;
  popularity?: number;
  original_language?: string;
  genres?: TmdbGenre[];
  credits?: TmdbCredits;
  release_dates?: {
    results: {
      iso_3166_1: string;
      release_dates: { certification?: string; release_date?: string }[];
    }[];
  };
  imdb_id?: string | null;
  keywords?: { keywords?: TmdbGenre[] };
  belongs_to_collection?: TmdbGenre | null;
  recommendations?: TmdbListResponse;
}

export interface TmdbTvDetail {
  id: number;
  name: string;
  original_name: string;
  overview: string;
  poster_path?: string | null;
  backdrop_path?: string | null;
  first_air_date?: string;
  last_air_date?: string | null;
  keywords?: { results?: TmdbGenre[] };
  created_by?: TmdbGenre[];
  recommendations?: TmdbListResponse;
  number_of_seasons?: number;
  number_of_episodes?: number;
  status?: string;
  type?: string;
  tagline?: string;
  vote_average?: number;
  vote_count?: number;
  popularity?: number;
  original_language?: string;
  genres?: TmdbGenre[];
  credits?: TmdbCredits;
  seasons?: TmdbSeason[];
  next_episode_to_air?: { air_date?: string | null; name?: string; episode_number?: number; season_number?: number } | null;
  networks?: { id: number; name: string; logo_path?: string | null }[];
  episode_run_time?: number[];
  content_ratings?: {
    results: { iso_3166_1: string; rating: string }[];
  };
}
