import { createRemoteJWKSet, jwtVerify } from "jose";
import { kyrosEndpoints } from "@/lib/env";

/**
 * Claims du jeton d'accès SSO v4 (RS256).
 * https://kyros.mhemery.fr/docs/sso-v4.md
 */
export type KyrosSsoClaims = {
  sub: string;
  iss?: string;
  aud?: string | string[];
  resource_aud?: string;
  client_id?: string;
  scope?: string;
  username?: string;
  display_name?: string;
  role?: string;
  email?: string;
  picture?: string;
  /** Claim `roles` : tableau ou chaîne séparée par des espaces */
  roles?: string[] | string;
  enterprise?: { company_name?: string; permissions?: string[] }[];
  [claim: string]: unknown;
};

export class KyrosTokenError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "KyrosTokenError";
  }
}

let jwks: ReturnType<typeof createRemoteJWKSet> | undefined;
let jwksUrl: string | undefined;

function remoteJwks(url: string) {
  if (!jwks || jwksUrl !== url) {
    jwks = createRemoteJWKSet(new URL(url), { timeoutDuration: 5_000, cooldownDuration: 30_000 });
    jwksUrl = url;
  }
  return jwks;
}

/**
 * Vérifie le jeton d'accès Kyros côté serveur : signature RS256 contre le JWKS
 * de confiance, `iss`, `aud`, `resource_aud`, `client_id` et le périmètre
 * requis. Aucun endpoint `/userinfo` dans SSO v4.
 */
export async function verifyKyrosAccessToken(token: string): Promise<KyrosSsoClaims> {
  const k = kyrosEndpoints();

  let payload: KyrosSsoClaims;
  try {
    const verified = await jwtVerify(token, remoteJwks(k.jwks), {
      algorithms: ["RS256"],
      requiredClaims: ["sub", "exp", "iat"],
      issuer: k.issuer,
      ...(k.audience ? { audience: k.audience } : {}),
      clockTolerance: 10,
    });
    payload = verified.payload as KyrosSsoClaims;
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new KyrosTokenError("TOKEN_INVALID", `Jeton d'accès Kyros invalide : ${reason}`);
  }

  if (!payload.sub) {
    throw new KyrosTokenError("TOKEN_INVALID", "Claim `sub` absente");
  }

  if (k.resourceAudience && payload.resource_aud !== k.resourceAudience) {
    throw new KyrosTokenError("TOKEN_INVALID", "Claim `resource_aud` inattendue");
  }

  if (payload.client_id && payload.client_id !== k.clientId) {
    throw new KyrosTokenError("TOKEN_INVALID", "Claim `client_id` inattendue");
  }

  const granted = new Set((payload.scope ?? "").split(/\s+/).filter(Boolean));
  const missing = k.requiredScopes.filter((scope) => !granted.has(scope));
  if (missing.length) {
    throw new KyrosTokenError("INVALID_SCOPE", `Périmètre insuffisant : ${missing.join(", ")}`);
  }

  return payload;
}

export function normalizeRoles(raw: KyrosSsoClaims["roles"]): string[] {
  if (!raw) return [];
  if (Array.isArray(raw)) return raw.flatMap((r) => String(r).split(/\s+/)).filter(Boolean);
  return String(raw)
    .split(/[\s,]+/)
    .filter(Boolean);
}

/** Rôles d'un jeton : claim `roles`, sinon le rôle global `role`. */
export function rolesFromClaims(claims: KyrosSsoClaims): string[] {
  const fromRole = claims.role ? [claims.role] : [];
  return [...new Set([...normalizeRoles(claims.roles), ...fromRole])];
}

/** Nom affiché : `display_name`, `username`, puis `sub`. */
export function nameFromClaims(claims: KyrosSsoClaims): string {
  return claims.display_name || claims.username || claims.sub;
}
