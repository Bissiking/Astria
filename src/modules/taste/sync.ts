import { createHash } from "node:crypto";
import { db } from "@/lib/db";
import type { Prisma } from "@/generated/prisma/client";
import { personTitles, trending, type MediaSummary } from "@/modules/tmdb";
import { creators, rank, type Signal } from "./engine";
import { key, loadMedia, ref } from "./media";
import { maxAge, neutral, trendsKey, watchedKeys, type Selection } from "./recommendations";

export const tasteCron = "10,25,40,55 * * * *";
const cursorKey = "taste.resume";
const digest = (data: unknown) => createHash("sha256").update(JSON.stringify(data)).digest("hex");

async function loadTrends() {
  const unavailable = Object.assign(new Error(), { code: "TASTE_TRENDS" });
  const [films, series] = await Promise.all([trending("movie"), trending("tv")]).catch(() => { throw unavailable; });
  if (!films.items.length || !series.items.length) throw unavailable;
  const trends = { movie: films.items.map(neutral), tv: series.items.map(neutral), personalized: false };
  const value = JSON.parse(JSON.stringify(trends)) as Prisma.InputJsonValue;
  await db.setting.upsert({ where: { key: trendsKey }, create: { key: trendsKey, value }, update: { value } });
  return trends;
}

// Les requêtes restent séquentielles sur la connexion de la transaction de publication.
async function readProfile(tx: Prisma.TransactionClient, userId: string) {
  const account = await tx.user.findUnique({ where: { id: userId, isActive: true },
    select: { jellyfinUserId: true, watchSyncedAt: true } });
  if (!account) return null;
  const playbackCursor = await tx.playbackCursor.findUnique({ where: { userId }, select: { syncedAt: true } });
  const ratings = await tx.rating.findMany({ where: { userId }, orderBy: [{ createdAt: "desc" }, { id: "asc" }],
    select: { mediaType: true, tmdbId: true, stars: true } });
  const favorites = await tx.favorite.findMany({ where: { userId, mediaType: { in: ["movie","tv"] } },
    orderBy: [{ createdAt: "desc" }, { id: "asc" }], select: { mediaType: true, externalId: true } });
  const dismissals = await tx.dismissal.findMany({ where: { userId }, orderBy: [{ mediaType: "asc" }, { tmdbId: "asc" }],
    select: { mediaType: true, tmdbId: true } });
  return { ...account, playbackCursor, ratings, favorites, dismissals };
}

async function refresh(userId: string, trends: Selection, taskId: string) {
  const [profile, cache] = await Promise.all([
    readProfile(db, userId),
    db.tasteCache.findUnique({ where: { userId }, select: { signature: true, updatedAt: true } }),
  ]);
  if (!profile) return "skipped";
  const { dismissals, ...inputs } = profile;
  const watched = await watchedKeys(userId, inputs.jellyfinUserId);
  // Une synchronisation sans nouvelle lecture ne change pas les goûts.
  const signature = digest([2, inputs.jellyfinUserId, inputs.ratings, inputs.favorites, dismissals, [...watched].sort()]);
  if (cache?.signature === signature && Date.now() - cache.updatedAt.getTime() < maxAge) return "skipped";
  const favorites = inputs.favorites.map(f => ref(f.mediaType, f.externalId));
  const liked = new Set(favorites.map(key));
  const stars = new Map(inputs.ratings.map(r => [key(ref(r.mediaType, r.tmdbId)), r.stars]));
  const refs = [...new Map([...inputs.ratings.map(r => ref(r.mediaType, r.tmdbId)), ...favorites].map(r => [key(r), r])).values()];
  const metadata = await loadMedia(refs, 6);
  if (refs.length && !metadata.size) throw new Error("TASTE_METADATA");
  const excluded = new Set([...watched, ...refs.map(key), ...dismissals.map(d => key(ref(d.mediaType,d.tmdbId)))]);
  const signals: Signal[] = refs.flatMap(r => {
    const title = metadata.get(key(r));
    return title ? [{ title, favorite: liked.has(key(r)), watched: watched.has(key(r)), stars: stars.get(key(r)) }] : [];
  });
  const positive = signals.filter(s => s.stars ? s.stars >= 4 : s.favorite)
    .sort((a,b) => (b.stars ?? 4) - (a.stars ?? 4) || Number(b.favorite) - Number(a.favorite));
  async function byPerson(role: "cast" | "crew") {
    const people = positive.flatMap(s => role === "crew" ? creators(s.title).map(p => p.id) : s.title.cast.slice(0,3).map(p => p.id));
    const counts = new Map<number, number>();
    for (const id of people) counts.set(id, (counts.get(id) ?? 0) + 1);
    const person = [...counts].sort((a,b) => b[1] - a[1])[0];
    if (!person) return [];
    try { return await personTitles(person[0], role); }
    catch {
      console.warn("[taste] filmographie indisponible", { role });
      return [];
    }
  }
  const [cast, crew] = await Promise.all([byPerson("cast"), byPerson("crew")]);
  const pool = new Map<string, MediaSummary>();
  for (const item of [...cast.slice(0,2), ...crew.slice(0,2), ...positive.slice(0, 20).flatMap(s => s.title.related.slice(0, 6)), ...cast, ...crew, ...trends.movie.map(s => s.item), ...trends.tv.map(s => s.item)]) {
    if (!excluded.has(key(item))) pool.set(key(item), item);
  }
  const items = [...pool.values()];
  const personalized = signals.some(s => s.stars ? s.stars !== 3 : s.favorite);
  async function select(type: "movie" | "tv") {
    const candidates = items.filter(item => item.mediaType === type);
    // Enrichir les candidats prometteurs, sans privilégier l'ordre des fournisseurs.
    const shortlist = personalized ? rank(signals, candidates, excluded, 8).map(s => s.item) : [];
    const details = personalized ? await loadMedia([...shortlist, ...candidates], 4) : null;
    return rank(signals, candidates.map(item => details?.get(key(item)) ?? item), excluded, 24)
      .map(entry => ({ ...entry, item: pool.get(key(entry.item))! }));
  }
  const [movie, tv] = await Promise.all([select("movie"), select("tv")]);

  const data = { signature, selection: JSON.parse(JSON.stringify({ movie, tv, personalized })) as Prisma.InputJsonValue };
  // Publication courte et conditionnelle. Aucun accès réseau sous verrou.
  return db.$transaction(async tx => {
    const live = await tx.workflowTask.updateMany({ where: { id: taskId, status: "RUNNING" }, data: { lockedAt: new Date() } });
    if (!live.count) throw new Error("TASTE_LEASE");
    await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${userId} FOR UPDATE`;
    if (digest(await readProfile(tx,userId)) !== digest(profile)) return "deferred" as const;
    await tx.tasteCache.upsert({ where: { userId }, create: { userId, ...data }, update: data });
    return "synced" as const;
  });
}

export async function syncTaste(taskId: string) {
  const deadline = Date.now() + 360000;
  const result = { synced: 0, skipped: 0, failed: 0, deferred: 0 };
  const trends = await loadTrends();
  const cursor = await db.setting.findUnique({ where: { key: cursorKey } });
  const accounts = await db.user.findMany({ where: { isActive: true }, orderBy: { id: "asc" }, select: { id: true } });
  const start = typeof cursor?.value === "number" && cursor.value < accounts.length ? cursor.value : 0;
  const ordered = [...accounts.slice(start), ...accounts.slice(0,start)];
  let resume = 0;
  for (const [i, account] of ordered.entries()) {
    if (Date.now() >= deadline) {
      resume = (start + i) % ordered.length;
      result.deferred += ordered.length - i;
      break;
    }
    try { result[await refresh(account.id, trends, taskId)]++; }
    catch { result.failed++; }
  }
  await db.$transaction(async tx => {
    const done = await tx.workflowTask.updateMany({ where: { id: taskId, status: "RUNNING" },
      data: { status: result.failed ? "FAILED" : "DONE", payload: result, lastError: result.failed ? "TASTE_INCOMPLETE" : null } });
    if (!done.count) throw new Error("TASTE_LEASE");
    if (resume) await tx.setting.upsert({ where: { key: cursorKey },
      create: { key: cursorKey, value: resume }, update: { value: resume } });
    else if (cursor) await tx.setting.deleteMany({ where: { key: cursorKey } });
  });
  if (result.failed) throw Object.assign(new Error(), { code: "TASTE_INCOMPLETE" });
  return result;
}
