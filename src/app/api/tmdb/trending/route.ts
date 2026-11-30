import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { errorResponse, handle, requireApiIdentity } from "@/lib/api";
import { trending } from "@/modules/tmdb";

const querySchema = z.object({
  type: z.enum(["movie", "tv"]).default("movie"),
  window: z.enum(["day", "week"]).default("week"),
  page: z.coerce.number().int().min(1).max(500).default(1),
});

export async function GET(request: NextRequest) {
  return handle(async () => {
    await requireApiIdentity();
    const parsed = querySchema.safeParse(Object.fromEntries(request.nextUrl.searchParams));
    if (!parsed.success) return errorResponse(parsed.error);

    const { type, window: period, page } = parsed.data;
    const result = await trending(type, period, page);
    return NextResponse.json(result);
  });
}
