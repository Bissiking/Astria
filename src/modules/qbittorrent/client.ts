import { z } from "zod";
import { env } from "@/lib/env";
import { HttpError } from "@/lib/api";

/**
 * Supervision qBittorrent en lecture seule (PROMPT §12) : test de connexion et
 * état global. Aucune action d'écriture (pause, suppression, ajout) : Radarr et
 * Sonarr restent le point central du téléchargement.
 *
 * qBittorrent n'accepte pas de clé API : la connexion passe par un formulaire
 * qui délivre un cookie `SID`, conservé le temps de sa validité.
 */

const TIMEOUT = 8000;
const SESSION_MS = 10 * 60_000;

let session: { sid: string; expiresAt: number } | null = null;

/** URL imposée par le déploiement : aucun relais HTTP vers une URL utilisateur. */
function endpoint(path: string): URL {
  const e = env();
  if (!e.QBITTORRENT_URL) throw new HttpError(503, "NOT_CONFIGURED", "qBittorrent n’est pas configuré");
  const url = new URL(`${e.QBITTORRENT_URL.replace(/\/+$/, "")}/${path.replace(/^\/+/, "")}`);
  if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) {
    throw new HttpError(503, "INVALID_CONFIG", "URL de service invalide");
  }
  return url;
}

async function send(url: URL, init: RequestInit): Promise<Response> {
  try {
    return await fetch(url, { ...init, redirect: "error", signal: AbortSignal.timeout(TIMEOUT), cache: "no-store" });
  } catch {
    throw new HttpError(502, "UPSTREAM", "qBittorrent injoignable");
  }
}

/** Extrait le cookie `SID` d'une réponse de connexion. */
function sidOf(response: Response): string | null {
  const cookies = (response.headers as Headers & { getSetCookie?: () => string[] }).getSetCookie?.()
    ?? [response.headers.get("set-cookie") ?? ""];
  for (const cookie of cookies) {
    const match = /(?:^|;\s*)SID=([^;]+)/.exec(cookie);
    if (match) return match[1];
  }
  return null;
}

/** Connexion par formulaire (`username`/`password`) : qBittorrent répond « Ok. » */
async function login(): Promise<string> {
  const e = env();
  if (!e.QBITTORRENT_USERNAME) throw new HttpError(503, "NOT_CONFIGURED", "Identifiant qBittorrent manquant");
  const response = await send(endpoint("api/v2/auth/login"), {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ username: e.QBITTORRENT_USERNAME, password: e.QBITTORRENT_PASSWORD }).toString(),
  });
  const answer = await response.text().catch(() => "");
  const sid = response.ok ? sidOf(response) : null;
  if (!sid || !/^ok\.?$/i.test(answer.trim())) throw new HttpError(502, "UPSTREAM", "Connexion qBittorrent refusée");
  session = { sid, expiresAt: Date.now() + SESSION_MS };
  return sid;
}

/** Requête authentifiée, avec reconnexion si le cookie a expiré. */
async function get(path: string): Promise<Response> {
  const current = session && session.expiresAt > Date.now() ? session.sid : await login();
  let response = await send(endpoint(path), { headers: { Cookie: `SID=${current}` } });
  if (response.status === 403) {
    session = null;
    response = await send(endpoint(path), { headers: { Cookie: `SID=${await login()}` } });
  }
  if (!response.ok) throw new HttpError(502, "UPSTREAM", `qBittorrent indisponible (HTTP ${response.status})`);
  return response;
}

async function json<T>(path: string, schema: z.ZodType<T>): Promise<T> {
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
