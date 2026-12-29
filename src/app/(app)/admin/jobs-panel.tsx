import Link from "next/link";
import { Check, ChevronRight, CircleAlert, Clock3, ExternalLink } from "lucide-react";
import { db } from "@/lib/db";
import { aionJobEnabled } from "@/modules/jobs/aion";
import { aionJobs, aionNodeConfigured } from "@/modules/jobs/aion-contract";
import { readAionJobs } from "@/modules/jobs/aion-status";
import { PlaybackDiagnostic } from "./playback-diagnostic";
import { RefreshJobs } from "./refresh-jobs";

const timeZone = "Europe/Paris";
const day = new Intl.DateTimeFormat("fr-FR", { dateStyle: "short", timeZone });
const time = new Intl.DateTimeFormat("fr-FR", { timeStyle: "short", timeZone });
const labels = { PENDING: "En attente", RUNNING: "En cours", DONE: "Terminé", FAILED: "Échec", CANCELLED: "Annulé" } as const;
const errors: Record<string, string> = {
  TASTE_TRENDS: "Tendances TMDB indisponibles. Les sélections précédentes sont conservées.",
  TASTE_INCOMPLETE: "Certains profils ont échoué. Reprise au prochain passage.",
  PLAYBACK_INVALID_ROWS: "Lignes illisibles dans le rapport. Les séances valides sont conservées et le lot sera relu.",
  PLAYBACK_VERSION: "Version incompatible. Playback Reporting 19.0.0.0 requis.",
  PLAYBACK_MISSING: "Playback Reporting absent ou inactif.",
  PLAYBACK_ACCESS: "Accès au rapport refusé par Jellyfin.",
  PLAYBACK_UNAVAILABLE: "API Jellyfin ou Playback Reporting indisponible.",
  PLAYBACK_FORMAT: "Réponse du plugin incompatible avec le contrat v19.",
  PLAYBACK_LINK: "Association de compte modifiée ou ambiguë.",
  PLAYBACK_ID: "Identifiant Jellyfin illisible.",
  PLAYBACK_INCOMPLETE: "Import incomplet. Reprise au prochain passage.",
  WATCH_INCOMPLETE: "Certaines lectures n’ont pas pu être actualisées. Les données précédentes de ces comptes sont conservées.",
  JELLYFIN_INCOMPLETE: "Jellyfin a renvoyé un inventaire incomplet.",
  JELLYFIN_UNAVAILABLE: "Jellyfin est indisponible.",
  JELLYFIN_TIMEOUT: "Jellyfin n’a pas répondu à temps.",
  RADARR_QUEUE_INCOMPLETE: "La file Radarr a changé pendant sa lecture.",
  RADARR_INVALID_RESPONSE: "Radarr a renvoyé un inventaire invalide.",
  UPSTREAM: "Le service n’a pas répondu correctement.",
  AION_EXECUTION_FAILED: "Le traitement a échoué. Consultez le journal dans Aion.",
  AION_LEASE_EXPIRED: "Exécution interrompue (bail expiré).",
  AION_LOCAL_QUEUE_RETIRED: "Ancien lancement local annulé lors du passage à Aion.",
};

function JobTime({ value }: { value: Date }) {
  const date = day.format(value);
  return <time dateTime={value.toISOString()}>{date === day.format(new Date()) ? "aujourd’hui" : `le ${date}`} à {time.format(value)}</time>;
}

export async function JobsPanel({ compact = false }: { compact?: boolean }) {
  const [jobs, snapshot, aion] = await Promise.all([
    Promise.all(aionJobs.filter((job) => !job.dryRun).map(async (job) => ({
      ...job,
      runs: await db.workflowTask.findMany({ where: { kind: job.kind, requestId: null }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 8 }),
    }))),
    db.jellyfinSnapshot.findUnique({ where: { scope: "global" }, select: { syncedAt: true } }),
    readAionJobs(),
  ]);

  const content = (
    <>
      <RefreshJobs pending={jobs.some(({ runs }) => runs[0]?.status === "RUNNING")
        || (aion.state === "connected" && [...aion.bySlug.values()].some((job) => ["pending", "queued", "running"].includes(job.status)))}
        monitor={aion.state !== "unconfigured"} />
      <div className="mt-2 space-y-2 text-xs text-muted-foreground">
        {!aionNodeConfigured() ? (
          <p>Découverte des jobs indisponible. Renseignez <code>AION_NODE_TOKEN</code> (32 caractères minimum) sur le serveur Astria, puis copiez-le dans la clé API du module dans Aion.</p>
        ) :
          aion.state === "unavailable" ? <p>État de la planification indisponible.</p> :
            aion.state === "unconfigured" ? <p>Planification gérée dans Aion.</p> : null}
        {aion.jobsUrl && <a className="portal-link flex w-fit items-center gap-1.5" href={aion.jobsUrl}>
          Ouvrir les jobs dans Aion <ExternalLink size={14} aria-hidden />
        </a>}
      </div>
      <div className={compact ? "mt-4 divide-y divide-border border-t border-border" : "mt-4 grid items-start gap-4 lg:grid-cols-2"}>
        {jobs.map(({ kind, slug, name, runs }) => {
          const remote = aion.state === "connected" ? aion.bySlug.get(slug) : undefined;
          const latest = runs.find((run) => run.lockedAt);
          const executedAt = latest?.lockedAt ? latest.createdAt : undefined;
          const result = latest?.payload as { deferred?: number; synced?: number; skipped?: number; failed?: number; titles?: number; episodes?: number; scopes?: number; completed?: number; dryRun?: boolean; runs?: number; imported?: number; downloading?: number; missing?: number } | undefined;
          const isJellyfin = kind === "AION_JELLYFIN";
          const isTaste = kind === "AION_TASTE";
          const isPlayback = kind === "AION_PLAYBACK";
          const isWatch = kind === "AION_WATCH";
          const isRadarr = kind === "AION_RADARR";
          const isCleanup = kind === "AION_CLEANUP";
          const configured = aionJobEnabled(kind);
          const state = latest?.status === "RUNNING" || remote?.status === "running" ? "RUNNING" :
            remote?.status === "pending" || remote?.status === "queued" ? "PENDING" : latest?.status;
          const StatusIcon = state === "DONE" ? Check : state === "FAILED" ? CircleAlert : Clock3;
          const status = !configured ? `${isJellyfin || isWatch || isPlayback ? "Jellyfin" : isTaste ? "TMDB" : "Radarr"} à configurer` :
            state === "DONE" && !isCleanup ? "Synchronisé" : state ? labels[state] : "Aucune exécution";
          const color = !configured ? "text-muted-foreground" : state === "FAILED" ? "text-failure" : state === "DONE" ? "text-available" :
            state === "RUNNING" || state === "PENDING" ? "text-pending" : "text-muted-foreground";
          const scheduled = remote?.schedule_source === "aion" && Boolean(remote.schedule_type);
          const nextRun = scheduled && remote.next_run_at && remote.next_run_at > new Date() ? remote.next_run_at : null;

          return (
            <section key={kind} id={isPlayback || isTaste ? slug : isWatch ? "lectures-jellyfin" : isJellyfin ? "index-jellyfin" : isRadarr ? "suivi-radarr" : "nettoyage"} className={compact ? "space-y-2 py-4 last:pb-0" : "portal-panel space-y-3 scroll-mt-24"}>
              <h3 className="font-semibold">{name}</h3>
              {(!compact || !isCleanup || state !== "DONE") && (
                <p className={`flex items-center gap-1.5 text-xs font-medium ${color}`}>
                  {configured && state && <StatusIcon size={14} aria-hidden />}{status}
                </p>
              )}
              {configured && aion.state === "connected" && (
                <p className="text-xs text-muted-foreground">
                  {!remote ? "Job à synchroniser dans Aion" : !remote.enabled ? "Désactivé dans Aion" :
                    nextRun ? <>Prochaine exécution <JobTime value={nextRun} /></> :
                      scheduled ? "Planifié dans Aion" : "Sans planification dans Aion"}
                </p>
              )}
              {remote?.last_status === "timeout" && <p className="text-xs text-failure">Dernier passage Aion en dépassement de délai.</p>}
              {executedAt && <p className="text-xs text-muted-foreground">Dernière exécution <JobTime value={executedAt} /></p>}
              {isJellyfin && snapshot && (!compact || state === "FAILED") && (
                <p className="text-xs text-muted-foreground">Dernier index valide <JobTime value={snapshot.syncedAt} /></p>
              )}
              {latest?.lastError && <p className="break-words text-xs text-failure">{errors[latest.lastError] ?? latest.lastError}</p>}
              {isPlayback && !compact && <PlaybackDiagnostic configured={configured} latest={latest}
                cron={remote?.cron_expression} />}
              {isTaste && !compact && <div className="space-y-2 text-sm text-muted-foreground">
                <p>Fréquence conseillée · toutes les 15 minutes, à 10, 25, 40 et 55.</p>
                {result?.synced != null && <p>{result.synced} actualisés · {result.skipped} inchangés · {result.deferred} reportés · {result.failed} en échec</p>}
              </div>}
              {!compact && !isPlayback && !isTaste && (state === "DONE" || (isWatch && Boolean(result?.failed))) && result && (
                <p className="text-sm leading-relaxed text-muted-foreground">
                  {isWatch ? `${result.synced} comptes actualisés · ${result.skipped} déjà à jour · ${result.failed} en échec` :
                    isJellyfin ? `${result.titles} titres, ${result.episodes} épisodes, ${result.scopes} périmètre(s), ${result.completed} demande(s) terminée(s).` :
                    isRadarr ? `${result.titles} films examinés · ${result.imported} importés, ${result.downloading} en téléchargement et ${result.missing} sans fichier ni téléchargement actif.` :
                    `${result.dryRun ? "Simulation" : "Nettoyage"} · ${result.runs} exécution(s) ${result.dryRun ? "éligibles" : "supprimées"}.`}
                </p>
              )}
              {compact && isCleanup && (
                <Link className="portal-link flex w-fit items-center gap-1.5 pt-1" href="/admin?section=jobs#nettoyage" prefetch={false}>
                  Voir le journal <ChevronRight size={14} aria-hidden />
                </Link>
              )}
              {!compact && (
                <div className="border-t border-border pt-3">
                  <h4 className="text-sm font-medium">Journal</h4>
                  {runs.length ? <ul className="mt-1 divide-y divide-border text-sm">
                    {runs.map((run) => (
                      <li key={run.id} className="flex flex-wrap justify-between gap-x-3 gap-y-1 py-2">
                        <span className="text-muted-foreground"><JobTime value={run.createdAt} /></span>
                        <span className={run.status === "FAILED" ? "text-failure" : undefined}>
                          {isCleanup && (run.payload as { dryRun?: boolean }).dryRun && "Simulation · "}{labels[run.status]}
                        </span>
                        {run.lastError && <p className="w-full break-words text-xs text-muted-foreground">{errors[run.lastError] ?? run.lastError}</p>}
                      </li>
                    ))}
                  </ul> : <p className="mt-2 text-sm text-muted-foreground">Le journal est vide.</p>}
                </div>
              )}
            </section>
          );
        })}
      </div>
    </>
  );

  return compact ? (
    <aside id="jobs-aion" aria-labelledby="jobs-title" className="portal-panel">
      <h2 id="jobs-title" className="portal-section-title">Jobs Aion</h2>
      {content}
    </aside>
  ) : (
    <section id="jobs-aion" aria-labelledby="jobs-title" className="scroll-mt-24">
      <h2 id="jobs-title" className="portal-section-title">Jobs Aion</h2>
      {content}
    </section>
  );
}
