import {
  deezerAlbum,
  deezerChartAlbums,
  deezerSearchAlbums,
  itunesSearchAlbums,
  musicBrainzRelease,
} from "./client";
import type { DeezerAlbum, ItunesAlbum } from "./types";

export { MusicError } from "./client";
export type { DeezerAlbum } from "./types";

/** Modèle normalisé utilisé par l'UI (cartes, recherche, fiches). */
export interface MusicSummary {
  /** Identifiant de catalogue canonique (album Deezer). */
  albumId: number;
  title: string;
  artist: string;
  cover: string | null;
  year: number | null;
  genre: string | null;
  trackCount: number;
}

export interface MusicTrack {
  title: string;
  duration: number | null;
  trackNumber: number;
}

export interface MusicDetails extends MusicSummary {
  coverLarge: string | null;
  releaseDate: string | null;
  label: string | null;
  genres: string[];
  tracks: MusicTrack[];
  duration: number | null;
}

export interface MusicSearchResult {
  items: MusicSummary[];
  totalResults: number;
}

/** La musique repose sur des API gratuites sans clé : toujours « configurée ». */
export function musicConfigured(): boolean {
  return true;
}

function normalize(value: string): string {
  return value.normalize("NFKC").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

function yearOf(date: string | null | undefined): number | null {
  if (!date) return null;
  const year = Number(date.slice(0, 4));
  return Number.isFinite(year) && year > 1800 ? year : null;
}

/** Passe une pochette iTunes 100×100 en 600×600. */
function itunesCover(url: string | undefined | null, size = 600): string | null {
  if (!url) return null;
  return url.replace(/\/\d+x\d+bb/, `/${size}x${size}bb`);
}

function summarizeDeezer(album: DeezerAlbum): MusicSummary {
  return {
    albumId: album.id,
    title: album.title,
    artist: album.artist?.name ?? "Artiste inconnu",
    cover: album.cover_medium ?? album.cover ?? album.cover_big ?? null,
    year: yearOf(album.release_date),
    genre: album.genres?.data?.[0]?.name ?? null,
    trackCount: album.nb_tracks ?? 0,
  };
}

function summarizeItunes(album: ItunesAlbum): MusicSummary | null {
  if (!album.collectionId || !album.collectionName) return null;
  return {
    albumId: album.collectionId,
    title: album.collectionName,
    artist: album.artistName ?? "Artiste inconnu",
    cover: itunesCover(album.artworkUrl100, 600),
    year: yearOf(album.releaseDate),
    genre: album.primaryGenreName ?? null,
    trackCount: album.trackCount ?? 0,
  };
}

/**
 * Recherche d'albums : Deezer (canonique) enrichi d'iTunes.
 * Les résultats iTunes sans équivalent Deezer sont résolus vers un identifiant
 * Deezer (meilleur effort, nombre borné) afin de garder un espace d'identifiants
 * unique, réutilisé tel quel par le pipeline de demandes.
 */
export async function searchMusic(query: string): Promise<MusicSearchResult> {
  const trimmed = query.trim();
  if (trimmed.length < 2) return { items: [], totalResults: 0 };

  const [deezer, itunes] = await Promise.all([
    deezerSearchAlbums(trimmed).catch(() => [] as DeezerAlbum[]),
    itunesSearchAlbums(trimmed).catch(() => ({ results: [] })),
  ]);

  const items: MusicSummary[] = [];
  const seen = new Set<string>();
  for (const album of deezer) {
    const summary = summarizeDeezer(album);
    items.push(summary);
    seen.add(normalize(`${summary.artist} ${summary.title}`));
  }

  // Résolution best-effort des albums iTunes absents de Deezer (au plus 5).
  const extra = (itunes.results ?? [])
    .map(summarizeItunes)
    .filter((item): item is MusicSummary => item !== null)
    .filter((item) => !seen.has(normalize(`${item.artist} ${item.title}`)))
    .slice(0, 5);

  const resolved = await Promise.all(
    extra.map(async (item) => {
      try {
        const match = (await deezerSearchAlbums(`${item.artist} ${item.title}`, 1))[0];
        if (!match) return null;
        const summary = summarizeDeezer(match);
        if (seen.has(normalize(`${summary.artist} ${summary.title}`))) return null;
        seen.add(normalize(`${summary.artist} ${summary.title}`));
        return summary;
      } catch {
        return null;
      }
    }),
  );

  for (const summary of resolved) if (summary) items.push(summary);

  return { items, totalResults: items.length };
}

/** Détails d'un album : Deezer + enrichissement iTunes + repli MusicBrainz. */
export async function musicDetails(albumId: number): Promise<MusicDetails> {
  if (!Number.isInteger(albumId) || albumId <= 0) {
    const { MusicError } = await import("./client");
    throw new MusicError(404, "MUSIC_NOT_FOUND", "Album introuvable");
  }

  const album = await deezerAlbum(albumId);
  const base = summarizeDeezer(album);
  const coverLarge = album.cover_xl ?? album.cover_big ?? base.cover;
  const genres = (album.genres?.data ?? []).map((g) => g.name).filter(Boolean);
  const tracks: MusicTrack[] = (album.tracks?.data ?? [])
    .slice()
    .sort((a, b) => (a.track_position ?? 0) - (b.track_position ?? 0))
    .map((track) => ({
      title: track.title,
      duration: track.duration ?? null,
      trackNumber: track.track_position ?? 0,
    }));

  // Enrichissement iTunes : genre, label, pochette de repli.
  let label = album.label ?? null;
  let genre = base.genre;
  let cover = base.cover;
  try {
    const itunes = await itunesSearchAlbums(`${base.artist} ${base.title}`, 5);
    const match = (itunes.results ?? []).find(
      (r): r is ItunesAlbum => "collectionName" in r && normalize(r.collectionName ?? "") === normalize(base.title),
    );
    if (match) {
      if (!genre && match.primaryGenreName) genre = match.primaryGenreName;
      if (!label && match.copyright) label = match.copyright;
      if (!cover) cover = itunesCover(match.artworkUrl100, 600);
    }
  } catch {
    // enrichissement optionnel
  }

  // Repli pochette via Cover Art Archive (MusicBrainz) si toujours absente.
  let finalCover = cover;
  if (!finalCover) {
    const mbid = await musicBrainzRelease(`release:"${base.title}" AND artist:"${base.artist}"`);
    if (mbid) finalCover = `https://coverartarchive.org/release/${mbid}/front-500`;
  }

  return {
    ...base,
    cover,
    coverLarge: coverLarge ?? cover,
    year: base.year ?? yearOf(album.release_date),
    releaseDate: album.release_date ?? null,
    label,
    genre,
    genres: genres.length ? genres : genre ? [genre] : [],
    tracks,
    duration: album.duration ?? (tracks.reduce((sum, t) => sum + (t.duration ?? 0), 0) || null),
    trackCount: album.nb_tracks ?? tracks.length,
  };
}

/** Albums du moment (charts Deezer). */
export async function popularMusic(limit = 25): Promise<MusicSummary[]> {
  try {
    const albums = await deezerChartAlbums(limit);
    return albums.map(summarizeDeezer);
  } catch {
    return [];
  }
}