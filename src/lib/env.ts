import { z } from "zod";

/**
 * Variables d'environnement validées.
 * Lecture paresseuse : le parsing n'a lieu qu'à la première utilisation,
 * ce qui évite de planter le build quand une variable manque encore.
 */
const schema = z.object({
  DATABASE_URL: z.string().min(1),
  APP_URL: z.string().url().default("http://localhost:3000"),
  AUTH_SECRET: z.string().min(16),

  // --- Kyros SSO v4 (contrat natif, PAR + PKCE S256 + RS256) ---------------
  /** Origine HTTPS de Kyros (transport). */
  KYROS_BASE_URL: z.string().url().default("https://kyros.mhemery.fr"),
  KYROS_PAR_URL: z.string().optional().default(""),
  KYROS_AUTHORIZE_URL: z.string().optional().default(""),
  KYROS_TOKEN_URL: z.string().optional().default(""),
  KYROS_REVOKE_URL: z.string().optional().default(""),
  KYROS_JWKS_URL: z.string().optional().default(""),
  /** Handshake du client enregistré — jamais le numéro de version de Kyros. */
  KYROS_SSO_VERSION: z.string().default("v4"),
  KYROS_EDITION: z.string().default("standard"),
  KYROS_APPLICATION_SCOPE: z.string().default("standard"),
  /** Valeur attendue des claims `iss` (JWT_ISSUER) et `aud`. */
  KYROS_ISSUER: z.string().default("kyros"),
  KYROS_AUDIENCE: z.string().optional().default(""),
  KYROS_RESOURCE_AUDIENCE: z.string().optional().default(""),
  KYROS_REQUESTED_SCOPE: z.string().default("profile email"),
  KYROS_REQUIRED_SCOPES: z.string().default("profile"),
  KYROS_CLIENT_ID: z.string().optional().default(""),
  KYROS_CLIENT_SECRET: z.string().optional().default(""),

  TMDB_API_KEY: z.string().optional().default(""),
  TMDB_LANGUAGE: z.string().optional().default("fr-FR"),

  JELLYFIN_URL: z.string().optional().default(""),
  JELLYFIN_API_KEY: z.string().optional().default(""),

  RADARR_URL: z.string().optional().default(""),
  RADARR_API_KEY: z.string().optional().default(""),

  SONARR_URL: z.string().optional().default(""),
  SONARR_API_KEY: z.string().optional().default(""),

  LIDARR_URL: z.string().optional().default(""),
  LIDARR_API_KEY: z.string().optional().default(""),

  // --- IGDB (Twitch) : catalogue de jeux -----------------------------------
  IGDB_CLIENT_ID: z.string().optional().default(""),
  IGDB_CLIENT_SECRET: z.string().optional().default(""),
  ROMM_URL: z.string().optional().default(""),
  ROMM_API_KEY: z.string().optional().default(""),
  FILEBROWSER_URL: z.string().optional().default(""),
  FILEBROWSER_API_KEY: z.string().optional().default(""),
  QUEUE_CRON_SECRET: z.string().optional().default(""),

  GOTIFY_URL: z.string().optional().default("https://notify.mhemery.fr"),
  GOTIFY_TOKEN: z.string().optional().default(""),

  QBITTORRENT_URL: z.string().optional().default(""),
  QBITTORRENT_API_KEY: z.string().trim().optional().default(""),
  QBITTORRENT_USERNAME: z.string().optional().default(""),
  QBITTORRENT_PASSWORD: z.string().optional().default(""),

  REDIS_URL: z.string().optional().default("redis://localhost:6379"),
});

export type Env = z.infer<typeof schema>;

let cached: Env | undefined;

export function env(): Env {
  if (!cached) {
    cached = schema.parse(process.env);
  }
  return cached;
}

/** Intégrations dont la configuration est jugée complète. */
export function integrationConfigured(kind: "tmdb" | "jellyfin" | "radarr" | "sonarr" | "lidarr" | "gotify" | "qbittorrent") {
  const e = env();
  switch (kind) {
    case "tmdb":
      return e.TMDB_API_KEY.length > 0;
    case "jellyfin":
      return e.JELLYFIN_URL.length > 0 && e.JELLYFIN_API_KEY.length > 0;
    case "radarr":
      return e.RADARR_URL.length > 0 && e.RADARR_API_KEY.length > 0;
    case "sonarr":
      return e.SONARR_URL.length > 0 && e.SONARR_API_KEY.length > 0;
    case "lidarr":
      return e.LIDARR_URL.length > 0 && e.LIDARR_API_KEY.length > 0;
    case "gotify":
      return e.GOTIFY_TOKEN.length > 0;
    case "qbittorrent":
      return Boolean(e.QBITTORRENT_URL && (e.QBITTORRENT_API_KEY || e.QBITTORRENT_USERNAME));
  }
}

/** Endpoints SSO v4 de Kyros, dérivés de l'origine si non surchargés. */
export function kyrosEndpoints() {
  const e = env();
  const base = e.KYROS_BASE_URL.replace(/\/+$/, "");
  return {
    base,
    par: e.KYROS_PAR_URL || `${base}/par`,
    authorize: e.KYROS_AUTHORIZE_URL || `${base}/authorize`,
    token: e.KYROS_TOKEN_URL || `${base}/token`,
    revoke: e.KYROS_REVOKE_URL || `${base}/revoke`,
    jwks: e.KYROS_JWKS_URL || `${base}/sso/v4/jwks`,
    ssoVersion: e.KYROS_SSO_VERSION,
    edition: e.KYROS_EDITION,
    applicationScope: e.KYROS_APPLICATION_SCOPE,
    issuer: e.KYROS_ISSUER,
    audience: e.KYROS_AUDIENCE || undefined,
    resourceAudience: e.KYROS_RESOURCE_AUDIENCE || undefined,
    requestedScope: e.KYROS_REQUESTED_SCOPE,
    requiredScopes: e.KYROS_REQUIRED_SCOPES.split(/\s+/).filter(Boolean),
    clientId: e.KYROS_CLIENT_ID,
    clientSecret: e.KYROS_CLIENT_SECRET,
  };
}

/** Le client Kyros est-il créé (SSO v4) ? */
export function kyrosConfigured(): boolean {
  const e = env();
  return e.KYROS_CLIENT_ID.length > 0 && e.KYROS_CLIENT_SECRET.length > 0;
}
