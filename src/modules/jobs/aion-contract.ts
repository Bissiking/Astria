import { createHash, timingSafeEqual } from "node:crypto";
import { tasteCron } from "@/modules/taste/sync";
import { playbackCron, playbackSlug } from "@/modules/wrapped/schedule";
import { version } from "../../../package.json";
import { env } from "@/lib/env";
import { aionJobEnabled, type AionJob } from "./aion";

export const aionJobs = [
  { slug: "jellyfin-index", kind: "AION_JELLYFIN", name: "Index Jellyfin", description: "Indexe les films, séries et épisodes par périmètre et confirme la disponibilité des demandes.", timeout: 600, dryRun: false },
  { slug: "jellyfin-watch", kind: "AION_WATCH", name: "Lectures Jellyfin", description: "Actualise les lectures des comptes actifs reliés à Jellyfin.", timeout: 600, dryRun: false },
  { slug: playbackSlug, kind: "AION_PLAYBACK", name: "Séances Playback Reporting", description: "Import des séances pour Astria Wrapped. À programmer chaque heure à la minute 30.", timeout: 600, dryRun: false },
  { slug: "taste-profile-sync", kind: "AION_TASTE", name: "Recommandations Pour vous", description: "Prépare les sélections personnalisées toutes les 15 minutes et conserve le dernier résultat valide.", timeout: 600, dryRun: false },
  { slug: "radarr-movies", kind: "AION_RADARR", name: "Suivi des films Radarr", description: "Observe les téléchargements et imports de films dans Radarr.", timeout: 300, dryRun: false },
  { slug: "cleanup", kind: "AION_CLEANUP", name: "Nettoyage des données", description: "Supprime les anciens journaux de jobs.", timeout: 60, dryRun: false },
  { slug: "cleanup-preview", kind: "AION_CLEANUP", name: "Simulation du nettoyage", description: "Compte les données éligibles à la suppression.", timeout: 60, dryRun: true },
] as const satisfies readonly {
  slug: string; kind: AionJob; name: string; description: string; timeout: number; dryRun: boolean;
}[];

export const aionManifest = {
  aion_api_version: "1.0",
  module: { name: "astria", version },
  capabilities: {
    jobs: true, manual_execution: true, stop_execution: false, logs: true,
    scheduling: true, execution_history: false, parameters: false,
  },
};

export function aionJobDescription(job: (typeof aionJobs)[number]) {
  return {
    slug: job.slug,
    name: job.name,
    description: job.description,
    endpoint: `/api/aion/jobs/${job.slug}/start`,
    http_method: "POST",
    timeout_seconds: job.timeout,
    enabled: aionJobEnabled(job.kind),
    supports_manual_run: true,
    supports_stop: false,
    supports_schedule: !job.dryRun,
    ...(job.kind === "AION_TASTE" ? { cron_expression: tasteCron } : {}),
    ...(job.kind === "AION_PLAYBACK" ? { cron_expression: playbackCron } : {}),
  };
}

export function aionNodeConfigured() {
  return env().AION_NODE_TOKEN.length >= 32;
}

export function aionResponse(data: object, status = 200) {
  return Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
}

export function requireAionNode(request: Request) {
  const hash = (value: string) => createHash("sha256").update(value).digest();
  if (!aionNodeConfigured() || !timingSafeEqual(hash(request.headers.get("authorization") ?? ""), hash(`Bearer ${env().AION_NODE_TOKEN}`))) {
    return aionResponse({ detail: "Jeton du nœud invalide." }, 401);
  }
}
