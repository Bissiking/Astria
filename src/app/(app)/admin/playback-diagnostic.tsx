import { playbackCron } from "@/modules/wrapped/schedule";
import { db } from "@/lib/db";
import type { WorkflowTask } from "@/generated/prisma/client";

const date = new Intl.DateTimeFormat("fr-FR", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Paris" });
const kind = "AION_PLAYBACK";


export async function PlaybackDiagnostic({ latest, configured, cron }: {
  latest?: WorkflowTask; configured: boolean; cron?: string | null;
}) {
  const [last, stored, missing, uncertain] = await Promise.all([
    db.workflowTask.findFirst({ where: { kind, status: "DONE" }, orderBy: { updatedAt: "desc" } }),
    db.playbackSession.aggregate({ _count: true, _min: { sourceDate: true } }),
    db.playbackSession.count({ where: { OR: [
      { kind: "Movie", tmdbId: null },
      { kind: "Episode", OR: [{ seriesTmdbId: null }, { seasonNumber: null }, { episodeNumber: null }] },
    ] } }),
    db.playbackSession.count({ where: { startedAt: null } }),
  ]);
  const report = latest?.payload as { version?: string; invalid?: number; imported?: number; updated?: number; earliest?: string; failed?: number; metadataErrors?: number } | undefined;
  const previous = last?.payload as { earliest?: string } | undefined;
  const availability = !configured ? "Non configuré" : !latest || latest.status === "RUNNING" ? "À vérifier" :
    report?.version ? "Accessible · " + report.version : "Vérification en échec";
  const values = [
    ["Plugin au dernier contrôle", availability],
    ["Dernière synchronisation réussie", last ? date.format(last.updatedAt) : "Aucune"],
    ["Début du rapport disponible", (report?.version ? report : previous)?.earliest?.slice(0, 19) ?? "Inconnu"],
    ["Première séance conservée", stored._min.sourceDate?.slice(0, 19) ?? "Aucune"],
    ["Séances enregistrées", stored._count],
    ["Importées au dernier passage", report?.imported ?? "—"],
    ["Séances mises à jour", report?.updated ?? "—"],
    ["Rapprochements incomplets", missing],
    ["Heures locales sans instant certain", uncertain],
    ["Lignes illisibles", report?.invalid ?? "—"],
    ["Comptes en échec", report?.failed ?? "—"],
    ["Erreurs de métadonnées", report?.metadataErrors ?? "—"],
  ] as const;
  return <>
    {cron !== playbackCron && <p className="text-sm text-pending">Programmation attendue dans Aion chaque heure à la minute 30 (<code>{playbackCron}</code>).</p>}
    <dl className="space-y-2 text-sm">{values.map(([label, value]) => <div key={label} className="flex flex-wrap justify-between gap-x-3">
      <dt className="text-muted-foreground">{label}</dt><dd className="tabular-nums">{value}</dd>
    </div>)}</dl>
  </>;
}
