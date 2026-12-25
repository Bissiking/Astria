import { z } from "zod";
import { env } from "@/lib/env";
import { jellyfinAuthHeaders } from "@/modules/jellyfin/client";
import { parsePlaybackDate, sourceZone } from "./time";

export class PlaybackError extends Error {
  constructor(readonly code: string) { super(code); }
}

export function guid(value: string) {
  const id = value.toLowerCase().replaceAll("-", "");
  if (!/^[a-f0-9]{32}$/.test(id)) throw new PlaybackError("PLAYBACK_ID");
  return id;
}

async function jellyfinJson(path: string, query?: string): Promise<unknown> {
  const base = env().JELLYFIN_URL.replace(/\/+$/, "");
  try {
    const response = await fetch(base + path, {
      method: query ? "POST" : "GET",
      headers: { ...jellyfinAuthHeaders(), Accept: "application/json", "Content-Type": "application/json" },
      body: query ? JSON.stringify({ CustomQueryString: query, ReplaceUserId: false }) : undefined,
      signal: AbortSignal.timeout(20000), redirect: "error", cache: "no-store",
    });
    if (response.status === 401 || response.status === 403) throw new PlaybackError("PLAYBACK_ACCESS");
    if (!response.ok) throw new PlaybackError("PLAYBACK_UNAVAILABLE");
    return await response.json();
  } catch (error) {
    if (error instanceof PlaybackError) throw error;
    throw new PlaybackError("PLAYBACK_UNAVAILABLE");
  }
}

// Orthographe du dictionnaire renvoyé par PlaybackReportingActivityController v19.
const table = z.object({ colums: z.array(z.string()), results: z.array(z.array(z.string())), message: z.string() });
async function select(sql: string, columns: string[]) {
  const parsed = table.safeParse(await jellyfinJson("/user_usage_stats/submit_custom_query", sql));
  if (!parsed.success) throw new PlaybackError("PLAYBACK_FORMAT");
  const { colums, results, message } = parsed.data;
  if (!results.length && !colums.length && message.startsWith("Query executed, no data returned.")) return [];
  if (message || colums.length !== columns.length || columns.some((c, i) => c !== colums[i]) ||
      results.some((row) => row.length !== columns.length)) throw new PlaybackError("PLAYBACK_FORMAT");
  return results;
}

const types = "ItemType IN ('Movie','Episode')";
const plugins = z.array(z.object({ Id: z.string(), Version: z.string(), Status: z.string() }));
export async function inspectReporting() {
  const parsed = plugins.safeParse(await jellyfinJson("/Plugins"));
  if (!parsed.success) throw new PlaybackError("PLAYBACK_FORMAT");
  const active = parsed.data.find((p) => p.Id.toLowerCase().replaceAll("-", "") === "5c53438191a343cb907a35aa02eb9d2c" && p.Status === "Active");
  if (!active) throw new PlaybackError("PLAYBACK_MISSING");
  if (active.Version !== "19.0.0.0") throw new PlaybackError("PLAYBACK_VERSION");
  const [row] = await select(`SELECT COALESCE(MAX(rowid),0) AS lastrow, COALESCE(MIN(DateCreated),'') AS earliest,
    COUNT(UserId || ItemId || ItemName || PlayDuration) AS checked FROM PlaybackActivity WHERE ${types}`,
    ["lastrow", "earliest", "checked"]);
  if (!row || !/^\d+$/.test(row[0])) throw new PlaybackError("PLAYBACK_FORMAT");
  // Une date ancienne corrompue ne doit pas bloquer les autres comptes.
  return { high: BigInt(row[0]), earliest: /^\d{4}-\d\d-\d\d[ T]\d\d:\d\d:\d\d/.test(row[1]) ? row[1].slice(0, 19) : null, version: active.Version };
}

const columns = ["seq", "stamp", "owner", "media", "kind", "title", "seconds"];
const pageSize = 500;

// Seuls des entiers, un GUID validé et un seuil numérique interne entrent dans le SELECT.
export async function* readSessions(owner: string, high: bigint, previous?: { lastRow: bigint; syncedAt: Date }) {
  const id = guid(owner);
  const since = previous && new Date(previous.syncedAt.getTime() - 48 * 3600000).toISOString().slice(0, 10);
  const changes = previous ? ` AND (rowid > ${previous.lastRow} OR DateCreated >= '${since}')` : "";
  let after = BigInt(0);
  while (after < high) {
    const rows = await select(`SELECT rowid AS seq, DateCreated AS stamp, UserId AS owner, ItemId AS media,
      ItemType AS kind, COALESCE(ItemName,'') AS title, PlayDuration AS seconds
      FROM PlaybackActivity WHERE ${types} AND lower(replace(UserId,'-','')) = '${id}'
      AND rowid > ${after} AND rowid <= ${high}${changes} ORDER BY rowid LIMIT ${pageSize}`, columns);
    if (!rows.length) break;
    let invalid = 0;
    const valid = rows.flatMap(([seq, sourceDate, user, media, kind, title, seconds]) => {
      if (!/^\d+$/.test(seq) || BigInt(seq) <= after || BigInt(seq) > high || guid(user) !== id ||
          !["Movie", "Episode"].includes(kind)) {
        throw new PlaybackError("PLAYBACK_FORMAT");
      }
      after = BigInt(seq);
      try {
        if (!/^\d+$/.test(seconds) || Number(seconds) > 2147483647) throw new RangeError();
        return [{ sourceDate, sourceZone, startedAt: parsePlaybackDate(sourceDate), jellyfinItemId: guid(media),
          kind, title, durationSeconds: Number(seconds) }];
      } catch {
        invalid++;
        return [];
      }
    });
    yield { valid, invalid };
  }
}

const itemSchema = z.object({
  Id: z.string(), Type: z.string(), Name: z.string().optional(), Genres: z.array(z.string()).nullish(),
  ProviderIds: z.record(z.string(), z.string()).nullish(), SeriesId: z.string().nullish(),
  SeriesName: z.string().nullish(), ParentIndexNumber: z.number().int().nullish(), IndexNumber: z.number().int().nullish(),
});
export type Item = z.infer<typeof itemSchema>;

export async function readItems(owner: string, ids: string[]) {
  const params = new URLSearchParams({
    UserId: guid(owner), Ids: ids.map(guid).join(","), Fields: "ProviderIds,Genres",
    EnableImages: "false", EnableUserData: "false", Recursive: "true", Limit: String(ids.length),
  });
  const result = z.object({ Items: z.array(itemSchema) }).parse(await jellyfinJson("/Items?" + params));
  return result.Items.filter((item) => ids.includes(guid(item.Id)));
}
