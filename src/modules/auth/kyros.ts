import type { OAuthConfig } from "@auth/core/providers/oauth";
import { env, kyrosEndpoints } from "@/lib/env";
import {
  KyrosTokenError,
  nameFromClaims,
  rolesFromClaims,
  verifyKyrosAccessToken,
  type KyrosSsoClaims,
} from "@/modules/auth/kyros-profile";

/** Profil enrichi transporté du provider jusqu'au callback `jwt`. */
export type KyrosUser = {
  id: string;
  sub: string;
  name: string | null;
  givenName: string | null;
  familyName: string | null;
  nickname: string | null;
  email: string | null;
  image: string | null;
  roles: string[];
};

/**
 * Provider Kyros SSO v4 (contrat natif, pas OIDC).
 * https://kyros.mhemery.fr/docs/sso-v4.md
 *
 * - PAR obligatoire avant `/authorize` → relais local `/api/kyros/authorize` ;
 * - échange de code via `/api/kyros/token` (corps JSON + handshake) ;
 * - PKCE S256 + `state` ; `client_secret_post` ;
 * - pas de `/userinfo` : le profil est relu dans le jeton RS256 vérifié.
 */
export function kyros(): OAuthConfig<KyrosSsoClaims> {
  const appUrl = env().APP_URL.replace(/\/+$/, "");
  const k = kyrosEndpoints();

  return {
    id: "kyros",
    name: "Kyros",
    type: "oauth",
    issuer: k.issuer,
    authorization: {
      url: new URL(`${appUrl}/api/kyros/authorize`),
      params: { scope: k.requestedScope },
    },
    token: {
      url: new URL(`${appUrl}/api/kyros/token`),
    },
    userinfo: {
      url: new URL(`${appUrl}/api/kyros/userinfo`),
      request: async ({ tokens }: { tokens: { access_token?: string } }) => {
        const accessToken = tokens.access_token;
        if (!accessToken) {
          throw new KyrosTokenError("TOKEN_MISSING", "Jeton d'accès absent de la réponse token");
        }
        return verifyKyrosAccessToken(accessToken);
      },
    },
    clientId: k.clientId,
    clientSecret: k.clientSecret,
    checks: ["state", "pkce"],
    client: {
      token_endpoint_auth_method: "client_secret_post",
    },
    profile(profile): KyrosUser {
      return {
        id: profile.sub,
        sub: profile.sub,
        name: nameFromClaims(profile),
        givenName: null,
        familyName: null,
        nickname: profile.username ?? null,
        email: profile.email ?? null,
        image: profile.picture ?? null,
        roles: rolesFromClaims(profile),
      };
    },
  };
}
