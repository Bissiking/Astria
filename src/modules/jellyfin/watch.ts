import { z } from "zod";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { badRequest, HttpError } from "@/lib/api";
import { externalJson } from "@/modules/integrations/config";
import { jellyfinAuthHeaders } from "@/modules/jellyfin/client";
import { jellyfinUserOf } from "@/modules/jellyfin/link";

const pageSchema = z.object({ StartIndex: z.number().int().nonnegative().optional(), TotalRecordCount: z.number().int().nonnegative(), Items: z.array(z.object({
  Id: z.string().min(1), Name: z.string(), Type: z.enum(["Movie", "Episode", "Series"]), SeriesId: z.string().nullish(),
  UserData: z.object({ Played: z.boolean().optional(), PlayCount: z.number().int().nonnegative().optional(), LastPlayedDate: z.string().nullish() }).optional(),
})) });

export async function syncWatchHistory(userId: string, taskId?: string): Promise<void> {
  const user = await db.user.findUniqueOrThrow({ where: { id: userId } });
  if (!user.isActive) throw badRequest("Compte désactivé.");
  if (user.watchSyncedAt && Date.now() - user.watchSyncedAt.getTime() < 60_000) throw new HttpError(429, "SYNC_WAIT", "Attendez une minute avant de synchroniser à nouveau.");
  // Association automatique par l'identité Kyros : aucun UUID à faire saisir.
  const jellyfinUserId = taskId ? user.jellyfinUserId : await jellyfinUserOf(user);
  if (!jellyfinUserId) throw badRequest("Compte Jellyfin introuvable : renseignez votre nom de compte Jellyfin dans « Mes lectures Jellyfin ».");
  const e = env();
  if (!e.JELLYFIN_API_KEY) throw badRequest("Jellyfin n’est pas configuré");
  const items: z.infer<typeof pageSchema>["Items"] = [];
  let total: number | undefined;
  for (let offset = 0; ; offset = items.length) {
    const query = new URLSearchParams({ UserId: jellyfinUserId, Recursive: "true", IncludeItemTypes: "Movie,Episode,Series", IsPlayed: "true", EnableUserData: "true", Limit: "200", StartIndex: String(offset) });
    const page = pageSchema.parse(await externalJson<unknown>(e.JELLYFIN_URL, `/Items?${query}`, jellyfinAuthHeaders()));
    total ??= page.TotalRecordCount;
    if (total > 50_000 || page.TotalRecordCount !== total || (page.StartIndex ?? offset) !== offset ||
        offset + page.Items.length > total || (!page.Items.length && offset < total)) {
      throw new HttpError(502, "INCOMPLETE_SYNC", "Lectures incomplètes ou trop nombreuses. Réessayez plus tard.");
    }
    items.push(...page.Items);
    if (items.length === total) break;
  }
  await db.$transaction(async (tx) => {
    if (taskId) {
      const lease = await tx.workflowTask.updateMany({
        where: { id: taskId, kind: "AION_WATCH", status: "RUNNING" }, data: { lockedAt: new Date() },
      });
      if (!lease.count) throw new Error("Bail expiré");
    }
    // Le verrou du compte protège aussi contre une synchronisation manuelle concurrente.
    const updated = await tx.user.updateMany({
      where: { id: userId, isActive: true, jellyfinUserId, watchSyncedAt: user.watchSyncedAt },
      data: { watchSyncedAt: new Date() },
    });
    if (!updated.count) throw badRequest("Les lectures ou le compte associé ont changé. Actualisez la page.");
    await tx.watchedItem.deleteMany({ where: { userId } });
    for (let start = 0; start < items.length; start += 1000) {
      await tx.watchedItem.createMany({ data: items.slice(start, start + 1000).map((item) => ({
        userId, jellyfinItemId: item.Id, title: item.Name, kind: item.Type, seriesId: item.SeriesId,
        playCount: item.UserData?.PlayCount ?? 0,
        lastPlayedAt: item.UserData?.LastPlayedDate && Number.isFinite(Date.parse(item.UserData.LastPlayedDate)) ? new Date(item.UserData.LastPlayedDate) : null,
      })) });
    }
  }, { timeout: 30_000 });
}

export async function syncLinkedAccounts(taskId: string) {
  const users = await db.user.findMany({
    where: { isActive: true, jellyfinUserId: { not: null } }, select: { id: true },
    orderBy: { watchSyncedAt: { sort: "asc", nulls: "first" } },
  });
  const result = { synced: 0, skipped: 0, failed: 0 };
  for (const user of users) {
    try {
      await syncWatchHistory(user.id, taskId);
      result.synced++;
    } catch (error) {
      if (error instanceof HttpError && error.code === "SYNC_WAIT") result.skipped++;
      else result.failed++;
    }
  }
  const finished = await db.workflowTask.updateMany({
    where: { id: taskId, status: "RUNNING" },
    data: { status: result.failed ? "FAILED" : "DONE", payload: result, lastError: result.failed ? "WATCH_INCOMPLETE" : null },
  });
  if (!finished.count) throw new Error("Bail expiré");
  if (result.failed) throw new HttpError(502, "WATCH_INCOMPLETE", "Synchronisation partielle.");
  return result;
}
