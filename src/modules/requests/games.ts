import { z } from "zod";
import { db } from "@/lib/db";
import { badRequest, conflict, HttpError } from "@/lib/api";
import { requirePermission, can, type Identity } from "@/modules/permissions";
import { rommHasGame, rommPlatforms } from "@/modules/romm/client";
import { activeRequestCount, isVip, requestPolicy } from "./policy";
import { notifyRequest } from "@/modules/notifications/gotify";

export const gameSchema = z.object({ title: z.string().trim().min(2).max(200), platformId: z.coerce.number().int().positive(), notes: z.string().trim().max(1000).default("") });
export async function createGameRequest(identity: Identity, input: z.infer<typeof gameSchema>) {
  await requirePermission(identity, "request.game");
  const platforms = await rommPlatforms();
  const platform = platforms.find((p) => p.id === input.platformId);
  if (!platform) throw badRequest("Plateforme RomM introuvable");
  if (await rommHasGame(input.title, platform.id)) throw conflict("Ce jeu semble déjà disponible dans RomM");
  const user = await db.user.findUniqueOrThrow({ where: { subject: identity.subject } });
  const policy = await requestPolicy();
  const unlimited = await can(identity, "request.unlimited");
  try {
    const request = await db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${user.id} FOR UPDATE`;
      const current = await tx.user.findUnique({ where: { id: user.id } });
      if (!current?.isActive) throw new HttpError(403, "INACTIVE", "Compte désactivé");
      if (!unlimited && await activeRequestCount(user.id, tx) >= (current.requestLimit ?? (isVip(current.roles, current.isVip) ? policy.vipActiveLimit : policy.activeLimit))) throw new HttpError(429, "QUOTA", "Quota atteint. Enregistrez ce jeu dans vos favoris.");
      const created = await tx.gameRequest.create({ data: { userId: user.id, title: input.title, normalizedTitle: input.title.normalize("NFKC").toLocaleLowerCase("fr"), platformId: platform.id, platformName: platform.name, notes: input.notes, priority: isVip(current.roles, current.isVip) ? 200 : 100 } });
      await tx.auditLog.create({ data: { actorUserId: user.id, action: "game.request", target: created.id } });
      return created;
    });
    await notifyRequest("REQUEST_CREATED", request.id, request.title);
    return request;
  } catch (error) {
    if ((error as { code?: string }).code === "P2002") throw conflict("Ce jeu a déjà été demandé");
    throw error;
  }
}
