import { HttpError } from "@/lib/api";
import type {
  DeezerAlbum,
  DeezerSearchResponse,
  ItunesResponse,
  MusicBrainzResponse,
} from "./types";

export class MusicError extends HttpError {
  constructor(status: number, code: string, message: string) {
    super(status, code, message);
  }
}

const TIMEOUT_MS = 8_000;
const MAX_ATTEMPTS = 2;
/** MusicBrainz exige un User-Agent identifiant l'application. */
const USER_AGENT = "JellyWish/0.1 (https://github.com/jellywish)";

type Query = Record<string, string | number | undefined | null>;

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** GET JSON générique : timeout, retries bornés, erreurs structurées. */
async function getJson<T>(url: URL | string, revalidate = 3_600, headers: Record<string, string> = {}): Promise<T> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    try {
      const response = await fetch(url, {
        next: { revalidate },
        signal: AbortSignal.timeout(TIMEOUT_MS),
        redirect: "follow",
        headers: { Accept: "application/json", ...headers },
      });
      if (response.ok) return (await response.json()) as T;
      if (response.status === 404) throw new MusicError(404, "MUSIC_NOT_FOUND", "Contenu introuvable");
      lastError = new MusicError(502, "MUSIC_UNAVAILABLE", `Service musical indisponible (${response.status})`);
    } catch (error) {
      if (error instanceof MusicError && error.status === 404) throw error;
      lastError = error instanceof MusicError ? error : new MusicError(504, "MUSIC_TIMEOUT", "Service musical injoignable");
    }
    if (attempt < MAX_ATTEMPTS) await sleep(250 * attempt);
  }
  throw lastError instanceof MusicError ? lastError : new MusicError(502, "MUSIC_UNAVAILABLE", "Service musical indisponible");
}

function withQuery(base: string, query: Query): URL {
  const url = new URL(base);
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined && value !== null && value !== "") url.searchParams.set(key, String(value));
  }
  return url;
}

// --- Deezer (source canonique : identifiants numériques stables) -----------
const DEEZER = "https://api.deezer.com";

export async function deezerSearchAlbums(query: string, limit = 25): Promise<DeezerAlbum[]> {
  const url = withQuery(`${DEEZER}/search/album`, { q: query, limit });
  const data = await getJson<DeezerSearchResponse>(url, 600);
  return data.data ?? [];
}

export async function deezerAlbum(id: number): Promise<DeezerAlbum> {
  return getJson<DeezerAlbum>(`${DEEZER}/album/${id}`, 86_400);
}

export async function deezerChartAlbums(limit = 25): Promise<DeezerAlbum[]> {
  const data = await getJson<DeezerSearchResponse>(`${DEEZER}/chart/0/albums?limit=${limit}`, 1_800);
  return data.data ?? [];
}

// --- iTunes (enrichissement + recherche secondaire) ------------------------
const ITUNES = "https://itunes.apple.com";

export async function itunesSearchAlbums(query: string, limit = 25): Promise<ItunesResponse> {
  const url = withQuery(`${ITUNES}/search`, { term: query, entity: "album", limit, country: "FR" });
  return getJson<ItunesResponse>(url, 3_600);
}

// --- MusicBrainz (repli pochette / métadonnées) ----------------------------
const MUSICBRAINZ = "https://musicbrainz.org/ws/2";

export async function musicBrainzRelease(query: string): Promise<string | null> {
  try {
    const url = withQuery(`${MUSICBRAINZ}/release/`, { query, fmt: "json", limit: 1 });
    const data = await getJson<MusicBrainzResponse>(url, 86_400, { "User-Agent": USER_AGENT });
    return data.releases?.[0]?.id ?? null;
  } catch {
    return null;
  }
}