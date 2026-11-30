import { HttpError } from "@/lib/api";
import { env } from "@/lib/env";

/** Les Route Handlers n'ont pas la protection CSRF des Server Actions. */
export function assertSameOrigin(request: Request): void {
  const origin = request.headers.get("origin");
  if (!origin || origin !== new URL(env().APP_URL).origin) {
    throw new HttpError(403, "INVALID_ORIGIN", "Origine de la requête refusée");
  }
}

export async function readJson(request: Request): Promise<unknown> {
  if (!request.headers.get("content-type")?.startsWith("application/json")) {
    throw new HttpError(415, "CONTENT_TYPE", "Un corps JSON est requis");
  }
  const reader = request.body?.getReader();
  if (!reader) throw new HttpError(400, "EMPTY_BODY", "Corps manquant");
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > 16_384) {
      await reader.cancel();
      throw new HttpError(413, "BODY_TOO_LARGE", "Corps trop volumineux");
    }
    chunks.push(value);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw new HttpError(400, "INVALID_JSON", "JSON invalide");
  }
}
