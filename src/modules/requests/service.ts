import { z } from "zod";
import { db } from "@/lib/db";
import { badRequest, conflict, HttpError } from "@/lib/api";
import { toDbMediaType } from "@/lib/media-type";
import { can, requirePermission, type Identity } from "@/modules/permissions";
import { mediaDetails, type TvDetails } from "@/modules/tmdb";
import { musicDetails } from "@/modules/music";
import { availabilityKey, libraryScope, libraryState } from "@/modules/media";
import { seasonAvailability, titleAvailability } from "@/modules/media/library-state";
import { lockLibraryRead, lockMediaScope } from "@/modules/media/locks";
import { audit } from "@/modules/audit";
import { activeRequestCount, movieRequestWhere, isVip, requestPolicy, requestPriority } from "./policy";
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

  if (input.mediaType === "album") {
    const details = await musicDetails(input.tmdbId);
    title = details.title;
    originalTitle = details.artist;
    year = details.year;
    posterPath = details.coverLarge ?? details.cover;
    backdropPath = null;
    scopeKey = "album";
  } else {
    const details = await mediaDetails(input.mediaType, input.tmdbId);
    if (input.mediaType === "movie" && (input.allSeasons || input.requestedSeasons.length)) throw badRequest("Un film ne possède pas de saisons");
    seasons = input.mediaType === "tv" ? (details as TvDetails).seasons : [];
    if (input.mediaType === "tv" && !input.allSeasons && input.requestedSeasons.length !== 1) throw badRequest("Choisissez une saison");
    wanted = input.mediaType === "tv" ? (input.allSeasons ? seasons.map((s) => s.seasonNumber) : input.requestedSeasons) : [];
    if (input.mediaType === "tv" && (!wanted.length || wanted.some((n) => !seasons.some((s) => s.seasonNumber === n)))) throw badRequest("Saison introuvable");
    title = details.title;
    originalTitle = details.originalTitle;
    year = details.year;
    posterPath = details.posterPath;
    backdropPath = details.backdropPath;
    scopeKey = input.mediaType === "movie" ? "film" : input.allSeasons ? "all" : `season:${wanted[0]}`;
  }

  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const request = await db.$transaction(async (tx) => {
        await lockLibraryRead(tx);
        await lockMediaScope(tx, availabilityKey(input.mediaType, input.tmdbId));
        await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${user.id} FOR UPDATE`;
        const active = await tx.user.findUnique({ where: { id: user.id } });
        if (!active?.isActive) throw new HttpError(403, "INACTIVE", "Compte désactivé");
        if (!unlimited && await activeRequestCount(user.id, tx) >= (active.requestLimit ?? (isVip(active.roles, active.isVip) ? policy.vipActiveLimit : policy.activeLimit))) throw new HttpError(429, "QUOTA", "Quota de demandes en cours atteint. Ajoutez ce contenu à vos favoris.");
        const library = await libraryState(input.mediaType, input.tmdbId, libraryScope(active.jellyfinUserId), tx);
        if (input.mediaType !== "tv" && titleAvailability(library, false) === "available") throw conflict("Ce titre est déjà disponible");
        const existing = await tx.request.findMany({
          where: { ...(input.mediaType === "movie" ? movieRequestWhere(user.id) : input.mediaType === "album" ? { userId: user.id } : {}), mediaType: toDbMediaType(input.mediaType), tmdbId: input.tmdbId },
          select: { userId: true, status: true, scopeKey: true, requestedSeasons: true, attemptNumber: true },
        });
        if (input.mediaType === "movie" && existing.length) throw conflict("Ce film a déjà été demandé");
        if (input.mediaType === "album" && existing.some((r) => r.scopeKey === scopeKey)) throw conflict("Cette demande existe déjà");
        const options = seriesRequestOptions(seasons.map((season) => ({
          ...season, available: seasonAvailability(library, season.seasonNumber, season.episodeCount ?? 0).available,
        })), existing);
        const remaining = wanted.filter((n) => options.remaining.some((s) => s.seasonNumber === n));
        if (input.mediaType === "tv" && (!remaining.length || (input.allSeasons && !options.canRequestAll))) throw conflict("Ces saisons sont déjà demandées ou disponibles");
        const attemptNumber = input.mediaType === "tv" ? Math.max(-1, ...existing.filter((r) => r.userId === user.id && r.scopeKey === scopeKey).map((r) => r.attemptNumber)) + 1 : 0;
        const priority = requestPriority(active, input.mediaType === "tv" && scopeKey === "all");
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
