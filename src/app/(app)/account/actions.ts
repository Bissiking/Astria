"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireIdentity, requireSession } from "@/modules/auth/session";
import { christmasOpen } from "@/lib/christmas";
import { suggestionTitle } from "@/modules/taste/recommendations";
import { key, loadMedia, type Ref } from "@/modules/taste/media";
import { addFavorite, removeFavorite, setRating, dismiss } from "@/modules/taste/preferences";
import { rommPlatforms } from "@/modules/romm/client";
import { gameSchema } from "@/modules/requests/games";
import { actionError } from "@/lib/action-error";
import { badRequest } from "@/lib/api";
import { syncWatchHistory } from "@/modules/jellyfin/watch";
import { jellyfinUsers, linkJellyfinUser, matchJellyfinUsers } from "@/modules/jellyfin/link";
import type { ActionState } from "@/components/action-form";

const media = z.object({
  mediaType: z.enum(["movie", "tv"]),
  tmdbId: z.coerce.number().int().positive().max(2_147_483_647),
});

async function titleOf(item: Ref) {
  const title = (await loadMedia([item], 1)).get(key(item))?.title;
  if (!title) throw badRequest("Fiche TMDB indisponible. Réessayez plus tard.");
  return title;
}

function refresh(item: Ref) {
  revalidatePath("/account");
  revalidatePath("/pour-vous");
  revalidatePath(`/media/${item.mediaType}/${item.tmdbId}`);
}

export async function saveFavorite(_previous: ActionState, form: FormData): Promise<ActionState> {
  const { user } = await requireSession();
  try {
    const item = media.parse(Object.fromEntries(form));
    const operation = z.enum(["save", "remove"]).parse(form.get("operation"));
    const target = { mediaType: item.mediaType, externalId: item.tmdbId };
    if (operation === "remove") await removeFavorite(user.id, target);
    else await addFavorite(user.id, { ...target, scopeKey: item.mediaType === "movie" ? "film" : "all", title: await titleOf(item) });
    refresh(item);
    return { message: operation === "remove" ? "Favori retiré." : "Ajouté aux favoris." };
  } catch (error) { return actionError(error); }
}

export async function rate(_previous: ActionState, form: FormData): Promise<ActionState> {
  const { user } = await requireSession();
  try {
    const item = media.parse(Object.fromEntries(form));
    const value = z.union([z.enum(["remove", "private", "public"]), z.coerce.number().int().min(1).max(5)]).parse(form.get("value"));
    if (typeof value === "number") await titleOf(item);
    await setRating(user.id, item, value);
    refresh(item);
    return { message: value === "remove" ? "Note supprimée." : "Note enregistrée." };
  } catch (error) { return actionError(error); }
}

export async function changeSuggestion(_previous: ActionState, form: FormData): Promise<ActionState> {
  const { user } = await requireSession();
  try {
    const item = media.parse(Object.fromEntries(form));
    const hide = z.enum(["hide", "restore"]).parse(form.get("operation")) === "hide";
    const title = hide ? await suggestionTitle(user.id, item) : null;
    if (hide && !title) throw badRequest("Cette suggestion a changé. Actualisez la page.");
    await dismiss(user.id, item, title ?? null);
    revalidatePath("/pour-vous");
    return { message: hide ? "Titre masqué." : "Suggestion rétablie." };
  } catch (error) { return actionError(error); }
}

export async function saveChristmasMode(_previous: ActionState, form: FormData): Promise<ActionState> {
  const identity = await requireIdentity();
  try {
    const enabled = z.enum(["true", "false"]).parse(form.get("enabled")) === "true";
    if (enabled && !christmasOpen()) throw badRequest("La saison de Noël est terminée.");
    await db.user.update({ where: { subject: identity.subject }, data: { christmasMode: enabled } });
    if (enabled && !christmasOpen()) {
      await db.user.update({ where: { subject: identity.subject }, data: { christmasMode: false } });
      throw badRequest("La saison de Noël est terminée.");
    }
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
    await addFavorite(user.id, {
      mediaType: "game", externalId: platform.id, scopeKey: input.title.normalize("NFKC").toLocaleLowerCase("fr"),
      title: input.title, platformName: platform.name,
    });
    revalidatePath("/account");
    return { message: "Jeu ajouté aux favoris." };
  } catch (error) { return actionError(error); }
}

export async function removeGameFavorite(_previous: ActionState, form: FormData): Promise<ActionState> {
  const { user } = await requireSession();
  try {
    await removeFavorite(user.id, { id: z.string().cuid().parse(form.get("id")) });
    revalidatePath("/account");
    return { message: "Favori retiré." };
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
