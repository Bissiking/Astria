import { HttpError } from "@/lib/api";
import { env, integrationConfigured } from "@/lib/env";

export class TmdbError extends HttpError {
  constructor(status: number, code: string, message: string) {
    super(status, code, message);
  }
}

type Query = Record<string, string | number | boolean | undefined | null>;

const BASE_URL = "https://api.themoviedb.org/3";
const TIMEOUT_MS = 8_000;
const MAX_ATTEMPTS = 3;
const MIN_INTERVAL_MS = 200;
const MAX_QUEUE_MS = 4000;
let nextSlot = 0;
let blockedUntil = 0;
const inFlight = new Map<string, Promise<unknown>>();

async function reserveSlot() {
  const now = Date.now();
  const slot = Math.max(now, nextSlot, blockedUntil);
  if (slot - now > MAX_QUEUE_MS) throw new TmdbError(429, "TMDB_BUSY", "Catalogue temporairement occupé");
  nextSlot = slot + MIN_INTERVAL_MS;
  if (slot > now) await sleep(slot - now);
  if (Date.now() < blockedUntil) throw new TmdbError(429, "TMDB_BUSY", "TMDB demande une pause");
}

/**
 * Client TMDB : timeout, retries bornés, erreurs structurées.
 * Les réponses sont mises en cache par le cache de données Next (revalidate).
 */
export class TmdbClient {
  private readonly apiKey: string;
  private readonly language: string;

  constructor() {
    if (!integrationConfigured("tmdb")) {
      throw new TmdbError(503, "TMDB_NOT_CONFIGURED", "TMDB n'est pas configuré (TMDB_API_KEY manquante)");
    }
    const { TMDB_API_KEY, TMDB_LANGUAGE } = env();
    this.apiKey = TMDB_API_KEY;
    this.language = TMDB_LANGUAGE;
  }

  async get<T>(path: string, query: Query = {}, revalidate = 300): Promise<T> {
    const url = new URL(`${BASE_URL}${path}`);
    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined && value !== null && value !== "") url.searchParams.set(key, String(value));
    }
    url.searchParams.set("api_key", this.apiKey);
    url.searchParams.set("language", this.language);

    const key = `${url.toString()}|${revalidate}`;
    const existing = inFlight.get(key);
    if (existing) return existing as Promise<T>;
    const task = this.execute<T>(url, revalidate);
    inFlight.set(key, task);
    try { return await task; } finally { inFlight.delete(key); }
  }

  private async execute<T>(url: URL, revalidate: number): Promise<T> {
    let lastError: unknown;
    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
      await reserveSlot();
      try {
        const response = await fetch(url, {
          next: { revalidate },
          signal: AbortSignal.timeout(TIMEOUT_MS),
          headers: { Accept: "application/json" },
        });

        if (response.ok) return (await response.json()) as T;

        if (response.status === 404) {
          throw new TmdbError(404, "TMDB_NOT_FOUND", "Contenu introuvable sur TMDB");
        }
        if (response.status === 401 || response.status === 403) {
          throw new TmdbError(503, "TMDB_UNAUTHORIZED", "Clé API TMDB refusée");
        }
        if (response.status === 429) {
          const header = response.headers.get("Retry-After");
          const seconds = header === null ? NaN : Number(header);
          const delay = Number.isFinite(seconds) ? seconds * 1000 : header ? Date.parse(header) - Date.now() : 0;
          blockedUntil = Math.max(blockedUntil, Date.now() + Math.max(1000, Number.isFinite(delay) ? delay : 0));
          throw new TmdbError(429, "TMDB_RATE_LIMITED", "TMDB demande une pause");
        }
        // 5xx : on retente
        lastError = new TmdbError(
          response.status >= 500 ? 502 : 429,
          "TMDB_UNAVAILABLE",
          `TMDB indisponible (${response.status})`,
        );
      } catch (error) {
        if (error instanceof TmdbError) {
          if (error.status === 404 || error.status === 503 || error.status === 429) throw error;
          lastError = error;
        } else {
          lastError = new TmdbError(504, "TMDB_TIMEOUT", "TMDB n'a pas répondu à temps");
        }
      }
      if (attempt < MAX_ATTEMPTS) await sleep(250 * attempt);
    }
    throw lastError instanceof TmdbError
      ? lastError
      : new TmdbError(502, "TMDB_UNAVAILABLE", "TMDB indisponible");
  }
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

let client: TmdbClient | undefined;

/** Instance partagée (recrée une instance si l'env a changé). */
export function tmdb(): TmdbClient {
  client ??= new TmdbClient();
  return client;
}
