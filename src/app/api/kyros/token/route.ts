import { NextRequest, NextResponse } from "next/server";
import { env, kyrosConfigured, kyrosEndpoints } from "@/lib/env";
import { timingSafeEqual } from "node:crypto";

/**
 * Relais d'échange de code du flux SSO v4 (`POST /token`).
 *
 * Auth.js envoie le formulaire OAuth standard ; Kyros attend le corps JSON
 * complet avec le handshake (`kyros_sso_version`, édition, périmètre).
 * La réponse amont est transmise telle quelle (codes HTTP compris).
 */
export async function POST(request: NextRequest) {
  if (!kyrosConfigured()) {
    return NextResponse.json({ error: "temporarily_unavailable" }, { status: 503 });
  }

  const k = kyrosEndpoints();
  const form = await request.formData().catch(() => null);
  if (!form) {
    return NextResponse.json({ error: "invalid_request" }, { status: 400 });
  }

  const clientId = String(form.get("client_id") ?? "");
  const code = String(form.get("code") ?? "");
  const codeVerifier = String(form.get("code_verifier") ?? "");
  const redirectUri = String(form.get("redirect_uri") ?? "");
  const grantType = String(form.get("grant_type") ?? "authorization_code");
  const clientSecret = String(form.get("client_secret") ?? "");
  const supplied = Buffer.from(clientSecret);
  const expected = Buffer.from(k.clientSecret);

  if (clientId !== k.clientId || supplied.length !== expected.length || !timingSafeEqual(supplied, expected) ||
      grantType !== "authorization_code" || redirectUri !== `${env().APP_URL.replace(/\/+$/, "")}/api/auth/callback/kyros` ||
      !code || code.length > 4096 || !/^[A-Za-z0-9._~-]{43,128}$/.test(codeVerifier)) {
    return NextResponse.json({ error: "invalid_request" }, { status: 400 });
  }

  try {
    const response = await fetch(k.token, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({
        grant_type: grantType,
        client_id: clientId,
        client_secret: clientSecret,
        code,
        code_verifier: codeVerifier,
        redirect_uri: redirectUri,
        kyros_sso_version: k.ssoVersion,
        kyros_edition: k.edition,
        kyros_application_scope: k.applicationScope,
      }),
      signal: AbortSignal.timeout(10_000),
      cache: "no-store",
      redirect: "error",
    });

    const payload = await response.text();
    return new NextResponse(payload, {
      status: response.status,
      headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
    });
  } catch (error) {
    console.warn("[kyros] token injoignable", error);
    return NextResponse.json({ error: "temporarily_unavailable" }, { status: 502 });
  }
}
