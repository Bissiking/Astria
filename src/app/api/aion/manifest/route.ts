import { aionManifest, aionResponse, requireAionNode } from "@/modules/jobs/aion-contract";

export function GET(request: Request) {
  return requireAionNode(request) ?? aionResponse(aionManifest);
}
