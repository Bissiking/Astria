import { aionJobDescription, aionJobs, aionResponse, requireAionNode } from "@/modules/jobs/aion-contract";

export function GET(request: Request) {
  return requireAionNode(request) ?? aionResponse({ jobs: aionJobs.map(aionJobDescription) });
}
