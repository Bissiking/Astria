import { after, afterEach, before, beforeEach, mock, test } from "node:test";
import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import { env, integrationConfigured } from "../src/lib/env";

// Client qBittorrent testé contre un serveur local simulé : aucune écriture
// vers un client réel, aucun accès réseau sortant.
let server: Server;
let qbittorrentVersion: typeof import("../src/modules/qbittorrent/client").qbittorrentVersion;
let qbittorrentStatus: typeof import("../src/modules/qbittorrent/client").qbittorrentStatus;
const hits = { login: 0, version: 0, transfer: 0, torrents: 0 };
const apiKey = "qbt_ABCDEFGHIJKLMNOPQRSTUVWXYZ12";
let origin: string;
let now = Date.now();
let loginAccepted = true;
let loginStatus: 200 | 204 = 200;
let cookieName = "SID";
let cookieMaxAge: number | undefined;
let cookieMode: "valid" | "missing" | "empty" = "valid";
let currentCookie: string | undefined;
let refreshCookie = false;
let expiredStatus = 403;
let refusedReads = 0;

before(async () => {
  server = createServer((request, response) => {
    const path = new URL(request.url ?? "/", "http://127.0.0.1").pathname;
    if (path === "/api/v2/auth/login" && request.method === "POST") {
      hits.login += 1;
      let body = "";
      request.on("data", (chunk) => { body += chunk; });
      request.on("end", () => {
        const params = new URLSearchParams(body);
        const valid = loginAccepted && request.headers.referer === origin && !request.headers.authorization
          && params.get("username") === "astria" && params.get("password") === "secret";
        if (!valid) { response.writeHead(200, { "Content-Type": "text/plain" }).end("Fails."); return; }
        currentCookie = `${cookieName}=${randomUUID()}+/=`;
        const cookies = ["theme=dark; Expires=Wed, 21 Oct 2037 07:28:00 GMT; Path=/"];
        if (cookieMode === "empty") cookies.push(`${cookieName}=; Path=/`);
        if (cookieMode === "valid") {
          const expiry = cookieMaxAge === undefined ? "" : `; Max-Age=${cookieMaxAge}`;
          cookies.push(`${currentCookie}; Path=/; HttpOnly${expiry}`);
        }
        response.writeHead(loginStatus, { "Set-Cookie": cookies }).end(loginStatus === 200 ? "Ok." : undefined);
      });
      return;
    }
    if (request.method !== "GET") { response.writeHead(405).end(); return; }
    const authorized = request.headers.authorization !== undefined
      ? request.headers.authorization === `Bearer ${apiKey}` && !request.headers.cookie
      : currentCookie !== undefined && request.headers.cookie === currentCookie && request.headers.referer === origin;
    if (!authorized) { refusedReads += 1; response.writeHead(expiredStatus).end(); return; }
    if (path === "/api/v2/app/version") {
      hits.version += 1;
      if (refreshCookie) {
        currentCookie = `${cookieName}=${randomUUID()}`;
        response.setHeader("Set-Cookie", `${currentCookie}; Path=/; Max-Age=120; HttpOnly`);
        refreshCookie = false;
      }
      response.writeHead(200, { "Content-Type": "text/plain" }).end("v5.0.0");
      return;
    }
    if (path === "/api/v2/transfer/info") {
      hits.transfer += 1;
      response.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify({
        connection_status: "connected", dl_info_speed: 2_000_000, up_info_speed: 150_000,
        free_space_on_disk: 500_000_000_000, global_ratio: 1.25, alltime_dl: 9_000_000_000, alltime_up: 3_000_000_000,
      }));
      return;
    }
    if (path === "/api/v2/torrents/info") {
      hits.torrents += 1;
      response.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify([
        { state: "downloading", progress: 0.5, size: 100, downloaded: 50, uploaded: 10 },
        { state: "error", progress: 1, size: 300, downloaded: 300, uploaded: 90 },
      ]));
      return;
    }
    response.writeHead(404).end();
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  origin = `http://127.0.0.1:${port}`;
  process.env.DATABASE_URL = "postgresql://test:test@localhost:5432/test";
  process.env.AUTH_SECRET = "test-fixture-secret";
  process.env.QBITTORRENT_API_KEY = "";
  ({ qbittorrentVersion, qbittorrentStatus } = await import("../src/modules/qbittorrent/client"));
});

after(() => new Promise<void>((resolve) => server.close(() => resolve())));

beforeEach(() => {
  Object.assign(env(), {
    QBITTORRENT_URL: origin,
    QBITTORRENT_API_KEY: "",
    QBITTORRENT_USERNAME: "astria",
    QBITTORRENT_PASSWORD: "secret",
  });
  Object.assign(hits, { login: 0, version: 0, transfer: 0, torrents: 0 });
  loginAccepted = true;
  loginStatus = 200;
  cookieName = "SID";
  cookieMaxAge = undefined;
  cookieMode = "valid";
  currentCookie = undefined;
  refreshCookie = false;
  expiredStatus = 403;
  refusedReads = 0;
  // Avance au-delà de la durée de conservation de la session du test précédent.
  now += 11 * 60_000;
  mock.method(Date, "now", () => now);
});

afterEach(() => mock.restoreAll());

test("le test de connexion passe par l'authentification formulaire et le cookie SID", async () => {
  assert.equal(await qbittorrentVersion(), "v5.0.0");
  assert.equal(hits.login, 1);
  assert.equal(hits.version, 1);
  // La session est réutilisée : aucun second appel d'authentification.
  await qbittorrentVersion();
  assert.equal(hits.login, 1);
});

test("l'état agrège la progression globale sans exposer le détail des torrents", async () => {
  const status = await qbittorrentStatus();
  assert.equal(hits.login, 1);
  assert.equal(status.connection, "connected");
  assert.equal(status.torrents, 2);
  // (0,5 × 100 + 1 × 300) / 400 = 0,875
  assert.equal(status.progress, 0.875);
  assert.equal(status.errors, 1);
  assert.equal(status.downSpeed, 2_000_000);
  assert.equal(status.upSpeed, 150_000);
  assert.equal(status.downloaded, 9_000_000_000);
  assert.equal(status.uploaded, 3_000_000_000);
  assert.equal(status.freeSpace, 500_000_000_000);
  assert.equal(status.ratio, 1.25);
  assert.equal(Object.keys(status).some((key) => key.includes("name") || key.includes("hash")), false);
});

test("HTTP 204 accepte QBT_SID avec le port WebUI d’origine", async () => {
  loginStatus = 204;
  cookieName = "QBT_SID_8113";
  assert.equal(await qbittorrentVersion(), "v5.0.0");
  assert.equal(hits.login, 1);
  assert.equal(refusedReads, 0);
});

test("HTTP 204 exige un cookie de session non vide et non expiré", async () => {
  loginStatus = 204;
  for (const mode of ["missing", "empty", "valid"] as const) {
    cookieMode = mode;
    cookieMaxAge = 0;
    await assert.rejects(qbittorrentVersion(), { status: 502, message: /aucun cookie de session valide/ });
  }
  assert.equal(hits.version, 0);
  assert.equal(refusedReads, 0);
});

test("la clé Bearer est prioritaire et autorise les trois lectures", async () => {
  env().QBITTORRENT_API_KEY = apiKey;
  assert.equal(await qbittorrentVersion(), "v5.0.0");
  env().QBITTORRENT_USERNAME = "";
  env().QBITTORRENT_PASSWORD = "";
  assert.equal(integrationConfigured("qbittorrent"), true);
  assert.equal((await qbittorrentStatus()).torrents, 2);
  assert.deepEqual(hits, { login: 0, version: 1, transfer: 1, torrents: 1 });
});

test("une clé API refusée ne déclenche aucun repli sur le formulaire", async () => {
  env().QBITTORRENT_API_KEY = "qbt_ZYXWVUTSRQPONMLKJIHGFEDCBA12";
  await assert.rejects(qbittorrentVersion(), { status: 502, message: /Clé API qBittorrent refusée/ });
  assert.equal(hits.login, 0);
  assert.equal(refusedReads, 1);
});

test("les identifiants WebUI invalides produisent une erreur de service", async () => {
  loginAccepted = false;
  await assert.rejects(qbittorrentVersion(), { code: "UPSTREAM", status: 502, message: /Vérifiez les identifiants WebUI/ });
  assert.equal(hits.login, 1);
  assert.equal(refusedReads, 0);
});

test("une session révoquée est renouvelée une fois sur HTTP 401 ou 403", async () => {
  await qbittorrentVersion();
  for (const status of [401, 403]) {
    expiredStatus = status;
    currentCookie = undefined;
    assert.equal((await qbittorrentStatus()).torrents, 2);
  }
  assert.equal(hits.login, 3);
  assert.equal(refusedReads, 4);
});

test("le renouvellement du cookie est pris en compte jusqu’à son expiration", async () => {
  cookieMaxAge = 30;
  refreshCookie = true;
  await qbittorrentVersion();
  now += 60_000;
  await qbittorrentVersion();
  assert.equal(hits.login, 1);
  now += 61_000;
  await qbittorrentVersion();
  assert.equal(hits.login, 2);
  assert.equal(refusedReads, 0);
});

test("une WebAPI inaccessible est signalée sans exposer les détails réseau", async ({ mock }) => {
  mock.method(globalThis, "fetch", async () => { throw new TypeError("fixture réseau"); });
  await assert.rejects(qbittorrentVersion(), { status: 502, message: "qBittorrent injoignable" });
});
