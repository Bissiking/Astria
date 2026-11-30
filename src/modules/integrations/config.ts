import { z } from "zod";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { HttpError } from "@/lib/api";

export const arrSettingsSchema = z.object({
  qualityProfileId: z.coerce.number().int().positive(),
  rootFolderPath: z.string().trim().min(1).max(500),
  searchOnAdd: z.boolean().default(false),
});
export type ArrSettings = z.infer<typeof arrSettingsSchema>;
export type ArrKind = "RADARR" | "SONARR" | "LIDARR";

export async function integrationSettings(kind: ArrKind): Promise<ArrSettings | null> {
  const row = await db.integration.findUnique({ where: { kind } });
  const parsed = arrSettingsSchema.safeParse(row?.settings);
  return row?.enabled && parsed.success ? parsed.data : null;
}

/** URL imposée par le déploiement : aucun relais HTTP vers une URL utilisateur. */
export async function externalJson<T>(base: string, path: string, headers: Record<string, string>, init?: RequestInit): Promise<T> {
  if (!base) throw new HttpError(503, "NOT_CONFIGURED", "Service non configuré");
  const url = new URL(`${base.replace(/\/+$/, "")}/${path.replace(/^\/+/, "")}`);
  if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) throw new HttpError(503, "INVALID_CONFIG", "URL de service invalide");
  try {
    const response = await fetch(url, { ...init, headers: { Accept: "application/json", ...headers, ...init?.headers }, redirect: "error", signal: AbortSignal.timeout(8000), cache: "no-store" });
    if (!response.ok) throw new HttpError(502, "UPSTREAM", `Service indisponible (HTTP ${response.status})`);
    return await response.json() as T;
  } catch (error) {
    if (error instanceof HttpError) throw error;
    throw new HttpError(502, "UPSTREAM", "Service injoignable ou réponse invalide");
  }
}

export function arrJson<T>(kind: ArrKind, path: string, init?: RequestInit): Promise<T> {
  const e = env();
  const base = kind === "RADARR" ? e.RADARR_URL : kind === "SONARR" ? e.SONARR_URL : e.LIDARR_URL;
  const key = kind === "RADARR" ? e.RADARR_API_KEY : kind === "SONARR" ? e.SONARR_API_KEY : e.LIDARR_API_KEY;
  if (!key) throw new HttpError(503, "NOT_CONFIGURED", "Clé API manquante côté serveur");
  return externalJson<T>(base, `/api/v3/${path}`, { "X-Api-Key": key }, init);
}

export async function arrOptions(kind: ArrKind): Promise<{ profiles: { id: number; name: string }[]; roots: { path: string }[] }> {
  const [profiles, roots] = await Promise.all([
    arrJson<unknown>(kind, "qualityprofile"), arrJson<unknown>(kind, "rootfolder"),
  ]);
  return {
    profiles: z.array(z.object({ id: z.number(), name: z.string() })).parse(profiles),
    roots: z.array(z.object({ path: z.string() })).parse(roots),
  };
}
