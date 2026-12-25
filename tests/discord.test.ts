import "dotenv/config";
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { Pool } from "pg";
import { PrismaPg } from "@prisma/adapter-pg";
import type { LibraryItem } from "../src/modules/jellyfin/client";
import type { Delivery } from "../src/modules/notifications/discord/webhook";
import { customize, embed, type Embed } from "../src/modules/notifications/discord/embed";

const schema = "discord_" + randomUUID().replaceAll("-", "");
const pool = new Pool({ connectionString: process.env.DATABASE_URL });
let db: typeof import("../src/lib/db").db;
let config: typeof import("../src/modules/notifications/discord/config");
let webhook: typeof import("../src/modules/notifications/discord/webhook");
const input = "https://discord.com/api/webhooks/123456789012345678/" + "fixture_".repeat(7);
const original = global.fetch;

before(async () => {
  const client = await pool.connect();
  try {
    await client.query(`CREATE SCHEMA "${schema}"`);
    await client.query(`SET search_path TO "${schema}"`);
    for (const dir of (await readdir("prisma/migrations", { withFileTypes: true })).filter(d => d.isDirectory()).map(d => d.name).sort())
      await client.query(await readFile("prisma/migrations/" + dir + "/migration.sql","utf8"));
  } finally { client.release(); }
  const { PrismaClient } = await import("../src/generated/prisma/client");
  (globalThis as unknown as { prisma: InstanceType<typeof PrismaClient> }).prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL, options: "-c search_path=" + schema }, { schema }),
  });
  process.env.TMDB_API_KEY = "";
  process.env.AUTH_SECRET = "test-discord-fixture-only";
  global.fetch = async () => { throw Error("offline"); };
  db = (await import("../src/lib/db")).db;
  config = await import("../src/modules/notifications/discord/config");
  webhook = await import("../src/modules/notifications/discord/webhook");
  await db.user.create({ data:{ id:"admin", subject:"admin", jellyfinUserId:"remote" } });
});

after(async () => {
  global.fetch = original;
  await db?.$disconnect();
  await pool.query(`DROP SCHEMA "${schema}" CASCADE`);
  await pool.end();
});

async function configure(fields = ["enabled","movie","tv"], url = input) {
  const form = new FormData();
  for (const field of fields) form.set(field, "on");
  form.set("webhook",url);
  await config.saveConfig("admin", form);
}

const movie = (n: number): LibraryItem => ({ Id: "m"+n, Name: "Film "+n, Type:"Movie", ProviderIds:{Tmdb:String(n)} });
const series: LibraryItem = { ...movie(2), Type:"Series", Name:"Série", Id:"s" };
const episode = (n: number): LibraryItem => ({ Type:"Episode", Id:"ep"+n, Name:"Épisode", SeriesId:"s", IndexNumber:n, ParentIndexNumber:1 });
const messages: Embed[][] = [];
async function index(items: LibraryItem[], response: Delivery = {status:"SENT"}) {
  const { syncJellyfinLibrary } = await import("../src/modules/jellyfin/sync");
  await syncJellyfinLibrary({
    readItems: async user => user ? [...items, movie(999)] : items,
    readExpected: async () => ({1:10}),
    sendDiscord: async (_, cards) => { messages.push(cards); return response; },
  });
}

test("webhook Discord strict, secret chiffré, audit sans URL, mise à jour sans ressaisie",async()=>{
  for (const url of ["https://example.test",input.replace("discord.com","discord.com@localhost"), input+"?redirect=x",input.replace("https:","http:")])
    await assert.rejects(configure(undefined,url));
  await configure();
  const saved = await config.configuration();
  assert.ok(!JSON.stringify(saved).includes("fixture_"));
  assert.ok(!JSON.stringify(await db.auditLog.findMany()).includes("fixture_"));
  assert.ok(webhook.unlock(saved.secret).endsWith("?wait=true"));
  assert.throws(()=>webhook.unlock(saved.secret.slice(4)));
  await configure(undefined,"");
  assert.equal((await config.configuration()).secret,saved.secret);
});

test("l’embed et son aperçu respectent les options et bloquent les mentions",()=>{
  const flags = {artwork:true,rating:true,synopsis:true};
  const media = {mediaType:"movie" as const,tmdbId:12,title:"@everyone Film",voteCount:24,voteAverage:8.2,posterPath:"/x.jpg",
    backdropPath:"/abc.jpg",overview:"Synopsis ".repeat(100),runtime:124};
  const card = embed(media,flags,"https://astria.test");
  assert.equal(card.url,"https://astria.test/media/movie/12");
  assert.ok(card.image && card.thumbnail && card.description && card.description.length<=270);
  assert.equal(card.fields.at(-1)?.value,"★ 8,2/10");
  assert.ok(!card.title.includes("@"));
  assert.deepEqual(webhook.payload([card]).allowed_mentions.parse,[]);
  const hide = {artwork:false,rating:false,synopsis:false};
  assert.equal(JSON.stringify(customize(card,hide)),JSON.stringify(embed(media,hide,"https://astria.test")));
});

test("index initial silencieux, plusieurs copies et comptes, premier épisode, réimport et exécutions concurrentes",async()=>{
  await configure();
  await index([movie(1),series]);
  assert.equal(messages.length,0);
  const added = [movie(1),movie(2),{...movie(2),Id:"copy"},series,episode(1),{...movie(3),IsVirtualItem:true}];
  await Promise.all([index(added),index(added)]);
  assert.equal(messages.length,1);
  assert.deepEqual(messages[0].map(c=>c.title),["Film 2","Série"]);
  assert.equal(messages[0][1].fields[0].value,"1 épisode");
  await index([]);
  await index([...added,episode(2)]);
  assert.equal(messages.length,1);
  assert.equal(await db.discordAnnouncement.count(),3);
});

test("réactivation sans rattrapage, filtres et absence de renvoi après confirmation ambiguë",async()=>{
  const n = messages.length;
  await configure([]);
  await index([movie(10)]);
  await configure(["enabled","tv"]);
  await index([movie(10),movie(11)]);
  await configure();
  await index([movie(10),movie(11)]);
  assert.equal(messages.length,n);
  await index([movie(12)],{status:"UNKNOWN"});
  await index([movie(12)]);
  assert.equal(messages.length,n+1);
  assert.equal((await db.discordAnnouncement.findUniqueOrThrow({where:{key:"movie:12"}})).status,"UNKNOWN");
});

test("lots bornés, reprise après limitation et annulation si le média disparaît",async()=>{
  const n = messages.length;
  const rows = Array.from({length:7},(_,i)=>movie(20+i));
  await index(rows,{status:"PENDING",retryAt:new Date(Date.now()+60000)});
  await index(rows);
  assert.equal(messages.length,n+1);
  await db.discordAnnouncement.updateMany({where:{status:"PENDING"},data:{retryAt:new Date(0)}});
  await index(rows.slice(1));
  await index(rows.slice(1));
  assert.deepEqual(messages.slice(n).map(cards=>cards.length),[5,5,1]);
  assert.equal((await db.discordAnnouncement.findUniqueOrThrow({where:{key:"movie:20"}})).status,"SKIPPED");
});
