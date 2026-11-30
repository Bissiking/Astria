import "dotenv/config";
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";

// Client qBittorrent testé contre un serveur local simulé : aucune écriture
// vers un client réel, aucun accès réseau sortant.
let server: Server;
let qbittorrentVersion: typeof import("../src/modules/qbittorrent/client").qbittorrentVersion;
let qbittorrentStatus: typeof import("../src/modules/qbittorrent/client").qbittorrentStatus;
const hits = { login: 0, version: 0, transfer: 0, torrents: 0 };
let loginAccepted = true;
let expireNextRequest = false;

before(async () => {
  server = createServer((request, response) => {
    const path = new URL(request.url ?? "/", "http://127.0.0.1").pathname;
    if (path === "/api/v2/auth/login") {
      hits.login += 1;
      let body = "";
      request.on("data", (chunk) => { body += chunk; });
      request.on("end", () => {
        const params = new URLSearchParams(body);
        const valid = loginAccepted && params.get("username") === "astria" && params.get("password") === "secret";
        if (!valid) { response.writeHead(200, { "Content-Type": "text/plain" }).end("Fails."); return; }
        response.writeHead(200, { "Content-Type": "text/plain", "Set-Cookie": `SID=${randomUUID()}; Path=/; HttpOnly` }).end("Ok.");
      });
      return;
    }
    if (expireNextRequest) {
      expireNextRequest = false;
      response.writeHead(403).end();
      return;
    }
    if (!/^SID=/.test(request.headers.cookie ?? "")) { response.writeHead(403).end(); return; }
    if (path === "/api/v2/app/version") {
      hits.version += 1;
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
  process.env.QBITTORRENT_URL = `http://127.0.0.1:${port}`;
  process.env.QBITTORRENT_USERNAME = "astria";
  process.env.QBITTORRENT_PASSWORD = "secret";
  ({ qbittorrentVersion, qbittorrentStatus } = await import("../src/modules/qbittorrent/client"));
});

after(() => new Promise<void>((resolve) => server.close(() => resolve())));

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

test("un cookie expiré provoque une reconnexion automatique", async () => {
  expireNextRequest = true;
  assert.equal(await qbittorrentVersion(), "v5.0.0");
  assert.equal(hits.login, 2);
});

test("un refus d'authentification est remonté comme erreur de service", async () => {
  // Le 403 purge la session conservée en mémoire : la reconnexion échoue alors
  // que les identifiants sont refusés par le client.
  expireNextRequest = true;
  loginAccepted = false;
  const loginsBefore = hits.login;
  await assert.rejects(qbittorrentVersion(), (error: { code?: string; status?: number }) => {
    assert.equal(error.code, "UPSTREAM");
    assert.equal(error.status, 502);
    return true;
  });
  assert.equal(hits.login, loginsBefore + 1);
  loginAccepted = true;
});
