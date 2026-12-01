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

// Comptes Jellyfin simulés : aucune requête vers le serveur réel, aucun
// profil réel lié, schéma de base éphémère.
let server: Server;
let db: typeof import("../src/lib/db").db;
let link: typeof import("../src/modules/jellyfin/link");
let syncWatchHistory: typeof import("../src/modules/jellyfin/watch").syncWatchHistory;
const seen = { authorization: "", embyToken: "", users: 0, items: 0, itemsUserId: "" };
const testSchema = `astria_test_${randomUUID().replace(/-/g, "")}`;
const setupPool = new Pool({ connectionString: process.env.DATABASE_URL });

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
