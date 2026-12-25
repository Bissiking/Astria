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
const scope = `user:${run.replace(/-/g, "")}`;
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
  await pool.query('UPDATE "User" SET "jellyfinUserId" = $1 WHERE id = $2', [scope.slice(5), userId]);
  await pool.query('INSERT INTO "JellyfinSnapshot" (scope,"syncedAt") VALUES ($1,NOW())', [scope]);
  await pool.query('INSERT INTO "JellyfinTitle" (scope,key,"jellyfinIds",episodes,expected) VALUES ($1,$2,$3,$4,$5)', [scope, "tv:1399", ["test"], { 1: [1, 2] }, { 1: 10 }]);
  await mkdir("test-results/screenshots", { recursive: true });
});
test.afterAll(async () => {
  await pool.query('DELETE FROM "AuditLog" WHERE "actorUserId" = ANY($1::text[])', [[userId, adminId].filter(Boolean)]);
  await pool.query('DELETE FROM "User" WHERE subject = ANY($1::text[])', [[userSub, adminSub]]);
  await pool.query('DELETE FROM "JellyfinSnapshot" WHERE scope = $1', [scope]);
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

  async function expectCastPortrait() {
    const portrait = page.getByRole("list", { name: "Distribution" }).locator("img").first();
    await portrait.scrollIntoViewIfNeeded();
    await expect.poll(() => portrait.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0);
    await page.evaluate(() => scrollTo(0, 0));
  }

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
    await expectCastPortrait();
    await page.screenshot({ path: `test-results/screenshots/${width === 1440 ? "desktop" : width === 390 ? "mobile" : "user-1284"}.png`, fullPage: true });
    if (width === 1284) continue;
    // Sections Jeux et Musique coupées en production : 404 au proxy, les pages
    // restent accessibles avec `next dev`. Le suivi rend les demandes d'album
    // sans lien mort.
    for (const [route, title, name] of [["/account", "Mon compte", "account"], ["/requests", "Mes demandes", "requests"]]) {
      await page.goto(route);
      await expect(page.getByRole("heading", { name: title, exact: true })).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await page.screenshot({ path: `test-results/screenshots/${name}-${width}.png`, fullPage: true });
    }
    for (const cut of ["/games", "/music", "/music/123"]) {
      expect((await context.request.get(cut, { maxRedirects: 0 })).status()).toBe(404);
    }
    await page.goto("/media/tv/1399");
    await expect(page.getByText("Saison déjà demandée")).toBeVisible();
    await expect(page.getByText("Partiellement disponible", { exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Demander les saisons restantes" })).toBeVisible();
    await expect(page.getByText("2 sur 10 épisodes disponibles")).toBeVisible();
    await expect(page.getByRole("list", { name: /épisodes de la saison/i }).getByText("Sur Jellyfin")).toHaveCount(2);
    await expectCastPortrait();
    await page.screenshot({ path: `test-results/screenshots/seasons-${width}.png`, fullPage: true, animations: "disabled" });
  }
  await authenticate(context, adminSub, adminId);
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/admin");
    const navigation = page.getByRole("navigation", { name: "Sections de l’administration" });
    await expect(navigation.getByRole("link", { name: "Demandes", exact: true })).toHaveAttribute("aria-current", "page");
    await expect(page.getByRole("table", { name: "File de demandes" })).toBeVisible();
    await expect(page.getByRole("complementary", { name: "Jobs Aion" })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: `test-results/screenshots/admin-${width}.png`, fullPage: true });

    for (const [tab, heading] of [
      ["Utilisateurs", "Gestion des utilisateurs"],
      ["Quotas", "Quotas de demandes"],
      ["Intégrations", "FileBrowser Quantum"],
      ["Notifications", "Canal de notification"],
      ["Jobs Aion", "Nettoyage des données"],
    ]) {
      const link = navigation.getByRole("link", { name: tab, exact: true });
      await link.click();
      await expect(link).toHaveAttribute("aria-current", "page");
      await expect(page.getByRole("heading", { name: heading, exact: true })).toBeVisible();
      await expect(page.getByRole("table", { name: "File de demandes" })).toHaveCount(0);
      if (tab === "Intégrations") await expect(page.getByRole("heading", { name: "qBittorrent" })).toHaveCount(0);
      if (tab === "Jobs Aion") {
        await expect(page.getByRole("heading", { name: "Suivi des films Radarr" })).toBeVisible();
        if (process.env.E2E_AION_URL) {
          await expect(page.getByRole("link", { name: "Ouvrir les jobs dans Aion" })).toHaveAttribute("href", `${process.env.E2E_AION_URL}/admin`);
          await expect(page.locator("#nettoyage")).toContainText("Prochaine exécution");
          await expect(page.locator("#nettoyage")).toContainText("Simulation");
        }
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    }

    await navigation.getByRole("link", { name: "Demandes", exact: true }).click();
    const filter = page.getByRole("button", { name: "Filtrer", exact: true });
    await filter.press("Enter");
    await page.getByRole("menuitem", { name: "Disponibles" }).press("Enter");
    await expect(page).toHaveURL(/etat=available/);
    await page.goBack();
    await expect(page.getByRole("table", { name: "File de demandes" })).toBeVisible();
    const actions = page.getByRole("button", { name: /Actions pour Fixture temporaire/ });
    await actions.press("Enter");
    await expect(page.getByRole("dialog")).toBeVisible();
    await expect(page.getByLabel("Décision")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(actions).toBeFocused();
  }
  expect(errors).toEqual([]);
});

test("les comptes concurrents ne se recouvrent pas et la fiche suit la demande globale", async ({ page, context, browser }) => {
  await authenticate(context);
  const other = await browser.newContext({ baseURL: process.env.E2E_BASE_URL ?? "http://localhost:3100" });
  await authenticate(other, adminSub, adminId);
  const origin = new URL(process.env.E2E_BASE_URL ?? "http://localhost:3100").origin;
  const submit = (ctx: BrowserContext, allSeasons: boolean) => ctx.request.post("/api/requests", {
    headers: { Origin: origin },
    data: { mediaType: "tv", tmdbId: 1399, allSeasons, requestedSeasons: allSeasons ? [] : [2] },
  });
  try {
    const responses = await Promise.all([submit(context, false), submit(other, false)]);
    expect(responses.map((response) => response.status()).sort()).toEqual([201, 409]);
    const response = await submit(context, true);
    expect(response.status()).toBe(201);
    const { request } = await response.json() as { request: { id: string } };
    const stored = await pool.query('SELECT "requestedSeasons" FROM "Request" WHERE id = $1', [request.id]);
    expect(stored.rows[0].requestedSeasons).not.toContain(1);
    expect(stored.rows[0].requestedSeasons).not.toContain(2);
    await page.goto("/media/tv/1399?saison=3");
    await expect(page.getByText("Série complète déjà demandée")).toBeVisible();
    await expect(page.getByText("Incluse dans la demande complète")).toBeVisible();
    await expect(page.getByRole("button", { name: /^Demander/ })).toHaveCount(0);
    await page.screenshot({ path: "test-results/screenshots/full-series.png", fullPage: true });
  } finally {
    await other.close();
    await pool.query('DELETE FROM "Request" WHERE "userId" = ANY($1::text[]) AND id <> $2', [[userId, adminId], requestId]);
  }
});

test("le catalogue ignore une page obsolète et restaure le filtre et le défilement", async ({ page, context }) => {
  await authenticate(context);
  await page.setViewportSize({ width: 1440, height: 900 });
  let release: () => void = () => {};
  const hold = new Promise<void>((resolve) => { release = resolve; });
  let markStarted: () => void = () => {};
  const started = new Promise<void>((resolve) => { markStarted = resolve; });
  await page.route(/\/api\/tmdb\/catalog\?/, async (route) => {
    const query = new URL(route.request().url()).searchParams;
    if (query.get("page") !== "2" || query.has("genre")) { await route.continue(); return; }
    markStarted();
    await hold;
    await route.fulfill({ json: {
      page: 2, totalPages: 2, totalResults: 21, states: {},
      items: [{ tmdbId: 111111, mediaType: "movie", title: "Page obsolète", year: 2000, genreIds: [] }],
    } }).catch(() => undefined);
  });
  try {
    await page.goto("/films");
    await expect(page.getByRole("heading", { name: "Films", exact: true })).toBeVisible();
    const cards = page.locator("a[data-availability]");
    await expect(cards.first()).toBeVisible();
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await started;
    const genre = page.getByRole("button", { name: "Action", exact: true });
    await genre.click();
    await expect(page).toHaveURL(/genre=28/);
    release();
    await expect(genre).toHaveAttribute("aria-pressed", "true");
    await expect(cards.first()).toBeVisible();
    await expect(page.getByText("Page obsolète")).toHaveCount(0);
    await page.screenshot({ path: "test-results/screenshots/films.png", fullPage: true });
    const deepCard = cards.nth(15);
    await deepCard.scrollIntoViewIfNeeded();
    const scroll = await page.evaluate(() => window.scrollY);
    expect(scroll).toBeGreaterThan(300);
    await deepCard.click();
    await expect(page).toHaveURL(/\/media\/movie\//);
    const back = page.locator("main").getByRole("link", { name: "Films", exact: true });
    await expect(back).toHaveAttribute("href", "/films?genre=28");
    await back.click();
    await expect(page).toHaveURL(/\/films\?genre=28/);
    await expect(genre).toHaveAttribute("aria-pressed", "true");
    await expect.poll(() => page.evaluate((offset) => Math.abs(window.scrollY - offset), scroll)).toBeLessThan(80);
    await deepCard.click();
    await expect(back).toBeVisible();
    await page.goBack();
    await expect(page).toHaveURL(/\/films\?genre=28/);
    await expect(genre).toHaveAttribute("aria-pressed", "true");
    await expect.poll(() => page.evaluate((offset) => Math.abs(window.scrollY - offset), scroll)).toBeLessThan(80);
    await page.goto("/series");
    await expect(page.getByRole("heading", { name: "Séries", exact: true })).toBeVisible();
    await expect(page.locator("a[data-availability]").first()).toBeVisible();
    await page.screenshot({ path: "test-results/screenshots/series.png", fullPage: true });
  } finally { release(); }
});

test("le mode Noël est persistant et respecte le mouvement réduit", async ({ page, context }) => {
  await authenticate(context);
  await page.setViewportSize({ width: 1440, height: 940 });
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Tendances de la semaine" })).toBeVisible();
  await page.screenshot({ path: "test-results/screenshots/accueil.png", fullPage: true });
  await expect(page.getByRole("button", { name: "Activer le mode Noël" })).toHaveCount(0);
  await page.goto("/account");
  if (Date.now() >= Date.parse("2027-01-01T00:00:00+01:00")) {
    await expect(page.getByRole("button", { name: /mode Noël|thème standard/ })).toHaveCount(0);
    await expect(page.locator(".christmas-hat, .hero-snow")).toHaveCount(0);
    return;
  }
  await page.getByRole("button", { name: "Activer le mode Noël" }).click();
  await expect(page.getByRole("button", { name: "Revenir au thème standard" })).toBeVisible();
  await expect(page.locator(".christmas-hat")).toBeVisible();
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Revenir au thème standard" })).toHaveCount(0);
  await expect(page.locator(".christmas-hat")).toBeVisible();
  await expect(page.locator(".hero-snow")).toBeVisible();
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: "test-results/screenshots/noel.png", fullPage: true });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(page.locator(".hero-snow")).toBeHidden();
  await page.goto("/account");
  await page.getByRole("button", { name: "Revenir au thème standard" }).click();
  await expect(page.locator(".christmas-hat")).toHaveCount(0);
});

test("la file admin et le profil reflètent le rôle VIP courant, et un forçage se retire", async ({ page, context, browser }) => {
  await authenticate(context);
  await page.goto("/media/movie/550");
  await expect(page.getByRole("button", { name: "Forcer la disponibilité" })).toHaveCount(0);
  await pool.query('UPDATE "User" SET roles = $1, "isVip" = false WHERE id = $2', [["astria:vip"], userId]);
  await page.goto("/account");
  await expect(page.locator("main .vip-name")).toHaveText("QA · fixture temporaire");
  const admin = await browser.newContext({ baseURL: process.env.E2E_BASE_URL ?? "http://localhost:3100" });
  try {
    await authenticate(admin, adminSub, adminId);
    const adminPage = await admin.newPage();
    await adminPage.goto("/admin");
    const row = adminPage.getByRole("row").filter({ hasText: "Fixture temporaire · test du suivi par saison" });
    await expect(row.locator(".vip-name")).toHaveText(["QA · fixture temporaire", "VIP"]);
    await pool.query('UPDATE "User" SET roles = $1 WHERE id = $2', [[], userId]);
    await adminPage.reload();
    await expect(row.getByText("Normale")).toBeVisible();
    await expect(row.locator(".vip-name")).toHaveCount(0);
    await adminPage.goto("/media/movie/550");
    await adminPage.getByRole("button", { name: "Forcer la disponibilité" }).click();
    await expect(adminPage.getByRole("button", { name: "Retirer le forçage" })).toBeVisible();
    await expect(adminPage.getByText("Disponibilité forcée", { exact: true }).first()).toBeVisible();
    await adminPage.getByRole("button", { name: "Retirer le forçage" }).click();
    await expect(adminPage.getByRole("button", { name: "Forcer la disponibilité" })).toBeVisible();
  } finally {
    await admin.close();
    await pool.query('DELETE FROM "AvailabilityOverride" WHERE key = $1 AND "seasonNumber" = 0', ["movie:550"]);
  }
});
