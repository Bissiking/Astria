import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { errorResponse, handle, requireApiIdentity } from "@/lib/api";
import { searchMedia } from "@/modules/tmdb";

const querySchema = z.object({
  q: z.string().trim().min(2, "Requête trop courte").max(200),
  page: z.coerce.number().int().min(1).max(500).default(1),
});

export async function GET(request: NextRequest) {
  return handle(async () => {
    await requireApiIdentity();
    const parsed = querySchema.safeParse(Object.fromEntries(request.nextUrl.searchParams));
    if (!parsed.success) return errorResponse(parsed.error);

    const result = await searchMedia(parsed.data.q, { page: parsed.data.page });
    return NextResponse.json(result);
  });
}
