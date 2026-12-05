export type MovieProgress =
  | { kind: "downloading" }
  | { kind: "waiting-index" }
  | { kind: "scheduled"; expectedAt: string };

const day = new Intl.DateTimeFormat("fr-FR", {
  timeZone: "Europe/Paris", weekday: "long", day: "numeric", month: "long",
});

export function movieProgressLabel(progress: MovieProgress): string {
  if (progress.kind === "downloading") return "En téléchargement";
  if (progress.kind === "waiting-index") return "Vérification Jellyfin en attente";
  return `Disponibilité estimée ${day.format(new Date(progress.expectedAt))} à 7 h`;
}
