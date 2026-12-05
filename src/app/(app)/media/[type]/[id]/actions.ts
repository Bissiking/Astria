"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { badRequest } from "@/lib/api";
import { actionError } from "@/lib/action-error";
import type { ActionState } from "@/components/action-form";
import { requirePermission } from "@/modules/auth/session";
import { availabilityKey } from "@/modules/media";
import { lockLibraryRead, lockMediaScope } from "@/modules/media/locks";
import { mediaDetails, type TvDetails } from "@/modules/tmdb";

export async function changeAvailability(_previous: ActionState, form: FormData): Promise<ActionState> {
  const identity = await requirePermission("admin");
  try {
    const input = z.object({
      mediaType: z.enum(["movie", "tv"]),
      tmdbId: z.coerce.number().int().positive().max(2_147_483_647),
      seasonNumber: z.coerce.number().int().min(0).max(10_000),
      operation: z.enum(["add", "remove"]),
    }).parse(Object.fromEntries(form));
    if (input.seasonNumber !== 0 && input.mediaType !== "tv") throw badRequest("Saison introuvable");
    if (input.operation === "add") {
      const details = await mediaDetails(input.mediaType, input.tmdbId);
      if (input.seasonNumber && !(details as TvDetails).seasons.some((season) => season.seasonNumber === input.seasonNumber)) {
        throw badRequest("Saison introuvable");
      }
    }
    const key = availabilityKey(input.mediaType, input.tmdbId);
    await db.$transaction(async (tx) => {
      await lockLibraryRead(tx);
      await lockMediaScope(tx, key);
      const actor = await tx.user.findUniqueOrThrow({ where: { subject: identity.subject }, select: { id: true } });
      const scope = { key, seasonNumber: input.seasonNumber };
      if (input.operation === "add") await tx.availabilityOverride.upsert({ where: { key_seasonNumber: scope }, create: scope, update: {} });
      else await tx.availabilityOverride.deleteMany({ where: scope });
      await tx.auditLog.create({ data: {
        actorUserId: actor.id, action: `availability.${input.operation}`, target: key, metadata: { seasonNumber: input.seasonNumber },
      } });
    });
    revalidatePath(`/media/${input.mediaType}/${input.tmdbId}`);
    for (const path of ["/", "/films", "/series", "/requests", "/admin"]) revalidatePath(path);
    return { message: input.operation === "add" ? "Disponibilité forcée." : "Forçage retiré." };
  } catch (error) { return actionError(error); }
}
