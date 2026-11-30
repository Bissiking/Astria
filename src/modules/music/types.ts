/** Réponses brutes des API musicales gratuites (sous-ensemble utilisé). */

// --- Deezer ----------------------------------------------------------------
export interface DeezerArtist {
  id: number;
  name: string;
}

export interface DeezerAlbum {
  id: number;
  title: string;
  cover?: string | null;
  cover_small?: string | null;
  cover_medium?: string | null;
  cover_big?: string | null;
  cover_xl?: string | null;
  artist?: DeezerArtist;
  nb_tracks?: number;
  record_type?: string;
  release_date?: string;
  genres?: { data?: { id: number; name: string }[] };
  tracks?: { data?: DeezerTrack[] };
  label?: string;
  upc?: string;
  duration?: number;
}

export interface DeezerTrack {
  id: number;
  title: string;
  duration?: number;
  track_position?: number;
}

export interface DeezerSearchResponse {
  data?: DeezerAlbum[];
  total?: number;
}

// --- iTunes ----------------------------------------------------------------
export interface ItunesAlbum {
  wrapperType?: string;
  collectionId?: number;
  collectionName?: string;
  artistName?: string;
  artworkUrl100?: string;
  releaseDate?: string;
  primaryGenreName?: string;
  trackCount?: number;
  copyright?: string;
}

export interface ItunesTrack {
  wrapperType?: string;
  trackNumber?: number;
  trackName?: string;
  trackTimeMillis?: number;
}

export interface ItunesResponse {
  resultCount?: number;
  results?: (ItunesAlbum | ItunesTrack)[];
}

// --- MusicBrainz -----------------------------------------------------------
export interface MusicBrainzRelease {
  id: string;
  title?: string;
  date?: string;
}

export interface MusicBrainzResponse {
  releases?: MusicBrainzRelease[];
}