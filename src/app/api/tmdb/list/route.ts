import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { errorResponse, handle, requireApiIdentity } from "@/lib/api";
import { availabilityKey, resolveAvailability, scopeForSubject } from "@/modules/media";
import { popularMovies, popularTv, upcomingMovies, onTheAirTv, nowPlayingMovies } from "@/modules/tmdb";

const querySchema = z.object({
  kind: z.enum(["popular", "upcoming", "now_playing", "on_the_air"]).default("popular"),
  type: z.enum(["movie", "tv"]).default("movie"),
  page: z.coerce.number().int().min(1).max(500).default(1),
});

export async function GET(request: NextRequest) {
  return handle(async () => {
    const identity = await requireApiIdentity();
    const parsed = querySchema.safeParse(Object.fromEntries(request.nextUrl.searchParams));
    if (!parsed.success) return errorResponse(parsed.error);

    const { kind, type, page } = parsed.data;

    const result =
      kind === "upcoming"
        ? await upcomingMovies(page)
        : kind === "now_playing"
          ? await nowPlayingMovies(page)
          : kind === "on_the_air"
            ? await onTheAirTv(page)
            : type === "tv"
              ? await popularTv(page)
              : await popularMovies(page);

    const availability = await resolveAvailability(result.items.map((item) => availabilityKey(item.mediaType, item.tmdbId)), await scopeForSubject(identity.subject));
    return NextResponse.json({ ...result, totalPages: Math.min(result.totalPages, 500), availability: Object.fromEntries(availability) });
  });
}
