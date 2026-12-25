import { db } from "@/lib/db";
import { integrationConfigured } from "@/lib/env";
import type { Prisma } from "@/generated/prisma/client";
import { jellyfinConfigured } from "@/modules/jellyfin/client";
import { syncPlayback } from "@/modules/wrapped/sync";
import { syncLinkedAccounts } from "@/modules/jellyfin/watch";
import { syncJellyfinLibrary } from "@/modules/jellyfin/sync";
import { syncRadarrMovies } from "@/modules/integrations/radarr";

const DAY = 86_400_000;
const LEASE = 2 * 3_600_000;
const FINISHED_RETENTION = 30 * DAY;

const locks = {
  AION_JELLYFIN: 1,
  AION_CLEANUP: 2,
  AION_RADARR: 3,
  AION_WATCH: 4,
  AION_PLAYBACK: 5,
} as const;

export type AionJob = keyof typeof locks;

async function jobLock(tx: Prisma.TransactionClient, kind: AionJob) {
  await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(726420, ${locks[kind]}::int)`;
}

export function aionJobEnabled(kind: AionJob) {
  if (kind === "AION_JELLYFIN" || kind === "AION_WATCH" || kind === "AION_PLAYBACK") return jellyfinConfigured();
  if (kind === "AION_RADARR") return integrationConfigured("radarr");
  return true;
}

export async function cleanupAionData(dryRun: boolean, now = new Date(), tx: Prisma.TransactionClient = db) {
  const criteria = {
    requestId: null, kind: { in: Object.keys(locks) },
    status: { in: ["DONE", "FAILED", "CANCELLED"] },
    updatedAt: { lt: new Date(now.getTime() - FINISHED_RETENTION) },
  } satisfies Prisma.WorkflowTaskWhereInput;
  const expiredLease = { key: "queue.lease", updatedAt: { lt: new Date(now.getTime() - DAY) } };
  const last = await Promise.all(Object.keys(locks).flatMap((kind) => [undefined, "DONE" as const].map((status) =>
    tx.workflowTask.findFirst({ where: { kind, requestId: null, status }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], select: { id: true } }),
  )));
  const oldRuns = { ...criteria, id: { notIn: last.flatMap((run) => run ? [run.id] : []) } };
  const [runs, leases] = dryRun
    ? await Promise.all([tx.workflowTask.count({ where: oldRuns }), tx.setting.count({ where: expiredLease })])
    : await Promise.all([tx.workflowTask.deleteMany({ where: oldRuns }), tx.setting.deleteMany({ where: expiredLease })]).then(([a, b]) => [a.count, b.count]);
  return { dryRun, runs, leases };
}

/** Appelé à la demande par Aion. Le bail protège aussi contre les appels HTTP concurrents. */
export async function executeAionJob(kind: AionJob, dryRun = false) {
  if (!aionJobEnabled(kind)) return { status: "disabled" as const };
  const task = await db.$transaction(async (tx) => {
    await jobLock(tx, kind);
    const now = new Date();
    await tx.workflowTask.updateMany({
      where: { kind, status: "RUNNING", lockedAt: { lt: new Date(now.getTime() - LEASE) }, requestId: null },
      data: { status: "FAILED", lastError: "AION_LEASE_EXPIRED" },
    });
    if (await tx.workflowTask.count({ where: { kind, requestId: null, status: "RUNNING" } })) return null;
    return tx.workflowTask.create({
      data: { kind, status: "RUNNING", lockedAt: now, attempts: 1, maxAttempts: 1, payload: { dryRun } },
    });
  });
  if (!task) return { status: "busy" as const };
  try {
    const result = kind === "AION_JELLYFIN"
      ? await syncJellyfinLibrary({ taskId: task.id })
      : kind === "AION_PLAYBACK" ? await syncPlayback(task.id)
      : kind === "AION_WATCH" ? await syncLinkedAccounts(task.id)
      : kind === "AION_RADARR" ? await syncRadarrMovies(task.id)
      : await db.$transaction(async (tx) => {
        await jobLock(tx, kind);
        const live = await tx.workflowTask.findUnique({ where: { id: task.id }, select: { status: true } });
        if (live?.status !== "RUNNING") throw new Error("Bail de nettoyage expiré");
        const result = await cleanupAionData(dryRun, new Date(), tx);
        await tx.workflowTask.update({ where: { id: task.id }, data: { status: "DONE", payload: result } });
        return result;
      });
    return { executionId: task.id, startedAt: task.createdAt, status: "success" as const, result };
  } catch (error) {
    // Ne pas journaliser une URL, une clé ou le contenu brut d'une réponse.
    const code = error instanceof Error && "code" in error && typeof error.code === "string" ? error.code : "AION_EXECUTION_FAILED";
    await db.workflowTask.updateMany({ where: { id: task.id, status: "RUNNING" }, data: { status: "FAILED", lastError: code } });
    return { executionId: task.id, startedAt: task.createdAt, status: "failed" as const, code };
  }
}
