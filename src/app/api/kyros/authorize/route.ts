import { NextRequest, NextResponse } from "next/server";
import { env, kyrosConfigured, kyrosEndpoints } from "@/lib/env";

/**
 * Relais PAR (RFC 9126) du flux SSO v4 de Kyros.
 *
 * Auth.js construit l'URL d'autorisation ; ce relais dépose la demande auprès
 * de Kyros (`POST /par`) avec le handshake du client, puis redirige le
 * navigateur vers `/authorize?client_id&request_uri`. Le `state` et le
 * `code_challenge` restent gérés par Auth.js (cookies) — seul leur dépôt côté
 * Kyros passe par ici.
 */
export async function GET(request: NextRequest) {
  if (!kyrosConfigured()) {
    return NextResponse.json(
      { error: { code: "KYROS_NOT_CONFIGURED", message: "Client Kyros non configuré" } },
      { status: 503 },
    );
  }

  const k = kyrosEndpoints();
  const appOrigin = new URL(env().APP_URL).origin;
  const params = request.nextUrl.searchParams;

  const clientId = params.get("client_id") ?? "";
  const redirectUri = params.get("redirect_uri") ?? "";
  const state = params.get("state") ?? "";
  const codeChallenge = params.get("code_challenge") ?? "";
  const codeChallengeMethod = params.get("code_challenge_method") ?? "S256";
  const scope = params.get("scope") ?? k.requestedScope;

  // Le relais ne sert que notre propre client et le callback de cette origine.
  let redirectOrigin = "";
  try {
    redirectOrigin = new URL(redirectUri).origin;
  } catch {
    redirectOrigin = "";
  }
  if (clientId !== k.clientId || redirectOrigin !== appOrigin ||
      redirectUri !== `${env().APP_URL.replace(/\/+$/, "")}/api/auth/callback/kyros` ||
      !state || state.length > 512 || !/^[A-Za-z0-9_-]{43}$/.test(codeChallenge) || codeChallengeMethod !== "S256" || scope !== k.requestedScope) {
    return NextResponse.json(
      { error: { code: "INVALID_REQUEST", message: "Demande d'autorisation invalide" } },
      { status: 400 },
    );
  }

  let requestUri: string;
  try {
    const response = await fetch(k.par, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({
        client_id: clientId,
        client_secret: k.clientSecret,
        redirect_uri: redirectUri,
        scope,
        state,
        code_challenge: codeChallenge,
        code_challenge_method: codeChallengeMethod,
        kyros_sso_version: k.ssoVersion,
        kyros_edition: k.edition,
        kyros_application_scope: k.applicationScope,
      }),
      signal: AbortSignal.timeout(8_000),
      cache: "no-store",
      redirect: "error",
    });

    if (!response.ok) {
      console.warn(`[kyros] PAR refusé (${response.status})`);
      return NextResponse.json(
        { error: { code: "KYROS_PAR_REJECTED", message: "Kyros a refusé la demande d'autorisation" } },
        { status: 502 },
      );
    }

    const body = (await response.json()) as { request_uri?: string };
    if (!body.request_uri) {
      return NextResponse.json(
        { error: { code: "KYROS_PAR_INVALID", message: "Réponse PAR incomplète" } },
        { status: 502 },
      );
    }
    requestUri = body.request_uri;
  } catch (error) {
    console.warn("[kyros] PAR injoignable", error);
    return NextResponse.json(
      { error: { code: "KYROS_UNAVAILABLE", message: "Kyros est injoignable" } },
      { status: 502 },
    );
  }

  const authorize = new URL(k.authorize);
  authorize.searchParams.set("client_id", clientId);
  authorize.searchParams.set("request_uri", requestUri);

  return NextResponse.redirect(authorize, 302);
}
