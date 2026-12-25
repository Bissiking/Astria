"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireIdentity } from "@/modules/auth/session";
import { requirePermission } from "@/modules/permissions";
import { mediaDetails, type TvDetails } from "@/modules/tmdb";
import { rommPlatforms } from "@/modules/romm/client";
import { gameSchema } from "@/modules/requests/games";
import { actionError } from "@/lib/action-error";
import { badRequest } from "@/lib/api";
import { syncWatchHistory } from "@/modules/jellyfin/watch";
import { jellyfinUsers, linkJellyfinUser, matchJellyfinUsers } from "@/modules/jellyfin/link";
import type { ActionState } from "@/components/action-form";

const favoriteSchema = z.object({ mediaType: z.enum(["movie", "tv"]), externalId: z.coerce.number().int().positive().max(2_147_483_647), scopeKey: z.string().regex(/^(film|all|season:[1-9]\d{0,3})$/) });

export async function saveFavorite(_previous: ActionState, form: FormData): Promise<ActionState> {
  const identity = await requireIdentity();
  try {
    const input = favoriteSchema.parse(Object.fromEntries(form));
    const details = await mediaDetails(input.mediaType, input.externalId);
    if (input.mediaType === "movie" && input.scopeKey !== "film") throw badRequest("Choix de saison invalide");
    if (input.mediaType === "tv" && input.scopeKey !== "all" && !(details as TvDetails).seasons.some((s) => input.scopeKey === `season:${s.seasonNumber}`)) throw badRequest("Saison introuvable");
    const user = await db.user.findUniqueOrThrow({ where: { subject: identity.subject } });
    if (form.get("operation") === "remove") {
      await db.favorite.deleteMany({ where: { userId: user.id, ...input } });
      revalidatePath("/account");
      revalidatePath(`/media/${input.mediaType}/${input.externalId}`);
      return { message: "Favori retiré." };
    }
    if (await db.favorite.count({ where: { userId: user.id } }) >= 500) throw badRequest("Limite de 500 favoris atteinte");
    await db.favorite.upsert({ where: { userId_mediaType_externalId_scopeKey: { userId: user.id, ...input } }, create: { userId: user.id, ...input, title: details.title }, update: { title: details.title } });
    revalidatePath("/account");
    revalidatePath(`/media/${input.mediaType}/${input.externalId}`);
    return { message: "Ajouté aux favoris. Gérez la file automatique dans Mon compte." };
  } catch (error) { return actionError(error); }
}

export async function saveChristmasMode(_previous: ActionState, form: FormData): Promise<ActionState> {
  const identity = await requireIdentity();
  try {
    const enabled = z.enum(["true", "false"]).parse(form.get("enabled")) === "true";
    await db.user.update({ where: { subject: identity.subject }, data: { christmasMode: enabled } });
    revalidatePath("/", "layout");
    return { message: enabled ? "Mode Noël activé." : "Thème standard activé." };
  } catch (error) { return actionError(error); }
}

export async function saveGameFavorite(_previous: ActionState, form: FormData): Promise<ActionState> {
  const identity = await requireIdentity();
  try {
    const input = gameSchema.parse(Object.fromEntries(form));
    const platform = (await rommPlatforms()).find((p) => p.id === input.platformId);
    if (!platform) throw badRequest("Plateforme introuvable");
    const user = await db.user.findUniqueOrThrow({ where: { subject: identity.subject } });
    if (await db.favorite.count({ where: { userId: user.id } }) >= 500) throw badRequest("Limite de 500 favoris atteinte");
    const scopeKey = input.title.normalize("NFKC").toLocaleLowerCase("fr");
    const key = { userId: user.id, mediaType: "game", externalId: platform.id, scopeKey };
    await db.favorite.upsert({ where: { userId_mediaType_externalId_scopeKey: key }, create: { ...key, title: input.title, platformName: platform.name }, update: {} });
    revalidatePath("/account");
    return { message: "Jeu ajouté aux favoris." };
  } catch (error) { return actionError(error); }
}

export async function updateFavorite(_previous: ActionState, form: FormData): Promise<ActionState> {
  const identity = await requireIdentity();
  try {
    const input = z.object({ id: z.string().cuid(), operation: z.enum(["remove", "queue", "pause"]) }).parse(Object.fromEntries(form));
    const user = await db.user.findUniqueOrThrow({ where: { subject: identity.subject } });
    const where = { id: input.id, userId: user.id };
    if (input.operation === "remove") await db.favorite.deleteMany({ where });
    else {
      const favorite = await db.favorite.findFirst({ where });
      if (!favorite) throw badRequest("Favori introuvable");
      if (input.operation === "queue") await requirePermission(identity, favorite.mediaType === "game" ? "request.game" : favorite.mediaType === "movie" ? "request.movie" : "request.series");
      await db.favorite.updateMany({ where, data: { autoRequest: input.operation === "queue" } });
    }
    revalidatePath("/account");
    return { message: "Favori mis à jour." };
  } catch (error) { return actionError(error); }
}

export async function synchronizeWatch(): Promise<ActionState> {
  const identity = await requireIdentity();
  try {
    const user = await db.user.findUniqueOrThrow({ where: { subject: identity.subject } });
    await syncWatchHistory(user.id);
    revalidatePath("/account");
    return { message: "Historique Jellyfin synchronisé." };
  } catch (error) { return actionError(error); }
}

/**
 * Relie le compte Jellyfin sans intervention d'un admin : l'association se fait
 * sur l'identité Kyros, le nom Jellyfin n'est qu'un repli explicite.
 */
export async function linkJellyfin(_previous: ActionState, form: FormData): Promise<ActionState> {
  const identity = await requireIdentity();
  try {
    const input = z.object({ jellyfinName: z.string().trim().max(120).default("") }).parse(Object.fromEntries(form));
    const user = await db.user.findUniqueOrThrow({ where: { subject: identity.subject } });
    if (!user.isActive) throw badRequest("Compte désactivé.");
    const hits = matchJellyfinUsers(await jellyfinUsers(), user, input.jellyfinName);
    if (hits.length > 1) throw badRequest("Plusieurs comptes Jellyfin correspondent ; saisissez le nom exact de votre compte.");
    if (!hits.length) throw badRequest(input.jellyfinName ? "Aucun compte Jellyfin ne correspond à ce nom." : "Aucun compte Jellyfin ne correspond à votre profil Kyros ; saisissez votre nom de compte Jellyfin.");
    await linkJellyfinUser(user.id, hits[0]);
    revalidatePath("/account");
    return { message: `Compte Jellyfin relié : ${hits[0].Name}. Vous pouvez déjà actualiser vos lectures.` };
  } catch (error) { return actionError(error); }
}
