import { executeAionJob } from "@/modules/jobs/aion";
import { aionJobs, aionResponse, requireAionNode } from "@/modules/jobs/aion-contract";

export const maxDuration = 600;

export async function POST(request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const denied = requireAionNode(request);
  if (denied) return denied;
  const { slug } = await params;
  const job = aionJobs.find((entry) => entry.slug === slug);
  if (!job) return aionResponse({ detail: "Job inconnu." }, 404);

  try {
    const execution = await executeAionJob(job.kind, job.dryRun);
    if (execution.status === "busy" || execution.status === "disabled") {
      return aionResponse({
        status: "failed", exit_code: 1,
        message: execution.status === "busy" ? "Une exécution est déjà en cours." : "Intégration à configurer dans Astria.",
      }, 409);
    }

    const details = execution.status === "success" ? execution.result : { code: execution.code };
    const message = execution.status === "success" ? "Exécution terminée." : execution.code;
    return aionResponse({
      execution_id: execution.executionId,
      status: execution.status,
      exit_code: execution.status === "success" ? 0 : 1,
      message,
      ...details,
      logs: [
        { timestamp: execution.startedAt.toISOString(), level: "info", message: `${job.name} démarré par Aion.` },
        { timestamp: new Date().toISOString(), level: execution.status === "success" ? "info" : "error", message: JSON.stringify(details) },
      ],
    }, execution.status === "success" ? 200 : 500);
  } catch {
    return aionResponse({ status: "failed", exit_code: 1, message: "AION_EXECUTION_FAILED" }, 500);
  }
}
