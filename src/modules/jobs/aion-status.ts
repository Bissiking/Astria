import { z } from "zod";
import { env } from "@/lib/env";

const aionJobState = z.object({
  slug: z.string(),
  module_id: z.number().int(),
  enabled: z.boolean(),
  status: z.string(),
  last_status: z.string().nullable(),
  schedule_source: z.string(),
  cron_expression: z.string().nullish(),
  schedule_type: z.string().nullable(),
  next_run_at: z.string()
    .transform((value) => new Date(/(?:Z|[+-]\d{2}:\d{2})$/i.test(value) ? value : `${value}Z`))
    .pipe(z.date()).nullable(),
});

export async function readAionJobs() {
  const { AION_URL, AION_NODE_ID, AION_STATUS_API_KEY } = env();
  const url = z.url({ protocol: /^https?$/ }).safeParse(AION_URL);
  const base = url.success ? new URL(url.data) : null;
  const origin = base && !base.username && !base.password ? base.origin : undefined;
  const jobsUrl = origin ? `${origin}/admin` : undefined;
  if (!origin || !AION_NODE_ID || !AION_STATUS_API_KEY) return { jobsUrl, state: "unconfigured" } as const;
  try {
    const response = await fetch(`${origin}/api/v1/jobs?node_id=${AION_NODE_ID}`, {
      headers: { "X-Aion-API-Key": AION_STATUS_API_KEY, Accept: "application/json" },
      redirect: "error", cache: "no-store", signal: AbortSignal.timeout(2500),
    });
    if (!response.ok) return { jobsUrl, state: "unavailable" } as const;
    const jobs = aionJobState.array().parse(await response.json());
    const bySlug = new Map(jobs.filter((job) => job.module_id === Number(AION_NODE_ID)).map((job) => [job.slug, job]));
    return { jobsUrl, state: "connected", bySlug } as const;
  } catch {
    return { jobsUrl, state: "unavailable" } as const;
  }
}
