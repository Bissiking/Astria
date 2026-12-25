import { db } from "@/lib/db";

export const pageSize = 10;

export async function requestHistory(userId: string, value?: string) {
  const requested = Number(value);
  return db.$transaction(async (tx) => {
    const where = { userId };
    const total = await tx.request.count({ where }) + await tx.gameRequest.count({ where });
    const pages = Math.max(1, Math.ceil(total / pageSize));
    const page = Number.isSafeInteger(requested) && requested > 0 ? Math.min(requested, pages) : 1;
    // Un seul ordre stable pour les deux tables, même si les dates coïncident.
    const rows = await tx.$queryRaw<{ id: string; game: boolean }[]>`
      SELECT id, game FROM (
        SELECT id, "createdAt", false AS game FROM "Request" WHERE "userId" = ${userId}
        UNION ALL
        SELECT id, "createdAt", true AS game FROM "GameRequest" WHERE "userId" = ${userId}
      ) AS history ORDER BY "createdAt" DESC, id DESC, game DESC
      LIMIT ${pageSize} OFFSET ${(page - 1) * pageSize}`;
    const ids = (game: boolean) => rows.filter((row) => row.game === game).map((row) => row.id);
    const mediaRequests = await tx.request.findMany({ where: { userId, id: { in: ids(false) } } });
    const gameRequests = await tx.gameRequest.findMany({ where: { userId, id: { in: ids(true) } } });
    return { total, page, pages, rows, mediaRequests, gameRequests };
  }, { isolationLevel: "RepeatableRead" });
}
