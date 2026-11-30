import { z } from "zod";
import { env } from "@/lib/env";
import { externalJson } from "@/modules/integrations/config";
import { HttpError } from "@/lib/api";

const IGDB_BASE = "https://api.igdb.com/v4";
const IGDB_TOKEN_URL = "https://id.twitch.tv/oauth2/token";

export type GamePlatform = { id: number; name: string };
export type Game = { id: number; name: string; platforms: GamePlatform[] };

export function igdbConfigured(): boolean {
  const e = env();
  return Boolean(e.IGDB_CLIENT_ID && e.IGDB_CLIENT_SECRET);
}

let tokenCache: { token: string; expiresAt: number } | undefined;

async function igdbAccessToken(): Promise<string> {
  const e = env();
  if (!igdbConfigured()) throw new HttpError(503, "IGDB_NOT_CONFIGURED", "IGDB n’est pas configuré");
  const cached = tokenCache;
  if (cached && cached.expiresAt > Date.now()) return cached.token;
  const response = await fetch(
    `${IGDB_TOKEN_URL}?client_id=${e.IGDB_CLIENT_ID}&client_secret=${e.IGDB_CLIENT_SECRET}&grant_type=client_credentials`,
    { cache: "no-store", signal: AbortSignal.timeout(8000) },
  );
  if (!response.ok) throw new HttpError(502, "IGDB_UPSTREAM", "Token IGDB indisponible");
  const data = (await response.json()) as { access_token: string; expires_in?: number };
  tokenCache = { token: data.access_token, expiresAt: Date.now() + Math.max(0, (data.expires_in ?? 3600) - 60) * 1000 };
  return data.access_token;
}

export async function igdbSearchGames(searchTerm: string, platformIds: number[] = []): Promise<Game[]> {
  const e = env();
  if (!igdbConfigured()) throw new HttpError(503, "IGDB_NOT_CONFIGURED", "IGDB n’est pas configuré");
  const token = await igdbAccessToken();
  const body = `fields name,platforms; search "${searchTerm.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"; limit 20;`;
  const raw = await externalJson<Game[]>(IGDB_BASE, "games", { "Client-ID": e.IGDB_CLIENT_ID, Authorization: `Bearer ${token}`, Accept: "application/json" }, { method: "POST", body });
  const parsed = z.array(z.object({ id: z.number().int().optional(), name: z.string(), platforms: z.array(z.object({ id: z.number().int(), name: z.string() })).optional().catch([]) })).parse(raw);
  const games = parsed.map((game) => ({ id: game.id ?? 0, name: game.name, platforms: game.platforms ?? [] }));
  return platformIds.length ? games.filter((game) => game.platforms.some((platform) => platformIds.includes(platform.id))) : games;
}
