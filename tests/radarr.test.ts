import "dotenv/config";
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { Pool } from "pg";
import { PrismaPg } from "@prisma/adapter-pg";
import { nextJellyfinAvailability } from "../src/lib/jellyfin-schedule";

const schema = `astria_test_${randomUUID().replace(/-/g, "")}`;
const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const originalFetch = global.fetch;
const queuePages: string[] = [];
let db: typeof import("../src/lib/db").db;
let imported = false;
let incomplete = false;
let beforeMovieResponse: (() => Promise<void>) | undefined;
const nodeToken = "test-aion-radarr-node-token-123456";

before(async () => {
  const connection = await pool.connect();
  try {
    await connection.query(`CREATE SCHEMA "${schema}"`);
    await connection.query(`SET search_path TO "${schema}"`);
    for (const migration of (await readdir("prisma/migrations", { withFileTypes: true })).filter((entry) => entry.isDirectory()).map((entry) => entry.name).sort()) {
      await connection.query(await readFile(`prisma/migrations/${migration}/migration.sql`, "utf8"));
    }
  } finally { connection.release(); }

  const { PrismaClient } = await import("../src/generated/prisma/client");
  (globalThis as unknown as { prisma: InstanceType<typeof PrismaClient> }).prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL, options: `-c search_path=${schema}` }, { schema }),
  });
  process.env.RADARR_URL = "http://radarr.test";
  process.env.RADARR_API_KEY = "test-key";
  process.env.JELLYFIN_URL = "";
  process.env.JELLYFIN_API_KEY = "";
  process.env.AION_NODE_TOKEN = nodeToken;

  global.fetch = async (input, init) => {
    const url = new URL(String(input));
    assert.equal(url.origin, "http://radarr.test");
    assert.equal(init?.method ?? "GET", "GET");
    assert.equal(new Headers(init?.headers).get("x-api-key"), "test-key");
    if (url.pathname === "/api/v3/movie") await beforeMovieResponse?.();
    if (url.pathname === "/api/v3/movie") return Response.json([
      { id: 1, tmdbId: 101, hasFile: imported, movieFile: imported ? { id: 9, dateAdded: "2026-03-27T06:00:00Z" } : null },
      { id: 2, tmdbId: 102, hasFile: false, isAvailable: true },
      { id: 3, tmdbId: 103, hasFile: true, movieFileId: 10 },
    ]);
    if (url.pathname === "/api/v3/queue") {
      assert.equal(url.searchParams.get("sortKey"), "added");
      const page = url.searchParams.get("page")!;
      queuePages.push(page);
      const records = page === "1" ? [{ id: 102, movieId: 2, status: "paused" }] :
        incomplete ? [] : [{ id: 101, movieId: 1, status: "downloading" }];
      return Response.json({ page: Number(page), totalRecords: 2, records });
    }
    throw new Error("Appel Radarr inattendu");
  };
  ({ db } = await import("../src/lib/db"));
});

after(async () => {
  global.fetch = originalFetch;
  await db?.$disconnect();
  await pool.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
  await pool.end();
});

test("le créneau respecte la coupure de 6 h 45 et le changement d’heure à Paris", () => {
  const date = (value: string) => new Date(value);
  // Vendredi 27 mars en heure d'hiver, lundi 30 mars en heure d'été.
  assert.equal(nextJellyfinAvailability(date("2026-03-27T05:44:59Z"), date("2026-03-27T05:50:00Z")).toISOString(), "2026-03-27T06:00:00.000Z");
  assert.equal(nextJellyfinAvailability(date("2026-03-27T05:45:01Z"), date("2026-03-27T05:50:00Z")).toISOString(), "2026-03-30T05:00:00.000Z");
  assert.equal(nextJellyfinAvailability(date("2026-03-27T06:00:00Z"), date("2026-03-30T05:01:00Z")).toISOString(), "2026-04-01T05:00:00.000Z");
});

test("Aion lit toutes les pages et croise téléchargement, import et index Jellyfin", async () => {
  const { POST } = await import("../src/app/api/aion/jobs/[slug]/start/route");
  const { GET: manifest } = await import("../src/app/api/aion/manifest/route");
  const { GET: listJobs } = await import("../src/app/api/aion/jobs/route");
  const { movieProgressById } = await import("../src/modules/media/movie-progress");
  const { availabilityOf } = await import("../src/modules/media");
  const headers = { Authorization: `Bearer ${nodeToken}` };
  assert.equal(manifest(new Request("http://astria.test/api/aion/manifest")).status, 401);
  assert.equal((await manifest(new Request("http://astria.test/api/aion/manifest", { headers })).json()).aion_api_version, "1.0");
  const { jobs } = await listJobs(new Request("http://astria.test/api/aion/jobs", { headers })).json();
  assert.equal(jobs.find((job: { slug: string }) => job.slug === "jellyfin-index").enabled, false);
  const radarr = jobs.find((job: { slug: string }) => job.slug === "radarr-movies");
  assert.equal(radarr.endpoint, "/api/aion/jobs/radarr-movies/start");
  assert.equal(radarr.supports_schedule, true);
  assert.equal(jobs.find((job: { slug: string }) => job.slug === "cleanup-preview").supports_schedule, false);

  const start = (authorized = true) => POST(new Request(`http://astria.test${radarr.endpoint}`, { method: "POST", headers: authorized ? headers : {} }), {
    params: Promise.resolve({ slug: radarr.slug }),
  });
  assert.equal((await start(false)).status, 401);
  assert.equal(await db.workflowTask.count({ where: { kind: "AION_RADARR" } }), 0);

  const run = async (result = start()) => {
    const response = await result;
    const { execution_id, status, exit_code, message, logs, ...details } = await response.json();
    assert.equal(response.status, status === "success" ? 200 : 500);
    assert.equal(exit_code, status === "success" ? 0 : 1);
    assert.equal(logs.length, 2);
    const task = await db.workflowTask.findUniqueOrThrow({ where: { id: execution_id } });
    assert.equal(task.status, status === "success" ? "DONE" : "FAILED");
    if (status === "failed") assert.equal(task.lastError, message);
    return { status, ...details };
  };
  const tracked = () => movieProgressById([101, 102, 103], "global", undefined, new Date("2026-03-27T09:00:00Z"));
  const release = Promise.withResolvers<void>();
  const started = Promise.withResolvers<void>();
  beforeMovieResponse = () => { started.resolve(); return release.promise; };
  const running = start();
  await Promise.race([started.promise, running.then(() => assert.fail("Radarr n’a pas été appelé."))]);
  try {
    assert.equal((await start()).status, 409);
  } finally {
    beforeMovieResponse = undefined;
    release.resolve();
  }
  const first = await run(running);
  assert.deepEqual(first, { status: "success", titles: 3, imported: 1, downloading: 1, missing: 1 });
  assert.deepEqual(queuePages, ["1", "2"]);
  assert.deepEqual((await tracked()).get(101), { kind: "downloading" });
  assert.equal((await tracked()).has(102), false, "une diffusion sortie ou une file en pause ne vaut pas téléchargement");
  assert.deepEqual((await tracked()).get(103), { kind: "waiting-index" });
  const firstImport = await db.radarrMovieObservation.findUniqueOrThrow({ where: { tmdbId: 103 } });

  await db.jellyfinSnapshot.create({ data: { scope: "global", syncedAt: new Date("2026-03-27T08:00:00Z") } });
  assert.equal(await availabilityOf("movie", 102), "missing");
  imported = true;
  const second = await run();
  assert.deepEqual(second, { status: "success", titles: 3, imported: 2, downloading: 0, missing: 1 });
  assert.deepEqual((await tracked()).get(101), { kind: "scheduled", expectedAt: "2026-03-30T05:00:00.000Z" });
  assert.deepEqual(await db.radarrMovieObservation.findUnique({ where: { tmdbId: 103 } }), firstImport);
  assert.deepEqual((await movieProgressById([101], "global", undefined, new Date("2026-03-30T05:05:00Z"))).get(101), { kind: "waiting-index" });

  incomplete = true;
  assert.deepEqual(await run(), { status: "failed", code: "RADARR_QUEUE_INCOMPLETE" });
  assert.equal((await tracked()).get(101)?.kind, "scheduled");

  await db.jellyfinTitle.create({ data: { scope: "global", key: "movie:101", jellyfinIds: ["test-film"], expected: {}, episodes: {} } });
  assert.equal(await availabilityOf("movie", 101), "available");
  assert.equal((await tracked()).has(101), false);
  await db.jellyfinSnapshot.create({ data: { scope: "user:linked", syncedAt: new Date("2026-03-27T08:00:00Z") } });
  assert.equal((await movieProgressById([101], "user:linked", undefined, new Date("2026-03-27T09:00:00Z"))).has(101), false);
});

