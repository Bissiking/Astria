import "dotenv/config";
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { Pool } from "pg";
import { PrismaPg } from "@prisma/adapter-pg";
import { parsePlaybackDate } from "../src/modules/wrapped/time";

const schema = "astria_test_" + randomUUID().replaceAll("-", "");
const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const owner = "a".repeat(32), other = "b".repeat(32);
const movie = "1".repeat(32), episode = "2".repeat(32), series = "3".repeat(32);
const plugin = "5c534381-91a3-43cb-907a-35aa02eb9d2c";
const realFetch = global.fetch;
let version = "19.0.0.0", failPage = false, missing = false, wrongOwner = false;
let db: typeof import("../src/lib/db").db;
let run: typeof import("../src/modules/jobs/aion").executeAionJob;
// Node 22.13+ fournit SQLite. Le projet garde ses types Node 20 pour le serveur.
type SQLite = {
  exec(sql: string): void; close(): void;
  prepare(sql: string): { all(): Record<string, string | number>[] };
};
let sqlite: SQLite;

before(async () => {
  const sqliteModule = "node:sqlite";
  const { DatabaseSync } = await import(sqliteModule);
  sqlite = new DatabaseSync(":memory:");
  sqlite.exec(`CREATE TABLE PlaybackActivity(DateCreated DATETIME NOT NULL, UserId TEXT, ItemId TEXT, ItemType TEXT, ItemName TEXT, PlayDuration INT);
    INSERT INTO PlaybackActivity VALUES
    ('2026-01-01 00:01:00.1234567','${owner}','${movie}','Movie','Film',60),
    ('2026-01-01 00:01:00.1234567','${owner}','${movie}','Movie','Film',60),
    ('2026-07-01 22:15:00','${owner}','${episode}','Episode','Pilote',120),
    ('2026-07-01 22:15:00','${other}','${episode}','Episode','Privé',360),
    ('2026-07-02 12:00:00','${owner}','${movie}','Audio','Audio',10)`);
  const connection = await pool.connect();
  try {
    await connection.query(`CREATE SCHEMA "${schema}"`);
    await connection.query(`SET search_path TO "${schema}"`);
    for (const dir of (await readdir("prisma/migrations", { withFileTypes: true })).filter((d) => d.isDirectory()).map((d) => d.name).sort()) {
      await connection.query(await readFile(`prisma/migrations/${dir}/migration.sql`, "utf8"));
    }
  } finally { connection.release(); }
  const { PrismaClient } = await import("../src/generated/prisma/client");
  (globalThis as unknown as { prisma: InstanceType<typeof PrismaClient> }).prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL, options: `-c search_path=${schema}` }, { schema }),
  });
  process.env.JELLYFIN_URL = "http://fixture.invalid";
  process.env.JELLYFIN_API_KEY = "fixture";
  process.env.AION_NODE_TOKEN = "x".repeat(36);
  global.fetch = async (input, init) => {
    const url = new URL(String(input));
    assert.equal(url.host, "fixture.invalid");
    assert.equal(init?.redirect, "error");
    if (url.pathname === "/Plugins") return Response.json([{ Id: plugin, Version: version, Status: "Active" }]);
    if (url.pathname === "/Items") {
      assert.equal(init?.method, "GET");
      assert.equal(url.searchParams.get("EnableUserData"), "false");
      const ids = url.searchParams.get("Ids")!.split(",");
      return Response.json({ Items: missing ? [] : [
        { Id: movie, Type: "Movie", Genres: ["Drame"] },
        { Id: episode, Type: "Episode", SeriesId: series, IndexNumber: 1, ParentIndexNumber: 2, ProviderIds: { Tmdb: "111" } },
        { Id: series, Name: "Série", Type: "Series", ProviderIds: { Tmdb: "112" }, Genres: ["Drame"] },
      ].filter((item) => ids.includes(item.Id)) });
    }
    assert.equal(url.pathname, "/user_usage_stats/submit_custom_query");
    assert.equal(init?.method, "POST");
    const { CustomQueryString: sql, ReplaceUserId } = JSON.parse(String(init.body));
    assert.equal(ReplaceUserId, false);
    assert.match(sql, /^SELECT /);
    assert.doesNotMatch(sql, /;|DeviceName|ClientName/);
    if (failPage && /rowid > [1-9]\d* AND rowid </.test(sql)) return Response.json({ message: "Error Running Query", colums: [], results: [] });
    const data = sqlite.prepare(sql).all();
    if (wrongOwner && data[0]?.owner) data[0].owner = other;
    return Response.json({ colums: Object.keys(data[0] ?? {}), results: data.map((r) => Object.values(r).map(String)),
      message: data.length ? "" : "Query executed, no data returned.</br>Number of rows effected : 0" });
  };
  ({ db } = await import("../src/lib/db"));
  ({ executeAionJob: run } = await import("../src/modules/jobs/aion"));
  await db.user.create({ data: { id: "alice", subject: "alice", jellyfinUserId: owner } });
  await db.user.create({ data: { id: "bob", subject: "bob", jellyfinUserId: other, isActive: false } });
  await db.jellyfinSnapshot.create({ data: { scope: "user:" + owner, syncedAt: new Date(), titles: { create: {
    key: "movie:42", jellyfinIds: [movie], episodes: {}, expected: {},
  } } } });
});

after(async () => {
  global.fetch = realFetch;
  sqlite?.close();
  await db?.$disconnect();
  await pool.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
  await pool.end();
});

test("v19 obligatoire, aucune donnée d’un autre compte, aucune écriture après une réponse incohérente", async () => {
  version = "20.0.0.0";
  assert.equal((await run("AION_PLAYBACK")).status, "failed");
  version = "19.0.0.0";
  wrongOwner = true;
  assert.equal((await run("AION_PLAYBACK")).status, "failed");
  wrongOwner = false;
  assert.equal(await db.playbackCursor.count(), 0);
  assert.equal(await db.playbackSession.count(), 0);
});

test("import initial, doublons, isolation et année civile avec changement de fuseau", async () => {
  const { POST } = await import("../src/app/api/aion/jobs/[slug]/start/route");
  const url = "https://astria.test/api/aion/jobs/jellyfin-playback-sync/start";
  const params = { params: Promise.resolve({ slug: "jellyfin-playback-sync" }) };
  assert.equal((await POST(new Request(url), params)).status, 401);
  const response = await POST(new Request(url, { method: "POST", headers: { authorization: "Bearer " + process.env.AION_NODE_TOKEN } }), params);
  const result = await response.json();
  assert.equal(result.imported, 2, JSON.stringify(result));
  assert.doesNotMatch(JSON.stringify(result), /Film|Pilote|alice|Privé/);
  const rows = await db.playbackSession.findMany({ orderBy: { sourceDate: "asc" } });
  assert.equal(rows.length, 2);
  assert.ok(rows.every((r) => r.userId === "alice" && r.jellyfinUserId === owner));
  assert.equal(rows[0].tmdbId, 42);
  assert.equal(rows[0].startedAt?.toISOString(), "2025-12-31T23:01:00.123Z");
  assert.deepEqual([rows[1].tmdbId, rows[1].seriesTmdbId, rows[1].seasonNumber, rows[1].episodeNumber], [111, 112, 2, 1]);
  const { summarizeYear } = await import("../src/modules/wrapped/annual");
  const stats = summarizeYear(rows, 2026);
  assert.deepEqual([stats.seconds, stats.sessions, stats.distinctMovies, stats.distinctEpisodes, stats.activeDays], [180, 2, 1, 1, 2]);
  assert.equal(stats.topSeries[0].name, "Série");
  assert.equal(stats.genres[0].seconds, 180);
  assert.equal(stats.months[6].seconds, 120);
  assert.equal(stats.hours[22].sessions, 1);
  assert.equal(stats.busiestDay?.id, "2026-07-01");
  assert.equal(summarizeYear(rows, 2026, "UTC").seconds, 120);
  assert.equal(summarizeYear(rows, 2025, "UTC").seconds, 60);
  assert.equal(parsePlaybackDate("2026-10-25 02:15:00"), null);
  assert.equal(parsePlaybackDate("2026-03-29 02:15:00"), null);
  assert.equal(parsePlaybackDate("2026-07-01 22:15:00")?.toISOString(), "2026-07-01T20:15:00.000Z");
  assert.equal(summarizeYear([{ ...rows[0], durationSeconds: 0 }], 2026).sessions, 0);
});

test("mise à jour des durées, métadonnées conservées après disparition et rattrapage de lignes tardives", async () => {
  missing = true;
  sqlite.exec(`UPDATE PlaybackActivity SET PlayDuration=150 WHERE ItemType='Episode';
    INSERT INTO PlaybackActivity VALUES ('2025-01-01 00:00:00','${owner}','${movie}','Movie','Film',20)`);
  await db.playbackCursor.updateMany({ data: { syncedAt: new Date("2026-06-30T00:00:00Z") } });
  assert.equal((await run("AION_PLAYBACK")).status, "success");
  const row = await db.playbackSession.findFirstOrThrow({ where: { kind: "Episode" } });
  assert.equal(row.durationSeconds, 150);
  assert.equal(row.seriesName, "Série");
  assert.deepEqual(row.genres, ["Drame"]);
  assert.equal(await db.playbackSession.count(), 3);
  assert.equal((await run("AION_PLAYBACK")).status, "success");
  assert.equal(await db.playbackSession.count(), 3);
});

test("interruption en page 2 puis reprise, réassociation et suppression en cascade", async () => {
  sqlite.exec(`WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM n WHERE i < 505)
    INSERT INTO PlaybackActivity SELECT datetime('2026-08-01','+'||i||' seconds'),'${owner}','${movie}','Movie','Film',5 FROM n`);
  await db.playbackCursor.updateMany({ data: { reconciledAt: new Date(0) } });
  const cursor = await db.playbackCursor.findFirstOrThrow();
  failPage = true;
  assert.equal((await run("AION_PLAYBACK")).status, "failed");
  assert.deepEqual(await db.playbackCursor.findFirstOrThrow(), cursor);
  failPage = false;
  assert.equal((await run("AION_PLAYBACK")).status, "success");
  assert.equal(await db.playbackSession.count(), 508);
  await db.user.update({ where: { id: "alice" }, data: { jellyfinUserId: null } });
  assert.equal(await db.playbackSession.count(), 0);
  assert.equal(await db.playbackCursor.count(), 0);
  await db.user.update({ where: { id: "bob" }, data: { isActive: true } });
  assert.equal((await run("AION_PLAYBACK")).status, "success");
  assert.equal(await db.playbackSession.count(), 1);
  await db.user.delete({ where: { id: "bob" } });
  assert.equal(await db.playbackSession.count(), 0);
  assert.equal(await db.playbackCursor.count(), 0);
});

test("Aion programme uniquement le job Wrapped du nœud sélectionné et évite les écritures inutiles", async () => {
  const { schedulePlayback } = await import("../src/modules/wrapped/schedule");
  const savedFetch = global.fetch;
  const job = {
    id: 7, module_id: 8, slug: "jellyfin-playback-sync", endpoint: "/api/aion/jobs/jellyfin-playback-sync/start",
    enabled: true, supports_schedule: true, schedule_type: null, cron_expression: null, next_run_at: null,
  };
  const next = "2026-12-25T18:30:00Z";
  let writes = 0;
  try {
    global.fetch = async (input, init) => {
      const url = new URL(String(input));
      if (init?.method === "GET") return Response.json([{ ...job, id: 3, module_id: 10 }, job]);
      assert.equal(url.pathname, "/api/v1/jobs/7/schedule");
      const data = JSON.parse(String(init?.body));
      assert.equal(data.cron_expression, "30 * * * *");
      writes++;
      Object.assign(job, data, { next_run_at: next });
      return Response.json(job);
    };
    await assert.rejects(schedulePlayback("https://aion.test", "9", "test"), /SYNC_REQUIRED/);
    for (let i = 0; i < 2; i++) assert.equal(await schedulePlayback("https://aion.test", "8", "test"), next);
    assert.equal(writes, 1);
  } finally { global.fetch = savedFetch; }
});

test("une ligne corrompue ne masque pas une séance valide de média supprimé", async () => {
  await db.user.create({ data: { id: "c", subject: "c", jellyfinUserId: "c".repeat(32) } });
  sqlite.exec(`INSERT INTO PlaybackActivity VALUES
    ('2026-03-01 19:45:00','${"c".repeat(32)}','${movie}','Movie','Durée incorrecte',-1),
    ('2026-10-25 02:15:00','${"c".repeat(32)}','${episode}','Episode','Exemple - s02e03 - Pilote',250)`);
  const result = await run("AION_PLAYBACK");
  assert.equal(result.status, "failed");
  if (result.status !== "failed") return;
  assert.equal(result.code, "PLAYBACK_INVALID_ROWS");
  const rows = await db.playbackSession.findMany({ where: { userId: "c" } });
  assert.equal(rows.length, 1);
  assert.equal(rows[0].startedAt, null);
  assert.deepEqual([rows[0].seriesName, rows[0].seasonNumber, rows[0].episodeNumber], ["Exemple", 2, 3]);
  const { summarizeYear } = await import("../src/modules/wrapped/annual");
  assert.equal(summarizeYear(rows, 2026).hours[2].seconds, 250);
  assert.equal(summarizeYear(rows, 2026, "UTC").sessions, 0);
  assert.equal(await db.playbackCursor.count({ where: { userId: "c" } }), 0);
});
