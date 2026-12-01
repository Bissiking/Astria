import { z } from "zod";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { badRequest, HttpError } from "@/lib/api";
import { externalJson } from "@/modules/integrations/config";
import { jellyfinAuthHeaders } from "@/modules/jellyfin/client";
import { jellyfinUserOf } from "@/modules/jellyfin/link";

const pageSchema = z.object({ TotalRecordCount: z.number().int().nonnegative(), Items: z.array(z.object({
  Id: z.string(), Name: z.string(), Type: z.enum(["Movie", "Episode", "Series"]), SeriesId: z.string().nullish(),
  UserData: z.object({ Played: z.boolean().optional(), PlayCount: z.number().int().nonnegative().optional(), LastPlayedDate: z.string().nullish() }).optional(),
})) });

export async function syncWatchHistory(userId: string): Promise<void> {
  const user = await db.user.findUniqueOrThrow({ where: { id: userId } });
  if (!user.isActive) throw badRequest("Compte désactivé.");
  if (user.watchSyncedAt && Date.now() - user.watchSyncedAt.getTime() < 60_000) throw new HttpError(429, "SYNC_WAIT", "Attendez une minute avant de synchroniser à nouveau.");
  // Association automatique par l'identité Kyros : aucun UUID à faire saisir.
  const jellyfinUserId = await jellyfinUserOf(user);
  if (!jellyfinUserId) throw badRequest("Compte Jellyfin introuvable : renseignez votre nom de compte Jellyfin dans « Mes lectures Jellyfin ».");
  const e = env();
  if (!e.JELLYFIN_API_KEY) throw badRequest("Jellyfin n’est pas configuré");
  const items: z.infer<typeof pageSchema>["Items"] = [];
  for (let offset = 0; ; offset += 200) {
    const query = new URLSearchParams({ UserId: jellyfinUserId, Recursive: "true", IncludeItemTypes: "Movie,Episode,Series", IsPlayed: "true", EnableUserData: "true", Limit: "200", StartIndex: String(offset) });
    const page = pageSchema.parse(await externalJson<unknown>(e.JELLYFIN_URL, `/Items?${query}`, jellyfinAuthHeaders()));
    items.push(...page.Items);
    if (items.length >= page.TotalRecordCount) break;
    if (!page.Items.length || items.length > 50_000) throw new HttpError(502, "INCOMPLETE_SYNC", "Historique trop volumineux ou incomplet ; aucune donnée remplacée.");
  }
  await db.$transaction(async (tx) => {
    // Revalide l'association avant d'écrire, notamment si l'admin l'a modifiée.
    const current = await tx.user.findUniqueOrThrow({ where: { id: userId } });
    if (!current.isActive || current.jellyfinUserId !== jellyfinUserId) throw badRequest("Association Jellyfin modifiée ; recommencez.");
    await tx.watchedItem.deleteMany({ where: { userId } });
    if (items.length) await tx.watchedItem.createMany({ data: items.map((item) => ({
      userId, jellyfinItemId: item.Id, title: item.Name, kind: item.Type, seriesId: item.SeriesId,
      playCount: item.UserData?.PlayCount ?? 0,
      lastPlayedAt: item.UserData?.LastPlayedDate && Number.isFinite(Date.parse(item.UserData.LastPlayedDate)) ? new Date(item.UserData.LastPlayedDate) : null,
    })) });
    await tx.user.update({ where: { id: userId }, data: { watchSyncedAt: new Date() } });
  }, { timeout: 30_000 });
}
