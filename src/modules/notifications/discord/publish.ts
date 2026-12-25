import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { lockLibraryPublication } from "@/modules/media/locks";
import { loadMedia, ref } from "@/modules/taste/media";
import type { IndexedTitle } from "@/modules/jellyfin/library";
import { configuration } from "./config";
import { embed } from "./embed";
import { send, unlock } from "./webhook";

export function episodeLabel(count: number) {
  return count + (count === 1 ? " épisode" : " épisodes");
}

export async function publish(titles: IndexedTitle[], names: Map<string,string>, syncedAt: Date, deliver = send) {
  const config = await configuration();
  if (!config.enabled) return;
  unlock(config.secret);
  const current = new Map(titles.map(t => [t.key,t]));
  // Un message groupé par passage. Les titres restants attendent le prochain index valide.
  const pending = await db.discordAnnouncement.findMany({ where: { status: "PENDING" }, take: 5,
    orderBy: [{ createdAt: "asc" }, { key: "asc" }] });
  if (!pending.length || pending.some(row => row.retryAt && row.retryAt > new Date())) return;
  const batch = pending.flatMap(row => {
    const title = current.get(row.key);
    if (!title) return [];
    const count = Object.values(title.episodes).reduce((n, episodes) => n + episodes.length, 0);
    const [type,id] = row.key.split(":");
    if (type === "tv" && !count) return [];
    return [{ ...ref(type, Number(id)), title, count }];
  });
  if (!batch.length) return;
  const metadata = await loadMedia(batch.filter(b => b.tmdbId <= 2147483647), 5);
  const embeds = batch.map(({mediaType,tmdbId,title,count}) => embed(metadata.get(title.key) ?? {
    mediaType,tmdbId,title: names.get(title.jellyfinIds[0]) || "",
  }, config, env().APP_URL, count ? episodeLabel(count) : undefined));
  const keys = batch.map(b => b.title.key);
  const reserved = await db.$transaction(async tx => {
    await lockLibraryPublication(tx);
    const snapshot = await tx.jellyfinSnapshot.findUnique({ where: { scope: "global" } });
    if (snapshot?.syncedAt.getTime() !== syncedAt.getTime()) return false;
    const fresh = await configuration(tx);
    if (JSON.stringify(config) !== JSON.stringify(fresh)) return false;
    const where = { key: { in: keys }, status: "PENDING" };
    if (await tx.discordAnnouncement.count({ where: { ...where, OR: [{ retryAt: null }, { retryAt: { lte: new Date() } }] } }) !== keys.length) return false;
    await tx.discordAnnouncement.updateMany({ where, data: { status: "SENDING", retryAt: null } });
    return true;
  });
  if (!reserved) return;
  const result = await deliver(config.secret, embeds).catch(() => ({ status: "UNKNOWN" as const }));
  await db.discordAnnouncement.updateMany({ where: { key: { in: keys }, status: "SENDING" }, data: result });
  if (result.status !== "SENT") console.warn("[discord] publication", result.status);
}
