import { env, integrationConfigured } from "@/lib/env";

export class JellyfinError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

type JellyfinItem = {
  Id: string;
  Name: string;
  Type?: string;
  ProductionYear?: number | null;
  ProviderIds?: Record<string, string>;
};

const TIMEOUT_MS = 6_000;
const MAX_ATTEMPTS = 2;

/**
 * En-tête d'authentification unique de Jellyfin.
 * `X-Emby-Token` est refusé en 401 : seul le format `MediaBrowser` est accepté.
 * La clé reste un secret serveur, jamais exposée au navigateur.
 */
export function jellyfinAuthHeaders(apiKey = env().JELLYFIN_API_KEY): Record<string, string> {
  return { Authorization: `MediaBrowser Token="${apiKey}"` };
}

/**
 * Client Jellyfin : lecture seule, timeout + retries bornés.
 * Une panne de Jellyfin ne doit jamais faire échouer le reste de l'application.
 */
export class JellyfinClient {
  private readonly baseUrl: string;
  private readonly apiKey: string;

  constructor() {
    if (!integrationConfigured("jellyfin")) {
      throw new JellyfinError(503, "JELLYFIN_NOT_CONFIGURED", "Jellyfin n'est pas configuré");
    }
    const { JELLYFIN_URL, JELLYFIN_API_KEY } = env();
    this.baseUrl = JELLYFIN_URL.replace(/\/+$/, "");
    this.apiKey = JELLYFIN_API_KEY;
  }

  private async request<T>(path: string, query: Record<string, string> = {}): Promise<T> {
    const url = new URL(`${this.baseUrl}${path}`);
    for (const [key, value] of Object.entries(query)) url.searchParams.set(key, value);

    let lastError: unknown;
    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
      try {
        const response = await fetch(url, {
          headers: { Accept: "application/json", ...jellyfinAuthHeaders(this.apiKey) },
          signal: AbortSignal.timeout(TIMEOUT_MS),
          redirect: "error",
          next: { revalidate: 300 },
        });
        if (response.ok) return (await response.json()) as T;
        lastError = new JellyfinError(response.status, "JELLYFIN_UNAVAILABLE", `Jellyfin a répondu ${response.status}`);
      } catch (error) {
        lastError =
          error instanceof JellyfinError
            ? error
            : new JellyfinError(504, "JELLYFIN_TIMEOUT", "Jellyfin n'a pas répondu à temps");
      }
      if (attempt < MAX_ATTEMPTS) await new Promise((resolve) => setTimeout(resolve, 300));
    }
    throw lastError;
  }

  /** Identifiants TMDB de toute la bibliothèque, en une seule lecture. */
  async tmdbIds(): Promise<Set<string>> {
    const response = await this.request<{ Items: JellyfinItem[] }>("/Items", {
      Recursive: "true",
      IncludeItemTypes: "Movie,Series",
      Fields: "ProviderIds",
      Limit: "5000",
    });

    const ids = new Set<string>();
    for (const item of response.Items ?? []) {
      const tmdbId = item.ProviderIds?.Tmdb;
      if (tmdbId) ids.add(`${item.Type === "Series" ? "tv" : "movie"}:${tmdbId}`);
    }
    return ids;
  }

  /** Titres de la bibliothèque (recherche locale d'un contenu précis). */
  async search(term: string): Promise<JellyfinItem[]> {
    const response = await this.request<{ Items: JellyfinItem[] }>("/Items", {
      searchTerm: term,
      Recursive: "true",
      IncludeItemTypes: "Movie,Series",
      Fields: "ProviderIds",
      Limit: "20",
    });
    return response.Items ?? [];
  }

  /** Identifiants Deezer des albums de la bibliothèque musicale. */
  async musicIds(): Promise<Set<string>> {
    const response = await this.request<{ Items: JellyfinItem[] }>("/Items", {
      Recursive: "true",
      IncludeItemTypes: "MusicAlbum",
      Fields: "ProviderIds",
      Limit: "5000",
    });

    const ids = new Set<string>();
    for (const item of response.Items ?? []) {
      const deezerId = item.ProviderIds?.Deezer;
      if (deezerId) ids.add(`album:${deezerId}`);
    }
    return ids;
  }
}

export function jellyfinConfigured(): boolean {
  return integrationConfigured("jellyfin");
}

let client: JellyfinClient | undefined;

export function jellyfin(): JellyfinClient {
  client ??= new JellyfinClient();
  return client;
}
