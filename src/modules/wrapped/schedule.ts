import { z } from "zod";

export const playbackSlug = "jellyfin-playback-sync";
export const playbackCron = "30 * * * *";

const job = z.object({
  id: z.number().int().positive(), module_id: z.number().int(), slug: z.string(),
  endpoint: z.string(), enabled: z.boolean(), supports_schedule: z.boolean(),
  schedule_type: z.string().nullable(), cron_expression: z.string().nullable(),
  next_run_at: z.string().nullable(),
});

// Action d'exploitation explicite. La clé de consultation du portail ne reçoit aucun droit supplémentaire.
export async function schedulePlayback(origin: string, node: string, token: string) {
  const url = new URL(origin);
  if (!["http:", "https:"].includes(url.protocol) || url.username || url.password || !/^[1-9]\d*$/.test(node) || !token) {
    throw new Error("AION_CONFIG");
  }
  async function request(path: string, body?: object): Promise<unknown> {
    const response = await fetch(url.origin + "/api/v1/jobs" + path, {
      method: body ? "POST" : "GET",
      headers: { "X-Aion-API-Key": token, "Content-Type": "application/json" },
      body: body && JSON.stringify(body), redirect: "error", signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) throw new Error("AION_HTTP_" + response.status);
    return response.json();
  }
  const matches = job.array().parse(await request("?node_id=" + node))
    .filter((entry) => entry.module_id === Number(node) && entry.slug === playbackSlug);
  const target = matches[0];
  if (matches.length !== 1 || !target.enabled || !target.supports_schedule || target.endpoint !== `/api/aion/jobs/${playbackSlug}/start`) {
    throw new Error("AION_SYNC_REQUIRED");
  }
  if (target.schedule_type === "cron" && target.cron_expression === playbackCron && target.next_run_at) return target.next_run_at;
  const saved = job.parse(await request("/" + target.id + "/schedule", {
    schedule_type: "cron", cron_expression: playbackCron, concurrency_policy: "forbid", misfire_policy: "run_immediately",
  }));
  if (saved.id !== target.id || saved.schedule_type !== "cron" || saved.cron_expression !== playbackCron || !saved.next_run_at) {
    throw new Error("AION_SCHEDULE_UNCONFIRMED");
  }
  return saved.next_run_at;
}
