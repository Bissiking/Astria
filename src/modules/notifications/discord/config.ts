import { z } from "zod";
import { db } from "@/lib/db";
import { badRequest } from "@/lib/api";
import { lockLibraryPublication } from "@/modules/media/locks";
import type { Prisma } from "@/generated/prisma/client";
import { seal, unlock } from "./webhook";

const key = "notifications.discord";
const schema = z.object({
  enabled: z.boolean().default(false), movie: z.boolean().default(true), tv: z.boolean().default(true),
  artwork: z.boolean().default(true), synopsis: z.boolean().default(true), rating: z.boolean().default(true),
  secret: z.string().default(""),
});
export type Config = z.infer<typeof schema>;

export async function configuration(tx: Prisma.TransactionClient = db) {
  const setting = await tx.setting.findUnique({ where: { key } });
  const parsed = schema.safeParse(setting?.value ?? {});
  if (parsed.success) return parsed.data;
  console.warn("[discord] Réglages invalides, annonces suspendues");
  return schema.parse({});
}

// Le verrou de publication sérialise l'activation, le renouvellement de l'index et les réservations.
export async function recordTitles(tx: Prisma.TransactionClient, cfg: Config, baseline: boolean) {
  if (!cfg.enabled) return;
  await tx.$executeRaw`
    UPDATE "DiscordAnnouncement" a SET status = 'SKIPPED', "updatedAt" = timezone('UTC', now())
    WHERE status = 'PENDING' AND NOT EXISTS (
      SELECT 1 FROM "JellyfinTitle" t WHERE t.scope = 'global' AND t.key = a.key
        AND (t.key LIKE 'movie:%' OR jsonb_path_exists(t.episodes, '$.*[*]'))
    )`;
  await tx.$executeRaw`
    INSERT INTO "DiscordAnnouncement" ("key","status","createdAt","updatedAt")
    SELECT t.key, CASE WHEN ${baseline} OR
      (t.key LIKE 'movie:%' AND NOT ${cfg.movie}) OR (t.key LIKE 'tv:%' AND NOT ${cfg.tv})
      THEN 'SKIPPED' ELSE 'PENDING' END, timezone('UTC', now()), timezone('UTC', now())
    FROM "JellyfinTitle" t
    WHERE t.scope = 'global' AND (t.key LIKE 'movie:%' OR
      (t.key LIKE 'tv:%' AND jsonb_path_exists(t.episodes, '$.*[*]')))
      AND NOT EXISTS (SELECT 1 FROM "DiscordAnnouncement" a WHERE a.key = t.key)
    ON CONFLICT DO NOTHING`;
}

export async function saveConfig(actorUserId: string, form: FormData) {
  const checked = (field: string) => form.get(field) === "on";
  const remove = form.get("intent") === "remove";
  const input = String(form.get("webhook") ?? "").trim();
  return db.$transaction(async tx => {
    await lockLibraryPublication(tx);
    const previous = await configuration(tx);
    const options = {
      enabled: !remove && checked("enabled"), movie: checked("movie"), tv: checked("tv"),
      artwork: checked("artwork"), synopsis: checked("synopsis"), rating: checked("rating"),
    };
    const secret = remove ? "" : input ? seal(input) : previous.secret;
    if (options.enabled) {
      if (!secret) throw badRequest("Renseignez le webhook Discord avant d’activer les annonces.");
      if (!options.movie && !options.tv) throw badRequest("Sélectionnez les films ou les séries.");
      unlock(secret);
    }
    const value = { ...options, secret };
    await tx.setting.upsert({ where: { key }, create: { key, value }, update: { value } });
    // Les titres déjà disponibles ne doivent jamais constituer un rattrapage.
    await recordTitles(tx, value, true);
    for (const type of ["movie","tv"] as const) {
      if (!value.enabled || !value[type] || secret !== previous.secret) {
        await tx.discordAnnouncement.updateMany({ where: { status: "PENDING", key: { startsWith: type + ":" } }, data: { status: "SKIPPED" } });
      }
    }
    await tx.auditLog.create({ data: { actorUserId, action: "notifications.discord.update", metadata: { ...options, configured: !!secret } } });
  }, { timeout: 30000 });
}
