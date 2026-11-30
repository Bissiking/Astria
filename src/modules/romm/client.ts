import { z } from "zod";
import { env } from "@/lib/env";
import { externalJson } from "@/modules/integrations/config";
import { HttpError } from "@/lib/api";

export type Platform = { id: number; name: string };
export function rommConfigured(): boolean {
  const e = env();
  return Boolean(e.ROMM_URL && e.ROMM_API_KEY);
}
function rommJson<T>(path: string): Promise<T> {
  const e = env();
  if (!rommConfigured()) throw new HttpError(503, "ROMM_NOT_CONFIGURED", "RomM n’est pas configuré");
  return externalJson<T>(e.ROMM_URL, path, { Authorization: `Bearer ${e.ROMM_API_KEY}` });
}
export async function rommPlatforms(): Promise<Platform[]> {
  const raw = await rommJson<unknown>("/api/platforms");
  return z.array(z.object({ id: z.number().int().positive(), name: z.string(), display_name: z.string().nullish() })).parse(raw)
    .map((p) => ({ id: p.id, name: p.display_name || p.name })).sort((a, b) => a.name.localeCompare(b.name, "fr"));
}
export async function rommHasGame(title: string, platformId: number): Promise<boolean> {
  const query = new URLSearchParams({ search_term: title, platform_ids: String(platformId), limit: "100" });
  const raw = await rommJson<unknown>(`/api/roms?${query}`);
  const result = z.object({ items: z.array(z.object({ name: z.string().nullish(), fs_name_no_tags: z.string().nullish(), platform_id: z.number().optional() })) }).parse(raw);
  const normalize = (s: string) => s.normalize("NFKC").trim().toLocaleLowerCase("fr");
  return result.items.some((r) => (r.platform_id === undefined || r.platform_id === platformId) && normalize(r.name || r.fs_name_no_tags || "") === normalize(title));
}
