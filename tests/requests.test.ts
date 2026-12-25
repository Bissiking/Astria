import "dotenv/config";
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { Pool } from "pg";
import { PrismaPg } from "@prisma/adapter-pg";
import { AUTO_APPROVE_KEYS } from "../src/modules/permissions/catalog";

// Fixtures temporaires et services simulés : aucune écriture vers les intégrations.
const subjects: string[] = [];
let db: typeof import("../src/lib/db").db;
let createRequest: typeof import("../src/modules/requests/service").createRequest;
let createGameRequest: typeof import("../src/modules/requests/games").createGameRequest;
let can: typeof import("../src/modules/permissions").can;
let nextQueueDate: typeof import("../src/modules/requests/queue").nextQueueDate;
const realFetch = global.fetch;
const requestIds: string[] = [];
const testSchema = `astria_test_${randomUUID().replace(/-/g, "")}`;
const setupPool = new Pool({ connectionString: process.env.DATABASE_URL });
const radarrUpdates: Record<string, unknown>[] = [];

before(async () => {
  // Chaque exécution utilise un schéma éphémère : ni données ni réglages réels modifiés.
  assert.match(testSchema, /^astria_test_[a-f0-9]{32}$/);
  const connection = await setupPool.connect();
  try {
    await connection.query(`CREATE SCHEMA "${testSchema}"`);
    await connection.query(`SET search_path TO "${testSchema}"`);
    const migrations = (await readdir("prisma/migrations", { withFileTypes: true }))
      .filter((entry) => entry.isDirectory()).map((entry) => entry.name).sort();
    for (const migration of migrations) {
      await connection.query(await readFile(`prisma/migrations/${migration}/migration.sql`, "utf8"));
    }
  } finally { connection.release(); }
  const { PrismaClient } = await import("../src/generated/prisma/client");
  (globalThis as unknown as { prisma: InstanceType<typeof PrismaClient> }).prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL, options: `-c search_path=${testSchema}` }, { schema: testSchema }) });
  process.env.TMDB_API_KEY = "test-fixture";
  process.env.JELLYFIN_URL = "";
  process.env.JELLYFIN_API_KEY = "";
  process.env.ROMM_URL = "http://fixture.invalid";
  process.env.ROMM_API_KEY = "fixture";
  process.env.RADARR_URL = "http://fixture.invalid/radarr";
  process.env.RADARR_API_KEY = "fixture";
  global.fetch = async (input, init) => {
    const url = new URL(String(input));
    if (url.pathname === "/api/platforms") return Response.json([{ id: 1, name: "Plateforme de test" }]);
    if (url.pathname === "/api/roms") return Response.json({ items: [] });
    if (url.pathname === "/radarr/api/v3/movie") return Response.json([{ id: 501, tmdbId: 999040, title: "Fixture film", monitored: false, qualityProfileId: 99, path: "/fixture/existing" }]);
    if (url.pathname === "/radarr/api/v3/movie/501" && init?.method === "PUT") {
      const body = JSON.parse(String(init.body)) as Record<string, unknown>;
      radarrUpdates.push(body);
      return Response.json(body);
    }
    if (url.hostname === "api.themoviedb.org") {
      const id = Number(url.pathname.split("/").at(-1));
      return Response.json({ id, name: "Fixture · série", title: undefined, original_name: "Fixture", genres: [], seasons: [1, 2, 3].map((n) => ({ id: n, name: `Saison ${n}`, season_number: n, episode_count: 10 })) });
    }
    // Inclut Gotify, toujours simulé même si un canal réel est activé localement.
    return Response.json({ id: 1 });
  };
  ({ db } = await import("../src/lib/db"));
  ({ createRequest } = await import("../src/modules/requests/service"));
  ({ createGameRequest } = await import("../src/modules/requests/games"));
  ({ can } = await import("../src/modules/permissions"));
  ({ nextQueueDate } = await import("../src/modules/requests/queue"));
});

after(async () => {
  if (db) {
    const users = await db.user.findMany({ where: { subject: { in: subjects } }, select: { id: true } });
    const ids = users.map((u) => u.id);
    await db.notificationHistory.deleteMany({ where: { requestId: { in: requestIds } } });
    await db.auditLog.deleteMany({ where: { actorUserId: { in: ids } } });
    await db.user.deleteMany({ where: { subject: { in: subjects } } });
    await db.$disconnect();
  }
  global.fetch = realFetch;
  assert.match(testSchema, /^astria_test_[a-f0-9]{32}$/);
  await setupPool.query(`DROP SCHEMA IF EXISTS "${testSchema}" CASCADE`);
  await setupPool.end();
});

async function user(options: { vip?: boolean; limit?: number; active?: boolean } = {}) {
  const subject = `astria-test:${randomUUID()}`;
  subjects.push(subject);
  const created = await db.user.create({ data: { subject, name: "Fixture de test temporaire", roles: [], isVip: options.vip ?? false, requestLimit: options.limit ?? 10, isActive: options.active ?? true } });
  return { ...created, identity: { subject, roles: [] } };
}
async function series(identity: { subject: string; roles: string[] }, season: number, tmdbId = 999001, allSeasons = false) {
  const result = await createRequest(identity, { mediaType: "tv", tmdbId, requestedSeasons: allSeasons ? [] : [season], allSeasons });
  requestIds.push(result.request.id);
  return result.request;
}

test("un compte sans rôle peut demander ; un compte désactivé et un refus individuel restent bloqués", async () => {
  const active = await user();
  const disabled = await user({ active: false });
  assert.equal(await can(active.identity, "request.series"), true);
  assert.equal(await can(disabled.identity, "request.series"), false);
  // Un rôle admin ancien dans le JWT ne rétablit pas les droits supprimés en base.
  assert.equal(await can({ ...active.identity, roles: ["admin"] }, "settings.manage"), false);
  await db.permission.upsert({ where: { key: "request.series" }, create: { key: "request.series" }, update: {} });
  await db.userPermission.create({ data: { userId: active.id, permissionKey: "request.series", granted: false } });
  assert.equal(await can(active.identity, "request.series"), false);
});

test("le VIP se détecte sur le rôle Kyros namespacé astria:vip", async () => {
  const { isVip } = await import("../src/modules/requests/policy");
  assert.equal(isVip(["astria:vip"]), true);
  assert.equal(isVip(["vip"]), true);
  assert.equal(isVip(["ASTRIA:Vip"]), true);
  assert.equal(isVip(["astria:admin"]), false);
  assert.equal(isVip([], true), true);
});

test("l’approbation automatique se règle par compte et prime sur les rôles", async () => {
  const account = await user();
  for (const key of [...AUTO_APPROVE_KEYS, "admin"]) await db.permission.upsert({ where: { key }, create: { key }, update: {} });

  // Sans réglage individuel, la demande reste en attente.
  assert.equal((await series(account.identity, 1, 999100)).status, "PENDING");

  // Activation : les trois clés suivent la case, la demande suivante est approuvée.
  for (const key of AUTO_APPROVE_KEYS) await db.userPermission.create({ data: { userId: account.id, permissionKey: key, granted: true } });
  const approved = await series(account.identity, 2, 999100);
  assert.equal(approved.status, "APPROVED");
  assert.equal(approved.decision, "AUTO_APPROVED");

  // Désactivation : le refus individuel bat le super-droit `admin`.
  await db.rolePermission.upsert({ where: { role_permissionKey: { role: "admin", permissionKey: "admin" } }, create: { role: "admin", permissionKey: "admin" }, update: {} });
  await db.user.update({ where: { id: account.id }, data: { roles: ["admin"] } });
  assert.equal(await can(account.identity, "request.unlimited"), true);
  await db.userPermission.updateMany({ where: { userId: account.id }, data: { granted: false } });
  assert.equal(await can(account.identity, "request.autoApprove.movie"), false);
  assert.equal(await can(account.identity, "request.autoApprove.series"), false);
  assert.equal(await can(account.identity, "request.autoApprove.music"), false);
  // Les autres permissions du rôle restent accordées.
  assert.equal(await can(account.identity, "request.unlimited"), true);
  assert.equal((await series(account.identity, 3, 999100)).status, "PENDING");
});

test("les saisons créent des demandes distinctes ; toutes les saisons restent en priorité basse même pour un VIP", async () => {
  const vip = await user({ vip: true });
  const first = await series(vip.identity, 1);
  const second = await series(vip.identity, 2);
  assert.equal(first.priority, 200);
  assert.notEqual(first.id, second.id);
  const all = await series(vip.identity, 0, 999001, true);
  assert.equal(all.priority, 10);
  assert.deepEqual(all.requestedSeasons, [3]);
  await assert.rejects(series(vip.identity, 1), { status: 409 });
  await assert.rejects(series(vip.identity, 4, 999002), { status: 400 });
});

test("deux créations simultanées ne dépassent pas le quota individuel", async () => {
  const limited = await user({ limit: 1 });
  const results = await Promise.allSettled([series(limited.identity, 1, 999010), series(limited.identity, 2, 999010)]);
  assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
  const failed = results.find((r) => r.status === "rejected");
  assert.equal((failed as PromiseRejectedResult).reason.status, 429);
  assert.equal(await db.request.count({ where: { userId: limited.id } }), 1);
});

test("les jeux et les séries partagent le même quota", async () => {
  const limited = await user({ limit: 1 });
  await series(limited.identity, 1, 999020);
  await assert.rejects(createGameRequest(limited.identity, { title: "Fixture jeu", platformId: 1, notes: "" }), { status: 429 });
});

test("un jeu RomM est persisté et les doublons sont refusés", async () => {
  const vip = await user({ vip: true });
  const request = await createGameRequest(vip.identity, { title: "Fixture jeu", platformId: 1, notes: "Test" });
  requestIds.push(request.id);
  assert.equal(request.priority, 200);
  assert.equal(request.status, "PENDING");
  assert.equal(request.platformName, "Plateforme de test");
  await assert.rejects(createGameRequest(vip.identity, { title: "Fixture jeu", platformId: 1, notes: "" }), { status: 409 });
});

test("la file attend cinq jours après la plus récente clôture ou promotion", () => {
  const created = new Date("2026-11-01T12:00:00Z");
  const completed = new Date("2026-11-12T12:00:00Z");
  assert.equal(nextQueueDate(created, completed, null, 5).toISOString(), "2026-11-17T12:00:00.000Z");
  assert.equal(nextQueueDate(created, completed, new Date("2026-11-20T12:00:00Z"), 5).toISOString(), "2026-11-25T12:00:00.000Z");
});

test("le traitement automatique respecte le délai et ne promeut qu’un favori par compte", async () => {
  const queued = await user({ limit: 1 });
  const old = new Date(Date.now() - 6 * 86_400_000);
  for (const id of [999050, 999051]) await db.favorite.create({ data: { userId: queued.id, mediaType: "tv", externalId: id, scopeKey: "season:1", title: "Fixture favorite", autoRequest: true, createdAt: old } });
  const { processFavoriteQueue } = await import("../src/modules/requests/queue");
  assert.equal((await processFavoriteQueue()).promoted, 1);
  assert.equal(await db.favorite.count({ where: { userId: queued.id, autoRequest: true } }), 1);
  assert.equal((await processFavoriteQueue()).promoted, 0);
  await db.request.updateMany({ where: { userId: queued.id }, data: { status: "AVAILABLE", completedAt: new Date() } });
  assert.equal((await processFavoriteQueue()).promoted, 0);
  await db.request.updateMany({ where: { userId: queued.id }, data: { completedAt: old } });
  await db.user.update({ where: { id: queued.id }, data: { queueLastPromotedAt: old } });
  assert.equal((await processFavoriteQueue()).promoted, 1);
});

test("un film Radarr existant est remis en surveillance sans remplacer son profil", async () => {
  const owner = await user();
  const request = await db.request.create({ data: { userId: owner.id, mediaType: "MOVIE", tmdbId: 999040, title: "Fixture film", scopeKey: "film", status: "APPROVED", decision: "MANUAL_APPROVED" } });
  requestIds.push(request.id);
  await db.integration.create({ data: { kind: "RADARR", label: "Fixture Radarr", settings: { qualityProfileId: 1, rootFolderPath: "/fixture/new", searchOnAdd: false } } });
  const { dispatchRequest } = await import("../src/modules/integrations/dispatch");
  await dispatchRequest(request.id, owner.id);
  assert.equal(radarrUpdates.length, 1);
  assert.equal(radarrUpdates[0].monitored, true);
  assert.equal(radarrUpdates[0].qualityProfileId, 99);
  assert.equal(radarrUpdates[0].path, "/fixture/existing");
  assert.equal((await db.request.findUniqueOrThrow({ where: { id: request.id } })).radarrMovieId, 501);
});

test("la file favorise le VIP avant un favori standard plus ancien et s’arrête au seuil de charge", async () => {
  const standard = await user();
  const vip = await user({ vip: true });
  await db.favorite.create({ data: { userId: standard.id, mediaType: "tv", externalId: 999060, scopeKey: "season:1", title: "Fixture standard", autoRequest: true, createdAt: new Date(Date.now() - 10 * 86_400_000) } });
  await db.favorite.create({ data: { userId: vip.id, mediaType: "tv", externalId: 999061, scopeKey: "season:1", title: "Fixture VIP", autoRequest: true, createdAt: new Date(Date.now() - 6 * 86_400_000) } });
  const { activeWhere } = await import("../src/modules/requests/policy");
  const load = await db.request.count({ where: activeWhere }) + await db.gameRequest.count({ where: activeWhere });
  await db.setting.create({ data: { key: "requests.policy", value: { activeLimit: 5, vipActiveLimit: 10, cooldownDays: 5, maxQueueLoad: load + 1 } } });
  const { processFavoriteQueue } = await import("../src/modules/requests/queue");
  assert.equal((await processFavoriteQueue()).promoted, 1);
  assert.equal(await db.request.count({ where: { userId: vip.id } }), 1);
  assert.equal(await db.request.count({ where: { userId: standard.id } }), 0);
  assert.equal((await processFavoriteQueue()).promoted, 0);
});

test("les mutations JSON rejettent les origines étrangères et les corps trop volumineux", async () => {
  const { assertSameOrigin, readJson } = await import("../src/lib/security");
  assert.throws(() => assertSameOrigin(new Request("http://localhost/api/requests", { headers: { origin: "https://evil.invalid" } })), { status: 403 });
  await assert.rejects(readJson(new Request("http://localhost/api/requests", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ large: "a".repeat(20000) }) })), { status: 413 });
});

test("une saison refusée peut être redemandée sans effacer l'historique", async () => {
  const owner = await user();
  const first = await series(owner.identity, 1, 999110);
  await db.request.update({ where: { id: first.id }, data: { status: "REJECTED" } });
  const second = await series(owner.identity, 1, 999110);
  assert.notEqual(first.id, second.id);
  assert.equal(second.attemptNumber, 1);
  await assert.rejects(series(owner.identity, 1, 999110), { status: 409 });
});
test("une demande globale active masque uniquement les saisons couvertes et la demande globale", async () => {
  const { seriesRequestOptions } = await import("../src/modules/requests/series-scope");
  const seasons = [1, 2, 3].map(seasonNumber => ({ seasonNumber }));
  const existing = [{ status: "PENDING", scopeKey: "all", requestedSeasons: [1, 2] }];
  assert.deepEqual(seriesRequestOptions(seasons, existing), { remaining: [{ seasonNumber: 3 }], canRequestAll: false });
  assert.equal(seriesRequestOptions(seasons, [{ ...existing[0], status: "AVAILABLE" }]).canRequestAll, true);
});

test("deux comptes ne peuvent pas demander simultanément la même saison", async () => {
  const first = await user();
  const second = await user();
  const results = await Promise.allSettled([series(first.identity, 2, 999120), series(second.identity, 2, 999120)]);
  assert.equal(results.filter((result) => result.status === "fulfilled").length, 1);
  assert.equal(results.find((result) => result.status === "rejected")?.reason.status, 409);

  const active = await db.request.findFirstOrThrow({ where: { tmdbId: 999120 } });
  await db.request.update({ where: { id: active.id }, data: { status: "SEARCHING" } });
  await assert.rejects(series(second.identity, 2, 999120), { status: 409 });
  await db.request.update({ where: { id: active.id }, data: { status: "ERROR" } });
  await assert.rejects(series(second.identity, 2, 999120), { status: 409 });
  const remaining = await series(first.identity, 0, 999120, true);
  assert.deepEqual(remaining.requestedSeasons, [1, 3]);
  await assert.rejects(series(second.identity, 3, 999120), { status: 409 });
});

test("les comptes et les demandes existantes suivent le rôle VIP, avec une priorité basse pour les séries complètes", async () => {
  const owner = await user();
  const first = await series(owner.identity, 1, 999130);
  const second = await series(owner.identity, 1, 999131);
  const all = await series(owner.identity, 0, 999130, true);
  assert.equal(first.priority, 100);
  await db.user.update({ where: { id: owner.id }, data: { roles: ["ASTRIA:Vip"] } });
  const query = { where: { userId: owner.id }, orderBy: [{ priority: "desc" }, { createdAt: "asc" }, { id: "asc" }] } as const;
  const queue = await db.request.findMany({ ...query, orderBy: [...query.orderBy] });
  assert.deepEqual(queue.map((entry) => [entry.id, entry.priority]), [[first.id, 200], [second.id, 200], [all.id, 10]]);
  await db.user.update({ where: { id: owner.id }, data: { roles: [] } });
  assert.deepEqual((await db.request.findMany({ ...query, orderBy: [...query.orderBy] })).map((entry) => entry.priority), [100, 100, 10]);
});

test("la demande des saisons restantes exclut les saisons disponibles et déjà couvertes", async () => {
  const owner = await user();
  await db.jellyfinSnapshot.upsert({ where: { scope: "global" }, create: { scope: "global", syncedAt: new Date() }, update: {} });
  await db.jellyfinTitle.create({ data: {
    scope: "global", key: "tv:999140", jellyfinIds: ["series"], expected: { 1: 10, 2: 10, 3: 10 },
    episodes: { 1: Array.from({ length: 10 }, (_, index) => index + 1), 2: [1] },
  } });
  await assert.rejects(series(owner.identity, 1, 999140), { status: 409 });
  await series(owner.identity, 2, 999140);
  assert.deepEqual((await series(owner.identity, 0, 999140, true)).requestedSeasons, [3]);
});

test("un seul compte peut demander un film à la fois et le catalogue partage son état", async () => {
  const { mediaStates } = await import("../src/modules/media/catalog");
  const accounts = [await user(), await user()];
  const film = { mediaType: "movie", tmdbId: 999150 } as const;
  const submit = async (account: typeof accounts[number]) => {
    const { request } = await createRequest(account.identity, { ...film, requestedSeasons: [], allSeasons: false });
    requestIds.push(request.id);
    return request;
  };
  const results = await Promise.allSettled(accounts.map(submit));
  assert.equal(results.filter((result) => result.status === "fulfilled").length, 1);
  assert.equal(results.find((result) => result.status === "rejected")?.reason.status, 409);
  const rows = await db.request.findMany({ where: { tmdbId: film.tmdbId } });
  assert.equal(rows.length, 1);
  const other = accounts.find((account) => account.id !== rows[0].userId)!;
  const requested = async () => (await mediaStates([film], "global"))["movie:999150"].requested;
  assert.equal(await requested(), true);
  await db.request.update({ where: { id: rows[0].id }, data: { status: "ERROR" } });
  await assert.rejects(submit(other), { status: 409 });
  await db.request.update({ where: { id: rows[0].id }, data: { status: "REJECTED" } });
  assert.equal(await requested(), false);
  assert.equal((await submit(other)).userId, other.id);
});

test("la pagination mélange jeux et films à date égale et dépasse les 100 derniers films", async () => {
  const { requestHistory } = await import("../src/modules/requests/history");
  const owner = await user();
  const common = { userId: owner.id, createdAt: new Date(), title: "Test" };
  await db.request.createMany({ data: Array.from({ length: 101 }, (_, i) => ({
    ...common, id: `film-${i}`, tmdbId: i + 1, mediaType: "MOVIE" as const, scopeKey: "film",
  })) });
  await db.gameRequest.create({ data: { ...common, id: "jeu", platformName: "Test", normalizedTitle: "test", platformId: 1 } });
  const first = await requestHistory(owner.id, "-1");
  assert.equal(first.total, 102);
  assert.equal(first.rows[0].game, true);
  assert.equal(first.rows.length, 10);
  const second = await requestHistory(owner.id, "2");
  assert.equal(new Set([...first.rows, ...second.rows].map((r) => r.id)).size, 20);
  const last = await requestHistory(owner.id, "999");
  assert.equal(last.page, 11);
  assert.equal(last.rows.length, 2);
});
