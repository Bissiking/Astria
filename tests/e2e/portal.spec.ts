import "dotenv/config";
import { test, expect, type BrowserContext } from "@playwright/test";
import { encode } from "next-auth/jwt";
import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { Pool } from "pg";

// SQL paramétré évite de charger le client Prisma ESM dans le runner navigateur.
const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const fixtureId = () => `c${randomUUID().replace(/-/g, "").slice(0, 24)}`;

const run = randomUUID();
let userId: string;
let adminId: string;
const userSub = `astria-visual:${run}`;
const adminSub = `astria-visual-admin:${run}`;
let requestId: string;

async function authenticate(context: BrowserContext, subject = userSub, id = userId) {
  const secret = process.env.AUTH_SECRET;
  if (!secret) throw new Error("AUTH_SECRET requis pour les sessions de test temporaires");
  const token = await encode({ secret, salt: "authjs.session-token", token: { sub: subject, uid: id, roles: [], name: "QA · fixture temporaire" }, maxAge: 3600 });
  await context.addCookies([{ name: "authjs.session-token", value: token, url: process.env.E2E_BASE_URL || "http://localhost:3100", httpOnly: true, sameSite: "Lax" }]);
}

test.beforeAll(async () => {
  userId = fixtureId(); adminId = fixtureId(); requestId = fixtureId();
  await pool.query('INSERT INTO "User" (id,subject,name,roles,"isVip","updatedAt") VALUES ($1,$2,$3,$4,true,NOW()),($5,$6,$7,$4,false,NOW())', [userId, userSub, "QA · fixture temporaire", [], adminId, adminSub, "QA · administration temporaire"]);
  await pool.query('INSERT INTO "Permission" (id,key) VALUES ($1,$2) ON CONFLICT (key) DO NOTHING', [fixtureId(), "admin"]);
  await pool.query('INSERT INTO "UserPermission" (id,"userId","permissionKey",granted) VALUES ($1,$2,$3,true)', [fixtureId(), adminId, "admin"]);
  await pool.query('INSERT INTO "Request" (id,"userId","mediaType","tmdbId",title,"requestedSeasons","scopeKey",priority,"updatedAt") VALUES ($1,$2,$3,$4,$5,$6,$7,200,NOW())', [requestId, userId, "SERIES", 1399, "Fixture temporaire · test du suivi par saison", [1], "season:1"]);
  await mkdir(".impeccable/review", { recursive: true });
});
test.afterAll(async () => {
  await pool.query('DELETE FROM "AuditLog" WHERE "actorUserId" = ANY($1::text[])', [[userId, adminId].filter(Boolean)]);
  await pool.query('DELETE FROM "User" WHERE subject = ANY($1::text[])', [[userSub, adminSub]]);
  await pool.end();
});

test("API : session requise, isolation des données et révocation immédiate", async ({ page, context }) => {
  expect((await context.request.get("/api/requests")).status()).toBe(401);
  await authenticate(context);
  const own = await context.request.get("/api/requests");
  expect(own.status()).toBe(200);
  expect((await own.json()).requests.map((r: { id: string }) => r.id)).toEqual([requestId]);
  expect((await context.request.get("/api/requests?all=1")).status()).toBe(403);
  expect((await context.request.post("/api/requests", { headers: { Origin: "https://evil.invalid" }, data: {} })).status()).toBe(403);
  await authenticate(context, `missing:${run}`, "missing");
  expect((await context.request.get("/api/requests")).status()).toBe(403);
  await authenticate(context);
  await pool.query('UPDATE "User" SET "isActive" = false WHERE id = $1', [userId]);
  expect((await context.request.get("/api/requests")).status()).toBe(403);
  await page.goto("/account");
  await expect(page).toHaveURL(/\/signin/);
  await pool.query('UPDATE "User" SET "isActive" = true WHERE id = $1', [userId]);
});

test("fiches, compte et administration sans débordement, ordinateur et mobile", async ({ page, context }) => {
  await authenticate(context);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  for (const width of [1440, 390, 1284]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/media/movie/550");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    await expect(page.getByRole("button", { name: "Demander", exact: true })).toBeVisible();
    const heading = await page.getByRole("heading", { level: 1 }).boundingBox();
    const header = await page.locator("header").boundingBox();
    expect(heading!.y).toBeGreaterThan(header!.y + header!.height);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: `.impeccable/review/${width === 1440 ? "desktop" : width === 390 ? "mobile" : "user-1284"}.png`, fullPage: true });
    if (width === 1284) continue;
    // Sections Jeux et Musique coupées en production : 404 au proxy, les pages
    // restent accessibles avec `next dev`. Le suivi rend les demandes d'album
    // sans lien mort.
    for (const [route, title, name] of [["/account", "Mon compte", "account"], ["/requests", "Mes demandes", "requests"]]) {
      await page.goto(route);
      await expect(page.getByRole("heading", { name: title, exact: true })).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await page.screenshot({ path: `.impeccable/review/${name}-${width}.png`, fullPage: true });
    }
    for (const cut of ["/games", "/music", "/music/123"]) {
      expect((await context.request.get(cut, { maxRedirects: 0 })).status()).toBe(404);
    }
    await page.goto("/media/tv/1399");
    await expect(page.getByLabel("Demander toutes les saisons")).toBeVisible();
    await page.getByLabel("Demander toutes les saisons").click();
    await expect(page.getByLabel("Demander toutes les saisons")).toBeChecked();
    await expect(page.getByText(/Priorité basse, y compris/)).toBeVisible();
    await page.evaluate(() => scrollTo(0, 0));
    await page.screenshot({ path: `.impeccable/review/seasons-${width}.png`, fullPage: true, animations: "disabled" });
  }
  await authenticate(context, adminSub, adminId);
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/admin");
    await expect(page.getByRole("heading", { name: "Gestion des utilisateurs" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "FileBrowser Quantum" })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: `.impeccable/review/admin-${width}.png`, fullPage: true });
  }
  expect(errors).toEqual([]);
});
