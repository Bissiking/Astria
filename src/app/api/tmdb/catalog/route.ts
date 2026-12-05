import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { catalogFilters } from "@/lib/catalog";
import { db } from "@/lib/db";
import { errorResponse, handle, requireApiIdentity } from "@/lib/api";
import { getCatalogPage, mediaStates } from "@/modules/media/catalog";
import { libraryScope } from "@/modules/media";

const querySchema = catalogFilters.extend({
  type: z.enum(["movie", "tv"]),
  page: z.coerce.number().int().min(1).max(500).default(1),
  ids: z.string().regex(/^[1-9]\d{0,9}(,[1-9]\d{0,9}){0,99}$/).optional(),
});

export async function GET(request: NextRequest) {
  return handle(async () => {
    const identity = await requireApiIdentity();
    const parsed = querySchema.safeParse(Object.fromEntries(request.nextUrl.searchParams));
    if (!parsed.success) return errorResponse(parsed.error);
    const { type, page, ids, ...filters } = parsed.data;
    const user = await db.user.findUniqueOrThrow({ where: { subject: identity.subject }, select: { id: true, jellyfinUserId: true } });
    const scope = libraryScope(user.jellyfinUserId);
    if (ids) {
      const items = ids.split(",").map(Number).filter((id) => id <= 2_147_483_647).map((tmdbId) => ({ mediaType: type, tmdbId }));
      return NextResponse.json({ states: await mediaStates(items, user.id, scope) }, { headers: { "Cache-Control": "private, no-store" } });
    }
    return NextResponse.json(await getCatalogPage(type, filters, page, user.id, scope), { headers: { "Cache-Control": "private, no-store" } });
  });
}
