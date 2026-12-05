import { aionJobDescription, aionJobs, aionResponse, requireAionNode } from "@/modules/jobs/aion-contract";

export async function GET(request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const denied = requireAionNode(request);
  if (denied) return denied;
  const { slug } = await params;
  const job = aionJobs.find((entry) => entry.slug === slug);
  return job ? aionResponse(aionJobDescription(job)) : aionResponse({ detail: "Job inconnu." }, 404);
}
