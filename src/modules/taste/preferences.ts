import { db } from "@/lib/db";
import type { Prisma } from "@/generated/prisma/client";
import { badRequest, forbidden } from "@/lib/api";
import type { Ref } from "./media";

async function change(userId: string, write: (tx: Prisma.TransactionClient) => Promise<void>) {
  await db.$transaction(async (tx) => {
    const active = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM "User" WHERE id = ${userId} AND "isActive" FOR UPDATE`;
    if (!active.length) throw forbidden();
    await write(tx);
    await tx.tasteCache.deleteMany({ where: { userId } });
  });
}

export function addFavorite(userId: string, item: {
  mediaType: "movie" | "tv" | "game"; externalId: number; scopeKey: string; title: string; platformName?: string;
}) {
  return change(userId, async (tx) => {
    const { mediaType, externalId, scopeKey } = item;
    if (await tx.favorite.findFirst({ where: { userId, mediaType, externalId, scopeKey } })) return;
    if (await tx.favorite.count({ where: { userId } }) >= 500) throw badRequest("Limite de 500 favoris atteinte.");
    await tx.favorite.create({ data: { ...item, userId } });
  });
}

export function removeFavorite(userId: string, item: { id: string } | { mediaType: string; externalId: number }) {
  return change(userId, async (tx) => {
    await tx.favorite.deleteMany({ where: { ...item, userId } });
  });
}

export function setRating(userId: string, item: Ref, value: number | "public" | "private" | "remove") {
  return change(userId, async (tx) => {
    const where = { userId_mediaType_tmdbId: { ...item, userId } };
    if (value === "remove") {
      await tx.rating.deleteMany({ where: { ...item, userId } });
    } else if (typeof value === "number") {
      if (!Number.isInteger(value) || value < 1 || value > 5) throw badRequest("Note invalide.");
      const previous = await tx.rating.findUnique({ where });
      if (previous?.stars === value) return;
      const data = { stars: value, changes: { create: { stars: value } } };
      await tx.rating.upsert({ where, create: { ...item, userId, ...data }, update: data });
      await tx.dismissal.deleteMany({ where: { ...item, userId } });
    } else {
      await tx.rating.update({ where, data: { isPublic: value === "public" } });
    }
  });
}

export async function ratingSummary(userId: string, item: Ref) {
  const [mine, community] = await Promise.all([
    db.rating.findUnique({ where: { userId_mediaType_tmdbId: { ...item, userId } }, select: { stars: true, isPublic: true } }),
    db.rating.aggregate({ where: { ...item, isPublic: true, user: { isActive: true } }, _avg: { stars: true }, _count: true }),
  ]);
  return { mine, average: community._avg.stars, votes: community._count };
}

export function dismiss(userId: string, item: Ref, title: string | null) {
  return change(userId, async (tx) => {
    if (title === null) await tx.dismissal.deleteMany({ where: { ...item, userId } });
    else await tx.dismissal.upsert({
      where: { userId_mediaType_tmdbId: { ...item, userId } },
      create: { ...item, userId, title }, update: {},
    });
  });
}
