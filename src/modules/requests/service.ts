import { z } from "zod";
import { db } from "@/lib/db";
import { badRequest, conflict, HttpError } from "@/lib/api";
import { toDbMediaType } from "@/lib/media-type";
import { can, requirePermission, type Identity } from "@/modules/permissions";
import { mediaDetails, type TvDetails } from "@/modules/tmdb";
import { musicDetails } from "@/modules/music";
import { availabilityOf } from "@/modules/media";
import { audit } from "@/modules/audit";
import { activeRequestCount, isVip, requestPolicy } from "./policy";
import type { Request } from "@/generated/prisma/client";
import { notifyRequest } from "@/modules/notifications/gotify";
import { seriesRequestOptions } from "./series-scope";

export const createRequestSchema = z.object({
  mediaType: z.enum(["movie", "tv", "album"]),
  tmdbId: z.number().int().positive().max(2_147_483_647),
  requestedSeasons: z.array(z.number().int().positive().max(10000)).max(1).default([]),
  allSeasons: z.boolean().default(false),
});
export type CreateRequestInput = z.infer<typeof createRequestSchema>;
export type CreateRequestResult = { ok: true; request: Request };

export async function createRequest(identity: Identity, input: CreateRequestInput): Promise<CreateRequestResult> {
  const permissionKey =
    input.mediaType === "movie" ? "request.movie" : input.mediaType === "album" ? "request.music" : "request.series";
  await requirePermission(identity, permissionKey);

  const user = await db.user.findUniqueOrThrow({ where: { subject: identity.subject } });
  const policy = await requestPolicy();
  const unlimited = await can(identity, "request.unlimited");
  const autoApproveKey =
    input.mediaType === "movie"
      ? "request.autoApprove.movie"
      : input.mediaType === "album"
        ? "request.autoApprove.music"
        : "request.autoApprove.series";
  const autoApprove = await can(identity, autoApproveKey);

  // Métadonnées figées + validation spécifique au type.
  let title: string;
  let originalTitle: string | null;
  let year: number | null;
  let posterPath: string | null;
  let backdropPath: string | null;
  let scopeKey: string;
  let wanted: number[] = [];
  let seasons: { seasonNumber: number; episodeCount?: number }[] = [];
  let priority: number;

  if (input.mediaType === "album") {
    const details = await musicDetails(input.tmdbId);
    if (await availabilityOf("album", input.tmdbId) === "available") throw conflict("Cet album est déjà disponible");
    title = details.title;
    originalTitle = details.artist;
    year = details.year;
    posterPath = details.coverLarge ?? details.cover;
    backdropPath = null;
    scopeKey = "album";
    priority = isVip(user.roles, user.isVip) ? 200 : 100;
  } else {
    const details = await mediaDetails(input.mediaType, input.tmdbId);
    if (input.mediaType === "movie" && (input.allSeasons || input.requestedSeasons.length)) throw badRequest("Un film ne possède pas de saisons");
    seasons = input.mediaType === "tv" ? (details as TvDetails).seasons : [];
    if (input.mediaType === "tv" && !input.allSeasons && input.requestedSeasons.length !== 1) throw badRequest("Choisissez une saison");
    wanted = input.mediaType === "tv" ? (input.allSeasons ? seasons.map((s) => s.seasonNumber) : input.requestedSeasons) : [];
    if (input.mediaType === "tv" && (!wanted.length || wanted.some((n) => !seasons.some((s) => s.seasonNumber === n)))) throw badRequest("Saison introuvable");
    if (input.mediaType === "movie" && await availabilityOf("movie", input.tmdbId) === "available") throw conflict("Ce film est déjà disponible");
    title = details.title;
    originalTitle = details.originalTitle;
    year = details.year;
    posterPath = details.posterPath;
    backdropPath = details.backdropPath;
    scopeKey = input.mediaType === "movie" ? "film" : input.allSeasons ? "all" : `season:${wanted[0]}`;
    priority = input.allSeasons ? 10 : isVip(user.roles, user.isVip) ? 200 : 100;
  }

  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const request = await db.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${user.id} FOR UPDATE`;
        const active = await tx.user.findUnique({ where: { id: user.id } });
        if (!active?.isActive) throw new HttpError(403, "INACTIVE", "Compte désactivé");
        if (!unlimited && await activeRequestCount(user.id, tx) >= (active.requestLimit ?? (isVip(active.roles, active.isVip) ? policy.vipActiveLimit : policy.activeLimit))) throw new HttpError(429, "QUOTA", "Quota de demandes en cours atteint. Ajoutez ce contenu à vos favoris.");
        const existing = await tx.request.findMany({ where: { userId: user.id, mediaType: toDbMediaType(input.mediaType), tmdbId: input.tmdbId } });
        if (input.mediaType !== "tv" && existing.some((r) => r.scopeKey === scopeKey)) throw conflict("Cette demande existe déjà");
        const options = seriesRequestOptions(seasons, existing);
        const remaining = wanted.filter((n) => options.remaining.some((s) => s.seasonNumber === n));
        if (input.mediaType === "tv" && (!remaining.length || (input.allSeasons && !options.canRequestAll))) throw conflict("Ces saisons ont déjà été demandées");
        const attemptNumber = input.mediaType === "tv" ? Math.max(-1, ...existing.filter((r) => r.scopeKey === scopeKey).map((r) => r.attemptNumber)) + 1 : 0;
        const status = autoApprove ? "APPROVED" : "PENDING";
        return tx.request.create({ data: {
          userId: user.id, mediaType: toDbMediaType(input.mediaType), tmdbId: input.tmdbId,
          title, originalTitle, year, posterPath, backdropPath,
          scopeKey, attemptNumber, priority, requestedSeasons: remaining, status,
          decision: autoApprove ? "AUTO_APPROVED" : null,
          decisionReason: autoApprove ? `Auto-approbation (${autoApproveKey})` : null,
          decidedAt: autoApprove ? new Date() : null,
          items: { create: input.mediaType === "tv" ? remaining.map((n) => ({ seasonNumber: n, episodeCount: seasons.find((s) => s.seasonNumber === n)?.episodeCount, status })) : [{ status }] },
          history: { create: { toStatus: status, message: input.allSeasons ? "Toutes les saisons restantes · priorité basse" : "Demande créée", actorUserId: user.id } },
          workflowTasks: { create: { kind: autoApprove ? "SEARCH_RELEASE" : "EVALUATE_APPROVAL", payload: { priority } } },
        } });
      });
      await audit({ actorUserId: user.id, action: "request.create", target: request.id, metadata: { priority: request.priority, scopeKey } });
      await notifyRequest("REQUEST_CREATED", request.id, request.title);
      return { ok: true, request };
    } catch (error) {
      const code = (error as { code?: string }).code;
      if (code === "P2034" && attempt < 2) continue;
      if (code === "P2002") throw conflict("Cette demande existe déjà");
      throw error;
    }
  }
  throw conflict("Une demande est déjà en cours de création. Réessayez.");
}