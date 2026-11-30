import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { errorResponse, handle, requireApiIdentity } from "@/lib/api";
import { mediaDetails } from "@/modules/tmdb";

const paramsSchema = z.object({
  type: z.enum(["movie", "tv"]),
  id: z.coerce.number().int().positive(),
});

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ type: string; id: string }> },
) {
  return handle(async () => {
    await requireApiIdentity();
    const parsed = paramsSchema.safeParse(await context.params);
    if (!parsed.success) return errorResponse(parsed.error);

    const details = await mediaDetails(parsed.data.type, parsed.data.id);
    return NextResponse.json(details);
  });
}
