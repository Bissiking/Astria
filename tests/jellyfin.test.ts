import "dotenv/config";
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import { randomUUID } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import type { AddressInfo } from "node:net";
import { Pool } from "pg";
import { PrismaPg } from "@prisma/adapter-pg";
import type { LibraryItem } from "../src/modules/jellyfin/client";

// Comptes Jellyfin simulés : aucune requête vers le serveur réel, aucun
// profil réel lié, schéma de base éphémère.
let server: Server;
let db: typeof import("../src/lib/db").db;
let link: typeof import("../src/modules/jellyfin/link");
let syncWatchHistory: typeof import("../src/modules/jellyfin/watch").syncWatchHistory;
const seen = { authorization: "", embyToken: "", users: 0, items: 0, itemsUserId: "" };
const testSchema = `astria_test_${randomUUID().replace(/-/g, "")}`;
const setupPool = new Pool({ connectionString: process.env.DATABASE_URL });
let catalogFailure = false;

const remoteUsers = [
  { Id: "2b6e2614d529425e8681855ebdb1c6ba", Name: "jellyfin" },
  { Id: "42bc730149ef4e5e81d07e33add26090", Name: "Lohan hemery" },
  { Id: "83a28aa571a7471881c5c8086098b1fb", Name: "Mathéo HEMERY" },
  { Id: "debbfcc77ebc413a9fe738bfdc98fe67", Name: "Steven CHEVALLIER" },
];

before(async () => {
  server = createServer((request, response) => {
    const url = new URL(request.url ?? "/", "http://127.0.0.1");
    if (url.pathname === "/Users") {
      seen.users += 1;
      seen.authorization = String(request.headers.authorization ?? "");
      seen.embyToken = String(request.headers["x-emby-token"] ?? "");
      response.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify(remoteUsers));
      return;
    }
    if (url.pathname === "/Items") {
      if (url.searchParams.get("IncludeItemTypes")?.includes("Season")) {
        const start = Number(url.searchParams.get("StartIndex"));
        const item = start === 0 ? { Id: "film", Name: "Film", Type: "Movie", ProviderIds: { Tmdb: "99" } } : { Id: "series", Name: "Série", Type: "Series", ProviderIds: { Tmdb: "100" } };
        response.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify({
          StartIndex: start, TotalRecordCount: 2, Items: catalogFailure && start ? [] : [item],
        }));
        return;
      }
      if (url.searchParams.get("UserId") === "broken") {
        response.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify({ TotalRecordCount: 1, Items: [] }));
        return;
      }
      seen.items += 1;
      seen.itemsUserId = url.searchParams.get("UserId") ?? "";
      response.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify({
        TotalRecordCount: 1,
        Items: [{ Id: "986aa46a33f70f5b63c0ec4d9a2fd76a", Name: "Le DÉtonateur", Type: "Movie", UserData: { Played: true, PlayCount: 2, LastPlayedDate: "2024-07-23T12:26:00.0000000Z" } }],
      }));
      return;
    }
    response.writeHead(404).end();
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  process.env.JELLYFIN_URL = `http://127.0.0.1:${port}`;
  process.env.JELLYFIN_API_KEY = "fixture-key";
  process.env.RADARR_URL = "";
  process.env.RADARR_API_KEY = "";
  process.env.AION_NODE_TOKEN = "test-aion-jellyfin-node-token-123456";

  // Chaque exécution utilise un schéma éphémère : ni données ni réglages réels modifiés.
  const connection = await setupPool.connect();
  try {
    await connection.query(`CREATE SCHEMA "${testSchema}"`);
    await connection.query(`SET search_path TO "${testSchema}"`);
    const migrations = (await readdir("prisma/migrations", { withFileTypes: true }))
      .filter((entry) => entry.isDirectory()).map((entry) => entry.name).sort();
    for (const migration of migrations) await connection.query(await readFile(join("prisma/migrations", migration, "migration.sql"), "utf8"));
  } finally { connection.release(); }
  const { PrismaClient } = await import("../src/generated/prisma/client");
  (globalThis as unknown as { prisma: InstanceType<typeof PrismaClient> }).prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL, options: `-c search_path=${testSchema}` }, { schema: testSchema }) });
  ({ db } = await import("../src/lib/db"));
  link = await import("../src/modules/jellyfin/link");
  ({ syncWatchHistory } = await import("../src/modules/jellyfin/watch"));
});

test("Aion publie un index paginé et conserve l'instantané valide après un échec", async () => {
  const { POST } = await import("../src/app/api/aion/jobs/[slug]/start/route");
  const { syncJellyfinLibrary } = await import("../src/modules/jellyfin/sync");
  const { jellyfin } = await import("../src/modules/jellyfin/client");
  const { availabilityOf } = await import("../src/modules/media");
  await syncJellyfinLibrary({ readExpected: async () => ({ 1: 1 }) });
  assert.deepEqual((await jellyfin().libraryItems()).map((item) => item.Id), ["film", "series"]);
  const before = await db.jellyfinSnapshot.findUniqueOrThrow({ where: { scope: "global" } });
  catalogFailure = true;
  try {
    const url = "http://astria.test/api/aion/jobs/jellyfin-index/start";
    const params = { params: Promise.resolve({ slug: "jellyfin-index" }) };
    const response = await POST(new Request(url, { method: "POST", headers: { Authorization: `Bearer ${process.env.AION_NODE_TOKEN}` } }), params);
    assert.equal(response.status, 500);
    const { execution_id, status, code, logs } = await response.json();
    assert.equal(status, "failed");
    assert.equal(code, "JELLYFIN_INCOMPLETE");
    assert.equal(logs.at(-1).level, "error");
    assert.equal((await db.workflowTask.findUniqueOrThrow({ where: { id: execution_id } })).status, "FAILED");
    assert.deepEqual(await db.jellyfinSnapshot.findUniqueOrThrow({ where: { scope: "global" } }), before);
    assert.equal(await availabilityOf("movie", 99), "available");
  } finally { catalogFailure = false; }
});

test("les épisodes observés, le forçage et les périmètres liés restent indépendants", async () => {
  const { syncJellyfinLibrary } = await import("../src/modules/jellyfin/sync");
  const { availabilityOf, libraryState } = await import("../src/modules/media");
  const { seasonAvailability } = await import("../src/modules/media/library-state");
  const user = await db.user.create({ data: { subject: `test-${randomUUID()}`, jellyfinUserId: "linked" } });
  const request = await db.request.create({ data: {
    userId: user.id, tmdbId: 111, mediaType: "SERIES", title: "Test", scopeKey: "season:1", requestedSeasons: [1], status: "SEARCHING",
    items: { create: { seasonNumber: 1, episodeCount: 3, status: "SEARCHING" } },
  } });
  const titles: LibraryItem[] = [
    { Id: "s", Name: "Série", Type: "Series", ProviderIds: { Tmdb: "111" } },
    { Id: "s1", Name: "Saison", Type: "Season", SeriesId: "s", IndexNumber: 1 },
    { Id: "e1", Name: "Épisodes 1 et 2", Type: "Episode", SeasonId: "s1", IndexNumber: 1, IndexNumberEnd: 2 },
    { Id: "e2", Name: "Autre version", Type: "Episode", SeriesId: "s", ParentIndexNumber: 1, IndexNumber: 2 },
    { Id: "e3", Name: "Épisode virtuel", Type: "Episode", SeriesId: "s", ParentIndexNumber: 1, IndexNumber: 3, IsVirtualItem: true },
  ];
  try {
    const override = { key: "tv:111", seasonNumber: 1 };
    await db.availabilityOverride.create({ data: override });
    const synchronize = (full = false) => syncJellyfinLibrary({
      readItems: async (account) => account && full
        ? [...titles, { Id: "e3-real", Name: "Épisode 3", Type: "Episode", SeasonId: "s1", IndexNumber: 3 }]
        : titles,
      readExpected: async () => ({ 1: 3 }),
    });
    await synchronize();
    const observed = await libraryState("tv", 111, "user:linked");
    assert.deepEqual(observed.episodes, { 1: [1, 2] });
    assert.equal(seasonAvailability(observed, 1, 3).forced, true);
    assert.equal((await db.request.findUniqueOrThrow({ where: { id: request.id } })).status, "SEARCHING");
    await db.availabilityOverride.delete({ where: { key_seasonNumber: override } });
    assert.equal(await availabilityOf("tv", 111, "user:linked"), "partial");
    await synchronize(true);
    assert.equal(await availabilityOf("tv", 111, "user:linked"), "available");
    assert.equal(await availabilityOf("tv", 111), "partial");
    assert.equal((await db.request.findUniqueOrThrow({ where: { id: request.id } })).status, "AVAILABLE");
    await synchronize(true);
    assert.equal(await db.requestStatusHistory.count({ where: { requestId: request.id, toStatus: "AVAILABLE" } }), 1);
  } finally {
    await db.user.delete({ where: { id: user.id } });
  }
});

test("la simulation et le nettoyage comptent uniquement les données temporaires expirées", async () => {
  const { cleanupAionData } = await import("../src/modules/jobs/aion");
  const old = new Date(Date.now() - 31 * 86_400_000);
  const expired = await db.workflowTask.create({ data: { kind: "AION_CLEANUP", status: "DONE", createdAt: old, updatedAt: old } });
  const latest = await db.workflowTask.create({ data: { kind: "AION_CLEANUP", status: "DONE", createdAt: new Date(), updatedAt: old } });
  const uncertain = await db.workflowTask.create({ data: { kind: "SEARCH_RELEASE", status: "DONE", createdAt: old, updatedAt: old } });
  await db.setting.upsert({ where: { key: "queue.lease" }, create: { key: "queue.lease", value: "test", updatedAt: old }, update: { updatedAt: old } });
  assert.deepEqual(await cleanupAionData(true), { dryRun: true, runs: 1, leases: 1 });
  assert.ok(await db.workflowTask.findUnique({ where: { id: expired.id } }));
  assert.deepEqual(await cleanupAionData(false), { dryRun: false, runs: 1, leases: 1 });
  assert.ok(await db.workflowTask.findUnique({ where: { id: latest.id } }));
  assert.ok(await db.workflowTask.findUnique({ where: { id: uncertain.id } }));
});

after(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await setupPool.query(`DROP SCHEMA "${testSchema}" CASCADE`);
  await setupPool.end();
});

test("l'association utilise l'en-tête MediaBrowser et jamais X-Emby-Token", async () => {
  const users = await link.jellyfinUsers();
  assert.equal(users.length, remoteUsers.length);
  assert.equal(seen.authorization, 'MediaBrowser Token="fixture-key"');
  assert.equal(seen.embyToken, "");
});

test("le nom Kyros retrouve le compte Jellyfin sans identifiant à saisir", () => {
  // Correspondance directe sur le nom d'affichage Kyros.
  assert.deepEqual(link.matchJellyfinUsers(remoteUsers, { name: "Mathéo HEMERY", nickname: "Matheo" }).map((user) => user.Id), ["83a28aa571a7471881c5c8086098b1fb"]);
  // Casse, accents et espaces supplémentaires ne changent rien.
  assert.equal(link.matchJellyfinUsers(remoteUsers, { name: "  matheo   HEMÉRY " }).length, 1);
  // Le nom saisi par l'utilisateur prime sur l'identité Kyros.
  assert.deepEqual(link.matchJellyfinUsers(remoteUsers, { name: "Inconnu" }, "lohan HEMERY").map((user) => user.Id), ["42bc730149ef4e5e81d07e33add26090"]);
  // Repli sur l'identifiant Kyros si le nom d'affichage ne matche pas.
  assert.equal(link.matchJellyfinUsers([{ Id: "x", Name: "Matheo" }], { name: "Inconnu", nickname: "Matheo" }).length, 1);
  // Aucune correspondance : rien n'est attribué au hasard.
  assert.deepEqual(link.matchJellyfinUsers(remoteUsers, { name: "Personne Inconnue" }), []);
  assert.deepEqual(link.matchJellyfinUsers(remoteUsers, {}, "inexistant"), []);
});

test("une ambiguïté renvoie plusieurs comptes, jamais un choix imposé", () => {
  const ambiguous = [{ Id: "a", Name: "Matheo" }, { Id: "b", Name: "MATHEO" }];
  assert.equal(link.matchJellyfinUsers(ambiguous, { name: "Matheo" }).length, 2);
});

test("l'association automatique est persistée sans intervention d'un admin", async () => {
  const user = await db.user.create({ data: { subject: `test-${randomUUID()}`, name: "Mathéo HEMERY", nickname: "Matheo" } });
  const resolved = await link.jellyfinUserOf(user);
  assert.equal(resolved, "83a28aa571a7471881c5c8086098b1fb");
  const stored = await db.user.findUniqueOrThrow({ where: { id: user.id } });
  assert.equal(stored.jellyfinUserId, resolved);
  // Déjà lié : aucun appel réseau supplémentaire.
  const calls = seen.users;
  assert.equal(await link.jellyfinUserOf(stored), resolved);
  assert.equal(seen.users, calls);
  await db.user.delete({ where: { id: user.id } });
});

test("sans correspondance unique, aucun compte n'est lié", async () => {
  const user = await db.user.create({ data: { subject: `test-${randomUUID()}`, name: "Personne Inconnue" } });
  assert.equal(await link.jellyfinUserOf(user), null);
  assert.equal((await db.user.findUniqueOrThrow({ where: { id: user.id } })).jellyfinUserId, null);
  await db.user.delete({ where: { id: user.id } });
});

test("un compte Jellyfin déjà relié à un autre profil est refusé", async () => {
  const first = await db.user.create({ data: { subject: `test-${randomUUID()}`, jellyfinUserId: "83a28aa571a7471881c5c8086098b1fb" } });
  const second = await db.user.create({ data: { subject: `test-${randomUUID()}` } });
  await assert.rejects(link.linkJellyfinUser(second.id, { Id: "83a28aa571a7471881c5c8086098b1fb", Name: "Mathéo HEMERY" }), (error: { status?: number }) => {
    assert.equal(error.status, 400);
    return true;
  });
  assert.equal((await db.user.findUniqueOrThrow({ where: { id: second.id } })).jellyfinUserId, null);
  await db.user.deleteMany({ where: { id: { in: [first.id, second.id] } } });
});

test("la synchronisation n'interroge que le compte résolu de l'utilisateur", async () => {
  const user = await db.user.create({ data: { subject: `test-${randomUUID()}`, name: "Mathéo HEMERY" } });
  await syncWatchHistory(user.id);
  assert.equal(seen.itemsUserId, "83a28aa571a7471881c5c8086098b1fb");
  const watched = await db.watchedItem.findMany({ where: { userId: user.id } });
  assert.equal(watched.length, 1);
  assert.equal(watched[0].title, "Le DÉtonateur");
  assert.equal(watched[0].playCount, 2);
  assert.ok(watched[0].lastPlayedAt, "la date de lecture Jellyfin doit être parsée");
  await db.user.delete({ where: { id: user.id } });
});

test("Aion isole les échecs de lecture et lie les titres à l’index du compte", async () => {
  const { POST } = await import("../src/app/api/aion/jobs/[slug]/start/route");
  const { watchSummary } = await import("../src/modules/jellyfin/watch-summary");
  const run = () => POST(new Request("http://astria.test/api/aion/jobs/jellyfin-watch/start", {
    method: "POST", headers: { Authorization: `Bearer ${process.env.AION_NODE_TOKEN}` },
  }), { params: Promise.resolve({ slug: "jellyfin-watch" }) });
  const [good, broken, inactive] = await Promise.all(["good", "broken", "inactive"].map((id) =>
    db.user.create({ data: { subject: id, jellyfinUserId: id, isActive: id !== "inactive" } })));
  await db.watchedItem.create({ data: { userId: broken.id, title: "Conservé", kind: "Movie", jellyfinItemId: "old" } });
  const response = await run();
  assert.equal(response.status, 500);
  assert.equal((await response.json()).code, "WATCH_INCOMPLETE");
  assert.equal(await db.watchedItem.count({ where: { userId: inactive.id } }), 0);
  assert.equal(await db.watchedItem.count({ where: { userId: broken.id, title: "Conservé" } }), 1);
  assert.equal((await watchSummary(good.id, "good")).recent[0].href, null);
  await db.jellyfinSnapshot.create({ data: { scope: "user:good", syncedAt: new Date(), titles: { create: [
    { key: "movie:42", jellyfinIds: ["986aa46a33f70f5b63c0ec4d9a2fd76a"], episodes: {}, expected: {} },
    { key: "tv:88", jellyfinIds: ["parent"], episodes: {}, expected: {} },
  ] } } });
  await db.watchedItem.create({ data: { userId: good.id, title: "Épisode", kind: "Episode", seriesId: "parent", jellyfinItemId: "episode" } });
  const summary = await watchSummary(good.id, "good");
  assert.deepEqual(summary.recent.map((item) => item.href), ["/media/movie/42", "/media/tv/88"]);
  assert.equal(summary.series, 1);
  await db.user.delete({ where: { id: broken.id } });
  assert.equal((await (await run()).json()).skipped, 1);
  await db.user.update({ where: { id: good.id }, data: { watchSyncedAt: null } });
  assert.equal((await (await run()).json()).synced, 1);
});
