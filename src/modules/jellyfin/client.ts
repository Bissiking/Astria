import { env, integrationConfigured } from "@/lib/env";
import { z } from "zod";

export class JellyfinError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

const libraryPage = z.object({
  StartIndex: z.number().int().nonnegative(),
  TotalRecordCount: z.number().int().nonnegative(),
  Items: z.array(z.object({
    Id: z.string().min(1),
    Name: z.string(),
    Type: z.enum(["Movie", "Series", "Season", "Episode", "MusicAlbum"]),
    ProviderIds: z.record(z.string(), z.string()).nullish(),
    SeriesId: z.string().nullish(),
    SeasonId: z.string().nullish(),
    IndexNumber: z.number().int().nullish(),
    IndexNumberEnd: z.number().int().nullish(),
    ParentIndexNumber: z.number().int().nullish(),
    IsVirtualItem: z.boolean().optional(),
    LocationType: z.string().optional(),
  })),
});

export type LibraryItem = z.infer<typeof libraryPage>["Items"][number];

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

  private async request(path: string, query: Record<string, string>): Promise<unknown> {
    const url = new URL(`${this.baseUrl}${path}`);
    for (const [key, value] of Object.entries(query)) url.searchParams.set(key, value);

    let lastError: unknown;
    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
      try {
        const response = await fetch(url, {
          headers: { Accept: "application/json", ...jellyfinAuthHeaders(this.apiKey) },
          signal: AbortSignal.timeout(TIMEOUT_MS),
          redirect: "error",
          cache: "no-store",
        });
        if (response.ok) return await response.json();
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

  async libraryItems(userId?: string): Promise<LibraryItem[]> {
    const items: LibraryItem[] = [];
    const seen = new Set<string>();
    let total: number | undefined;
    do {
      const start = items.length;
      const page = libraryPage.parse(await this.request("/Items", {
        Recursive: "true",
        IncludeItemTypes: "Movie,Series,Season,Episode,MusicAlbum",
        Fields: "ProviderIds",
        EnableImages: "false",
        EnableUserData: "false",
        EnableTotalRecordCount: "true",
        IsMissing: "false",
        SortBy: "SortName,ProductionYear",
        StartIndex: String(start),
        Limit: "1000",
        ...(userId ? { UserId: userId } : {}),
      }));
      total ??= page.TotalRecordCount;
      if (page.StartIndex !== start || page.TotalRecordCount !== total ||
          start + page.Items.length > total || (!page.Items.length && start < total)) {
        throw new JellyfinError(502, "JELLYFIN_INCOMPLETE", "La bibliothèque a changé pendant la pagination");
      }
      for (const item of page.Items) {
        if (seen.has(item.Id)) throw new JellyfinError(502, "JELLYFIN_INCOMPLETE", "Pagination Jellyfin incohérente");
        seen.add(item.Id);
        items.push(item);
      }
    } while (items.length < total);
    return items;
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
