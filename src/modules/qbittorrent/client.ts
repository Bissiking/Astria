import { z } from "zod";
import { env } from "@/lib/env";
import { HttpError } from "@/lib/api";

/**
 * Supervision qBittorrent en lecture seule (PROMPT §12) : test de connexion et
 * état global. Aucune action d'écriture (pause, suppression, ajout) : Radarr et
 * Sonarr restent le point central du téléchargement.
 */

const TIMEOUT = 8000;
const SESSION_MS = 10 * 60_000;

type Session = { cookie: string; expiresAt: number };
type ReadPath = "api/v2/app/version" | "api/v2/transfer/info" | "api/v2/torrents/info";

let session: Session | null = null;
let pendingLogin: Promise<Session> | undefined;

/** URL imposée par le déploiement : aucun relais HTTP vers une URL utilisateur. */
function endpoint(path: string): URL {
  const e = env();
  if (!e.QBITTORRENT_URL) throw new HttpError(503, "NOT_CONFIGURED", "qBittorrent n’est pas configuré");
  let url: URL;
  try {
    url = new URL(e.QBITTORRENT_URL);
  } catch {
    throw new HttpError(503, "INVALID_CONFIG", "URL qBittorrent invalide");
  }
  if (!["http:", "https:"].includes(url.protocol) || url.username || url.password || url.search || url.hash) {
    throw new HttpError(503, "INVALID_CONFIG", "URL qBittorrent invalide");
  }
  url.pathname = `${url.pathname.replace(/\/+$/, "")}/${path}`;
  return url;
}

async function send(url: URL, init: RequestInit): Promise<Response> {
  try {
    return await fetch(url, { ...init, redirect: "error", signal: AbortSignal.timeout(TIMEOUT), cache: "no-store" });
  } catch {
    throw new HttpError(502, "UPSTREAM", "qBittorrent injoignable");
  }
}

/** Conserve le nom renvoyé par qBittorrent, même si le port est masqué par un proxy. */
function sessionOf(response: Response, url: URL): Session | null {
  const cookies = response.headers.getSetCookie().flatMap((header) => header.split(/,(?=\s*[^\s=;,]+=)/));
  const now = Date.now();
  for (const cookie of cookies) {
    const [pair, ...attributes] = cookie.split(";").map((part) => part.trim());
    if (!/^(?:SID|QBT_SID_\d+)=[\w+/=-]+$/.test(pair)) continue;
    const secure = attributes.some((attribute) => /^secure$/i.test(attribute));
    if (secure && url.protocol !== "https:" && !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)) continue;

    const maxAge = attributes.map((attribute) => /^max-age=(-?\d+)$/i.exec(attribute)?.[1]).find((value) => value !== undefined);
    const expires = attributes.find((attribute) => /^expires=/i.test(attribute))?.slice("expires=".length);
    const serverExpiry = maxAge !== undefined ? now + Number(maxAge) * 1000 : Date.parse(expires ?? "");
    const expiresAt = Math.min(now + SESSION_MS, Number.isNaN(serverExpiry) ? Infinity : serverExpiry);
    if (expiresAt > now) return { cookie: pair, expiresAt };
  }
  return null;
}

async function login(): Promise<Session> {
  const e = env();
  if (!e.QBITTORRENT_USERNAME) throw new HttpError(503, "NOT_CONFIGURED", "Identifiant qBittorrent manquant");
  const url = endpoint("api/v2/auth/login");
  const response = await send(url, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", Referer: url.origin },
    body: new URLSearchParams({ username: e.QBITTORRENT_USERNAME, password: e.QBITTORRENT_PASSWORD }).toString(),
  });
  const accepted = response.status === 204 || (response.status === 200 && /^ok\.?$/i.test((await response.text().catch(() => "")).trim()));
  if (!accepted) {
    if (response.ok || authRejected(response)) throw new HttpError(502, "UPSTREAM", "Connexion qBittorrent refusée. Vérifiez les identifiants WebUI.");
    throw new HttpError(502, "UPSTREAM", `qBittorrent indisponible (HTTP ${response.status})`);
  }
  const authenticated = sessionOf(response, url);
  if (!authenticated) throw new HttpError(502, "UPSTREAM", "qBittorrent n’a fourni aucun cookie de session valide");
  session = authenticated;
  return authenticated;
}

function activeSession(): Promise<Session> {
  if (session && session.expiresAt > Date.now()) return Promise.resolve(session);
  pendingLogin ??= login().finally(() => { pendingLogin = undefined; });
  return pendingLogin;
}

function authRejected(response: Response): boolean {
  return response.status === 401 || response.status === 403;
}

async function readWithSession(url: URL, current: Session): Promise<Response> {
  const response = await send(url, { headers: { Cookie: current.cookie, Referer: url.origin } });
  if (session === current) {
    if (authRejected(response)) session = null;
    else if (response.ok) session = sessionOf(response, url) ?? current;
  }
  return response;
}

async function get(path: ReadPath): Promise<Response> {
  const url = endpoint(path);
  const { QBITTORRENT_API_KEY: apiKey } = env();
  let response: Response;
  if (apiKey) {
    response = await send(url, { headers: { Authorization: `Bearer ${apiKey}` } });
    if (authRejected(response)) throw new HttpError(502, "UPSTREAM", "Clé API qBittorrent refusée. Vérifiez QBITTORRENT_API_KEY.");
  } else {
    response = await readWithSession(url, await activeSession());
    if (authRejected(response)) response = await readWithSession(url, await activeSession());
    if (authRejected(response)) throw new HttpError(502, "UPSTREAM", "Session qBittorrent refusée après reconnexion");
  }
  if (!response.ok) throw new HttpError(502, "UPSTREAM", `qBittorrent indisponible (HTTP ${response.status})`);
  return response;
}

async function json<T>(path: ReadPath, schema: z.ZodType<T>): Promise<T> {
  const response = await get(path);
  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw new HttpError(502, "UPSTREAM", "Réponse qBittorrent invalide");
  }
  return schema.parse(payload);
}

/** Version du client : sert de test de connexion dans l'administration. */
export async function qbittorrentVersion(): Promise<string> {
  const version = (await (await get("api/v2/app/version")).text()).trim();
  if (!version) throw new HttpError(502, "UPSTREAM", "Version qBittorrent indisponible");
  return version;
}

const transferSchema = z.object({
  connection_status: z.string().catch("unknown"),
  dl_info_speed: z.number().catch(0),
  up_info_speed: z.number().catch(0),
  free_space_on_disk: z.number().catch(-1),
  global_ratio: z.coerce.number().catch(0),
  alltime_dl: z.number().optional(),
  alltime_up: z.number().optional(),
});

const torrentSchema = z.object({
  state: z.string().catch("unknown"),
  progress: z.number().catch(0),
  size: z.number().catch(0),
  downloaded: z.number().catch(0),
  uploaded: z.number().catch(0),
});

/** État global agrégé : aucun détail par torrent n'est exposé. */
export type QbittorrentStatus = {
  /** État de la connexion du client (`connected`, `firewalled`, …). */
  connection: string;
  torrents: number;
  /** Progression globale pondérée par la taille, entre 0 et 1. */
  progress: number;
  errors: number;
  downSpeed: number;
  upSpeed: number;
  downloaded: number;
  uploaded: number;
  freeSpace: number;
  ratio: number;
};

export async function qbittorrentStatus(): Promise<QbittorrentStatus> {
  const [transfer, torrents] = await Promise.all([
    json("api/v2/transfer/info", transferSchema),
    json("api/v2/torrents/info", z.array(torrentSchema)),
  ]);
  const totalSize = torrents.reduce((sum, torrent) => sum + torrent.size, 0);
  const progress = totalSize > 0
    ? torrents.reduce((sum, torrent) => sum + torrent.progress * torrent.size, 0) / totalSize
    : 0;
  return {
    connection: transfer.connection_status,
    torrents: torrents.length,
    progress: Math.min(1, Math.max(0, progress)),
    errors: torrents.filter((torrent) => torrent.state === "error" || torrent.state === "missingFiles").length,
    downSpeed: transfer.dl_info_speed,
    upSpeed: transfer.up_info_speed,
    downloaded: transfer.alltime_dl ?? torrents.reduce((sum, torrent) => sum + torrent.downloaded, 0),
    uploaded: transfer.alltime_up ?? torrents.reduce((sum, torrent) => sum + torrent.uploaded, 0),
    freeSpace: transfer.free_space_on_disk,
    ratio: transfer.global_ratio,
  };
}
