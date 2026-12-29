import "dotenv/config";
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { Pool } from "pg";
import { PrismaPg } from "@prisma/adapter-pg";
import { rank } from "../src/modules/taste/engine";
import type { MediaDetails } from "../src/modules/tmdb";
import { christmasEnd, christmasOpen } from "../src/lib/christmas";

const schema = "taste_" + randomUUID().replaceAll("-", "");
const pool = new Pool({ connectionString: process.env.DATABASE_URL });
let beforeMigration: unknown;
let db: typeof import("../src/lib/db").db;
let preferences: typeof import("../src/modules/taste/preferences");
const original = global.fetch;
const item = { mediaType: "movie", tmdbId: 7 } as const;

before(async () => {
  const client = await pool.connect();
  try {
    await client.query(`CREATE SCHEMA "${schema}"`);
    await client.query(`SET search_path TO "${schema}"`);
    for (const dir of (await readdir("prisma/migrations", { withFileTypes: true })).filter(d => d.isDirectory()).map(d => d.name).sort()) {
      if (dir.endsWith("_taste_engine")) {
        await client.query(`
        INSERT INTO "User" (id,subject,"updatedAt","christmasMode") VALUES ('a','a',now(),true),('b','b',now(),false),('c','c',now(),false);
        INSERT INTO "Favorite" (id,"userId","mediaType","externalId","scopeKey",title,"autoRequest","createdAt") VALUES
          ('old','a','tv',7,'season:3','A',true,'2025-01-01'),('next','a','tv',7,'all','A',false,now()),
          ('other','b','tv',7,'season:2','A',true,now()),('game','a','game',1,'jeu','Jeu',false,now()),
          ('movie','a','movie',7,'film','B',true,now());
        INSERT INTO "Request" (id,"userId","mediaType","tmdbId",title,"updatedAt",priority) VALUES ('req','a','SERIES',99,'Titre',now(),10),('film','b','MOVIE',22,'Autre',now(),100);
        INSERT INTO "Setting" (key,value,"updatedAt") VALUES ('requests.policy','{"cooldownDays":5,"maxQueueLoad":10,"quota":4}',now()),('queue.lease','{}',now());
      `);
        beforeMigration = (await client.query('SELECT id,priority,status FROM "Request" ORDER BY id')).rows;
      }
      await client.query(await readFile("prisma/migrations/" + dir + "/migration.sql","utf8"));
    }
  } finally { client.release(); }
  const { PrismaClient } = await import("../src/generated/prisma/client");
  (globalThis as unknown as { prisma: InstanceType<typeof PrismaClient> }).prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL, options: "-c search_path=" + schema }, { schema }),
  });
  process.env.TMDB_API_KEY = "fixture";
  process.env.AION_NODE_TOKEN = "test-aion-recommendations-1234567890";
  db = (await import("../src/lib/db")).db;
  preferences = await import("../src/modules/taste/preferences");
});

after(async () => {
  global.fetch = original;
  await db?.$disconnect();
  await pool.query(`DROP SCHEMA "${schema}" CASCADE`);
  await pool.end();
});

test("migration des saisons et files sans promotion ni modification des demandes", async () => {
  const rows = await db.favorite.findMany({ orderBy: { id: "asc" } });
  assert.deepEqual(rows.map(r => [r.id,r.scopeKey]), [["game","jeu"],["movie","film"],["old","all"],["other","all"]]);
  assert.equal(rows[2].createdAt.getUTCFullYear(), 2025);
  assert.deepEqual(await db.request.findMany({select:{id:true,priority:true,status:true},orderBy:{id:"asc"}}), beforeMigration);
  assert.deepEqual(await db.setting.findMany({select:{value:true}}), [{value:{quota:4}}]);
  const columns = await pool.query("SELECT column_name FROM information_schema.columns WHERE table_schema=$1 AND column_name IN ('autoRequest','queueLastPromotedAt')",[schema]);
  assert.equal(columns.rowCount,0);
  for (const file of ["scripts/queue-worker.ts","src/app/api/jobs/queue/route.ts","src/modules/requests/queue.ts"])
    await assert.rejects(readFile(file), { code: "ENOENT" });
});

test("les favoris sont isolés et la limite résiste à deux ajouts concurrents", async () => {
  await preferences.removeFavorite("b",{ id:"old" });
  assert.ok(await db.favorite.findUnique({where:{id:"old"}}));
  const movie = (externalId: number) => ({mediaType:"movie" as const,externalId,title:"Film",scopeKey:"film"});
  await db.favorite.createMany({data:Array.from({length:499},(_,i)=>({...movie(i+1),userId:"c"}))});
  const result = await Promise.allSettled([500,501].map(n=>preferences.addFavorite("c", movie(n))));
  assert.equal(result.filter(r=>r.status==="fulfilled").length,1);
  assert.equal(await db.favorite.count({where:{userId:"c"}}),500);
  assert.equal(await db.request.count(),2);
});

test("publication individuelle, confidentialité, modification, suppression et révocation", async () => {
  const {setRating, ratingSummary} = preferences;
  for (const n of [0,6,2.5]) await assert.rejects(setRating("a",item,n));
  await setRating("a",item,5);
  assert.deepEqual(await ratingSummary("b",item),{mine:null,average:null,votes:0});
  await setRating("b",item,1);
  await setRating("b",item,"public");
  assert.deepEqual(await ratingSummary("a",item),{mine:{stars:5,isPublic:false},average:1,votes:1});
  await setRating("a",item,"public");
  await setRating("a",item,3);
  assert.equal((await ratingSummary("b",item)).average,2);
  await setRating("a",item,"private");
  assert.equal((await ratingSummary("b",item)).average,1);
  await db.user.update({where:{id:"b"},data:{isActive:false}});
  await assert.rejects(setRating("b",item,5));
  assert.equal((await ratingSummary("a",item)).votes,0);
  await db.user.update({where:{id:"b"},data:{isActive:true}});
  await setRating("b",item,"remove");
  await setRating("a",item,"remove");
  assert.equal(await db.ratingChange.count(),0);
});

function title(tmdbId: number, genre: number): MediaDetails {
  return { ...item, tmdbId,title:"Titre "+tmdbId,genres:[{id:genre,name:"Genre "+genre}],genreIds:[genre],
    originalTitle:"",posterPath:null,backdropPath:null,year:null,overview:"",voteAverage:0,voteCount:0,popularity:1,
    releaseDate:null,keywords:[],collection:null,related:[],status:"",tagline:"",runtime:null,certification:null,
    language:"",cast:[],crew:[] };
}

test("affinités déterministes, rejet, diversité, masquage et lecture sans appréciation", () => {
  const seed = { title:title(1,1),favorite:false,watched:true };
  const list = [title(2,1),title(3,2),title(4,3),title(5,1),title(2,1)];
  assert.ok(rank([seed],list,new Set()).every(r=>r.score===null));
  const signals = [{...seed,stars:5},{...seed,title:title(8,2),stars:1}];
  const result = rank(signals,list,new Set(["movie:5"]));
  assert.deepEqual(result,rank(signals,[...list].reverse(),new Set(["movie:5"])));
  assert.deepEqual(result.map(r=>r.item.tmdbId),[2,4]);
  assert.ok(result[0].score! > 50);
  const director = {id:12,name:"Ada",job:"Director"};
  const match = {...title(10,4),crew:[director]};
  const positive = {...seed,favorite:true,title:{...seed.title,crew:[director]}};
  assert.match(rank([positive],[match],new Set())[0].reason,/Ada/);
  const both = {...title(11,1),crew:[director]};
  const alternative = title(12,1);
  const diverse = rank([positive],[both,{...both,tmdbId:13},alternative],new Set());
  assert.equal(diverse[0].score,75);
  assert.equal(diverse[1].item.tmdbId,12);
  assert.ok(rank([positive,{...positive,title:title(7,1)}],[both],new Set())[0].score! > 75);
});

test("fin de Noël à minuit à Paris, redémarrage et idempotence",async()=>{
  const {resetChristmas} = await import("../src/modules/christmas");
  assert.equal(christmasEnd, Date.parse("2026-12-31T23:00:00Z"));
  assert.equal(christmasOpen(christmasEnd),false);
  assert.equal(await resetChristmas(christmasEnd-1),0);
  assert.equal(await resetChristmas(christmasEnd+3600000),1);
  assert.equal(await resetChristmas(christmasEnd+3600001),0);
});

test("historique lié, cache privé, masquage réversible et année de découverte", async () => {
  const { recommendations } = await import("../src/modules/taste/recommendations");
  const { tasteYear } = await import("../src/modules/wrapped/taste");
  const remote = "remote";
  await db.user.update({where:{id:"a"},data:{jellyfinUserId:remote}});
  await db.jellyfinSnapshot.create({data:{scope:"user:remote",syncedAt:new Date(),titles:{create:{
    key:"movie:11",jellyfinIds:["eleven"],episodes:{},expected:{},
  }}}});
  await db.watchedItem.create({data:{userId:"a",jellyfinItemId:"eleven",title:"Onze",kind:"Movie"}});
  await db.playbackSession.create({data:{userId:"a",jellyfinUserId:remote,jellyfinItemId:"ep",sourceDate:"2027-01-01 00:30:00",
    sourceZone:"Europe/Paris",startedAt:new Date("2026-12-31T23:30:00Z"),durationSeconds:12,kind:"Episode",title:"Episode",seriesTmdbId:12,genres:[]}});
  let calls = 0;
  global.fetch = async input => {
    calls++;
    const path = new URL(String(input)).pathname;
    const row = (id:number) => ({id,title:"Film "+id,name:"Série "+id,genre_ids:[1],genres:[{id:1,name:"Aventure"}]});
    return Response.json(path.includes("trending") ? {page:1,total_pages:1,total_results:3,results:[11,12,13].map(row)} : row(Number(path.split("/").pop())));
  };
  await preferences.setRating("a",item,5);
  const { executeAionJob } = await import("../src/modules/jobs/aion");
  const { aionJobs, aionJobDescription } = await import("../src/modules/jobs/aion-contract");
  const job = aionJobs.find(j => j.slug === "taste-profile-sync")!;
  assert.equal(aionJobDescription(job).cron_expression,"10,25,40,55 * * * *");
  const run = () => executeAionJob("AION_TASTE");
  await db.user.update({where:{id:"c"},data:{isActive:false}});
  assert.equal((await recommendations("a")).movie.length,0);
  assert.equal(calls,0);
  const runs = await Promise.all([run(),run()]);
  assert.deepEqual(runs.map(r=>r.status).sort(),["busy","success"]);
  assert.equal(await db.tasteCache.count({where:{userId:"c"}}),0);
  const a = await recommendations("a");
  assert.ok(a.personalized);
  assert.deepEqual(a.movie.map(r=>r.item.tmdbId),[12,13]);
  assert.deepEqual(a.tv.map(r=>r.item.tmdbId),[11,13]);
  const count = calls;
  assert.deepEqual(await recommendations("a"),a);
  assert.equal(calls,count);
  const hidden = {...item,tmdbId:13};
  await preferences.dismiss("a",hidden,"Treize");
  assert.equal((await recommendations("a")).movie.length,1);
  assert.equal((await recommendations("b")).movie.length,3);
  await preferences.dismiss("a",hidden,null);
  assert.equal((await recommendations("a")).movie.length,2);
  assert.equal(calls,count);
  await db.user.update({where:{id:"a"},data:{watchSyncedAt:new Date()}});
  assert.equal((await run()).status,"success");
  const after = calls;
  await db.user.update({where:{id:"a"},data:{watchSyncedAt:new Date()}});
  const unchanged = await run();
  assert.equal(unchanged.status,"success");
  assert.ok("skipped" in unchanged.result && unchanged.result.skipped === 2);
  assert.equal(calls,after+2);
  await db.user.create({data:{id:"new",subject:"new"}});
  const cold = await recommendations("new");
  assert.equal(cold.movie.length,3);
  assert.ok(cold.movie.every(s=>s.score===null));
  assert.equal(cold.personalized,false);
  const staleDate = new Date(Date.now()-86400000);
  await db.tasteCache.update({where:{userId:"a"},data:{updatedAt:staleDate}});
  const before = await recommendations("a");
  assert.equal(before.refreshing,true);
  global.fetch = async () => Response.json({}, {status:401});
  assert.equal((await run()).status,"failed");
  assert.deepEqual(await recommendations("a"),before);
  await preferences.setRating("a",item,4);
  const pending = await recommendations("a");
  assert.ok(pending.movie.length && pending.movie.every(s=>s.score===null && !s.reason.includes("5/5")));
  await preferences.setRating("a",item,5);
  await db.ratingChange.updateMany({data:{createdAt:new Date("2026-12-31T23:40:00Z")}});
  const annual = await tasteYear("a",2027);
  assert.equal(annual.movies[0].stars,5);
  assert.equal(annual.discoveries[0][0],"tv:12");
  assert.equal(annual.genres[0].name,"Aventure");
  assert.equal((await tasteYear("a",2027,"UTC")).discoveries.length,0);
  await db.user.update({where:{id:"a"},data:{jellyfinUserId:null}});
  assert.equal(await db.tasteCache.count({where:{userId:"a"}}),0);
});

test("fiches TMDB, notes, crédits et thématiques des films et séries",async()=>{
  const { movieDetails, tvDetails, personTitles } = await import("../src/modules/tmdb");
  const person = {id:123,name:"Ada"};
  const keyword = {id:2,name:"espace"};
  global.fetch = async input => {
    const url = new URL(String(input));
    if (url.pathname.includes("combined_credits")) return Response.json({
      cast:[{id:7,title:"Film",media_type:"movie"}], crew:[{id:8,name:"Série",media_type:"tv",job:"Creator"},{id:9,title:"Autre",job:"Producer"}],
    });
    assert.match(url.searchParams.get("append_to_response")!,/keywords,recommendations/);
    const tv = url.pathname.includes("/tv/");
    return Response.json({id:42,...(tv ? {name:"Série",created_by:[person]} : {title:"Film"}),vote_average:7.8,vote_count:201,
      keywords:tv?{results:[keyword]}:{keywords:[keyword]},belongs_to_collection:{id:3,name:"Trilogie"},
      recommendations:{results:[{id:2,title:"Suite"},{id:4,adult:true}]},credits:{cast:[person],crew:[]}});
  };
  const film = await movieDetails(42);
  const series = await tvDetails(42);
  assert.deepEqual([film.voteAverage,film.voteCount,film.collection?.id],[7.8,201,3]);
  assert.deepEqual(film.keywords,[keyword]);
  assert.deepEqual(series.keywords,[keyword]);
  assert.equal(series.crew[0].job,"Creator");
  assert.deepEqual(film.related.map(r=>r.tmdbId),[2]);
  assert.deepEqual((await personTitles(123,"crew")).map(r=>r.tmdbId),[8]);
  assert.deepEqual((await personTitles(123,"cast")).map(r=>r.tmdbId),[7]);
});
