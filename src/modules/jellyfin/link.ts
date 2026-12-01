import { z } from "zod";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { badRequest } from "@/lib/api";
import { externalJson } from "@/modules/integrations/config";
import { jellyfinAuthHeaders } from "@/modules/jellyfin/client";

const remoteUserSchema = z.object({ Id: z.string().min(1), Name: z.string().min(1) });
const remoteUsersSchema = z.array(remoteUserSchema);

export type RemoteJellyfinUser = z.infer<typeof remoteUserSchema>;

/**
 * Comptes Jellyfin visibles avec la clé serveur.
 * La liste reste côté serveur : elle n'est jamais renvoyée au navigateur.
 */
export async function jellyfinUsers(): Promise<RemoteJellyfinUser[]> {
  const e = env();
  if (!e.JELLYFIN_API_KEY) throw badRequest("Jellyfin n'est pas configuré");
  return remoteUsersSchema.parse(await externalJson<unknown>(e.JELLYFIN_URL, "/Users", jellyfinAuthHeaders()));
}

/** Casse, accents et espaces : « Mathéo HEMERY » ≡ « matheo hemery ». */
export function normalizeJellyfinName(value: string): string {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
}

/**
 * Comptes Jellyfin correspondant à l'identité Kyros, ou au nom saisi par
 * l'utilisateur. Le nom explicite prime ; sinon `name` (nom d'affichage Kyros)
 * puis `nickname` (identifiant Kyros). Zéro ou plusieurs correspondances :
 * rien n'est imposé, l'appelant décide — jamais d'attribution au hasard.
 */
export function matchJellyfinUsers(
  users: RemoteJellyfinUser[],
  identity: { name?: string | null; nickname?: string | null },
  explicitName = "",
): RemoteJellyfinUser[] {
  const wanted = normalizeJellyfinName(explicitName);
  if (wanted) return users.filter((user) => normalizeJellyfinName(user.Name) === wanted);
  for (const candidate of [identity.name, identity.nickname]) {
    if (!candidate?.trim()) continue;
    const hits = users.filter((user) => normalizeJellyfinName(user.Name) === normalizeJellyfinName(candidate));
    if (hits.length) return hits;
  }
  return [];
}

/** Persiste l'association ; changer de compte invalide l'historique stocké. */
export async function linkJellyfinUser(userId: string, remote: RemoteJellyfinUser): Promise<void> {
  try {
    await db.$transaction(async (tx) => {
      const current = await tx.user.findUniqueOrThrow({ where: { id: userId } });
      if (current.jellyfinUserId === remote.Id) return;
      await tx.user.update({ where: { id: userId }, data: { jellyfinUserId: remote.Id, watchSyncedAt: null } });
      if (current.jellyfinUserId) await tx.watchedItem.deleteMany({ where: { userId } });
    });
  } catch (error) {
    // `User.jellyfinUserId` est unique : un compte Jellyfin ne peut lier deux profils.
    if ((error as { code?: string }).code === "P2002") throw badRequest("Ce compte Jellyfin est déjà relié à un autre utilisateur.");
    throw error;
  }
}

/**
 * UUID Jellyfin de l'utilisateur : celui déjà enregistré, sinon l'association
 * automatique par l'identité Kyros. `null` sans correspondance unique — ni
 * admin, ni identifiant à saisir à la main.
 */
export async function jellyfinUserOf(user: {
  id: string;
  name: string | null;
  nickname: string | null;
  jellyfinUserId: string | null;
}): Promise<string | null> {
  if (user.jellyfinUserId) return user.jellyfinUserId;
  const hits = matchJellyfinUsers(await jellyfinUsers(), user);
  if (hits.length !== 1) return null;
  await linkJellyfinUser(user.id, hits[0]);
  return hits[0].Id;
}
