import { db } from "@/lib/db";
import { requireIdentity } from "@/modules/auth/session";
import { can, autoApproveFrom, combinePermissions } from "@/modules/permissions";
import { redirect } from "next/navigation";
import { env } from "@/lib/env";
import { requestPolicy, activeWhere, isVip } from "@/modules/requests/policy";
import { arrOptions, arrSettingsSchema, type ArrKind } from "@/modules/integrations/config";
import { integrationConfigured } from "@/lib/env";
import { qbittorrentStatus, type QbittorrentStatus } from "@/modules/qbittorrent/client";
import { ActionForm } from "@/components/action-form";
import { RequestStatusBadge } from "@/components/requests/status-badge";
import { savePolicy, saveUser, saveArr, checkIntegration, saveNotifications, saveFileBrowser, decideRequest, runQueue, sendToArr } from "./actions";

export const metadata = { title: "Administration" };
const date = (value: Date) => new Intl.DateTimeFormat("fr-FR", { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Paris" }).format(value);

export default async function AdminPage() {
  const identity = await requireIdentity();
  const [settings, usersAllowed, requestsAllowed] = await Promise.all([can(identity, "settings.manage"), can(identity, "admin"), can(identity, "requests.manageAll")]);
  if (!settings && !usersAllowed && !requestsAllowed) redirect("/forbidden");
  const [policy, users, media, games, integrations, notifySetting, rolePermissions] = await Promise.all([
    requestPolicy(),
    usersAllowed
      ? db.user.findMany({
          orderBy: { createdAt: "desc" },
          take: 200,
          include: {
            userPermissions: { select: { permissionKey: true, granted: true } },
            roleMappings: { select: { role: true } },
          },
        })
      : [],
    requestsAllowed ? db.request.findMany({ where: activeWhere, orderBy: [{ priority: "desc" }, { createdAt: "asc" }], take: 100, include: { user: { select: { name: true, roles: true, isVip: true } } } }) : [],
    requestsAllowed ? db.gameRequest.findMany({ where: activeWhere, orderBy: [{ priority: "desc" }, { createdAt: "asc" }], take: 100, include: { user: { select: { name: true, roles: true, isVip: true } } } }) : [],
    settings ? db.integration.findMany() : [],
    settings ? db.setting.findUnique({ where: { key: "notifications.gotify" } }) : null,
    usersAllowed ? db.rolePermission.findMany({ select: { role: true, permissionKey: true } }) : [],
  ]);
  const e = env();
  const notification = (notifySetting?.value ?? {}) as Record<string, boolean>;
  const fileBrowser = (integrations.find((i) => i.kind === "FILEBROWSER")?.settings ?? {}) as Record<string, string>;
  const queue = [...media.map((r) => ({ ...r, kind: "media" as const, scope: r.mediaType === "MOVIE" ? "Film" : r.mediaType === "ALBUM" ? "Album" : r.scopeKey === "all" ? "Toutes les saisons" : `Saison ${r.requestedSeasons.join(", ")}` })), ...games.map((r) => ({ ...r, kind: "game" as const, scope: r.platformName }))].sort((a, b) => b.priority - a.priority || a.createdAt.getTime() - b.createdAt.getTime());
  // Permissions par rôle, lues une seule fois : l'état de la case à cocher est l'état effectif.
  const permissionsByRole = new Map<string, string[]>();
  for (const { role, permissionKey } of rolePermissions) {
    permissionsByRole.set(role, [...(permissionsByRole.get(role) ?? []), permissionKey]);
  }
  const autoApproveOf = (user: (typeof users)[number]): boolean => {
    const roles = [...new Set([...user.roles, ...user.roleMappings.map((m) => m.role)])];
    const roleKeys = roles.flatMap((role) => permissionsByRole.get(role) ?? []);
    return autoApproveFrom(combinePermissions(roleKeys, user.userPermissions));
  };
  return <div className="page-shell">
    <h1 className="font-display text-3xl font-bold">Administration</h1>
    <p className="mt-3 text-muted-foreground">Comptes, file de demandes et connexions d’Astria.</p>
    <nav aria-label="Sections de l’administration" className="my-6 flex flex-wrap gap-x-5 gap-y-3 text-sm text-accent-foreground">
      {requestsAllowed && <a href="#queue">Demandes</a>}{usersAllowed && <a href="#users">Utilisateurs</a>}{settings && <><a href="#policy">Quotas et attente</a><a href="#integrations">Sonarr, Radarr et Lidarr</a><a href="#qbittorrent">qBittorrent</a><a href="#notifications">Notifications</a><a href="#filebrowser">FileBrowser Quantum</a></>}
    </nav>
    {requestsAllowed && <section id="queue" className="settings-section scroll-mt-32"><h2 className="font-display text-xl font-semibold">File de demandes</h2>
      <p className="text-sm text-muted-foreground">VIP, normales, puis séries complètes. À priorité égale, les plus anciennes passent en premier. Jusqu’à 100 demandes par catégorie affichées.</p>
      {!queue.length ? <p className="text-sm text-muted-foreground">Aucune demande en cours.</p> : <ul className="divide-y divide-border">{queue.map((r) => <li key={r.id} className="space-y-3 py-5">
        <div className="flex flex-wrap justify-between gap-3"><div className="min-w-0"><p className="break-words font-medium">{r.title}</p><p className="text-xs text-muted-foreground">{r.scope} · <span className={isVip(r.user.roles, r.user.isVip) ? "font-semibold text-amber-700 dark:text-[#D4AF37]" : undefined}>{r.user.name || "Compte"}</span> · {date(r.createdAt)} · {r.priority === 10 ? "Basse" : r.priority >= 200 ? "VIP" : "Normale"}</p></div><RequestStatusBadge status={r.status} /></div>
        <ActionForm action={decideRequest} submitLabel="Appliquer la décision"><input name="id" value={r.id} type="hidden" /><input name="kind" value={r.kind} type="hidden" /><div className="grid gap-3 sm:grid-cols-2"><label className="form-label">Décision<select name="status" className="form-input">{r.status === "PENDING" && <option value="APPROVED">Approuver</option>}<option value="AVAILABLE">Marquer disponible / terminer</option><option value="REJECTED">Refuser</option></select></label><label className="form-label">Motif (obligatoire pour refuser)<input name="reason" className="form-input" maxLength={500} /></label></div></ActionForm>
        {r.kind === "media" && ["APPROVED", "ERROR"].includes(r.status) && <ActionForm action={sendToArr} submitLabel="Envoyer vers Sonarr / Radarr / Lidarr"><input type="hidden" name="id" value={r.id} /></ActionForm>}
      </li>)}</ul>}
    </section>}
    {usersAllowed && <section id="users" className="settings-section scroll-mt-32"><h2 className="font-display text-xl font-semibold">Gestion des utilisateurs</h2>
      <p className="text-sm text-muted-foreground">200 comptes les plus récents. Les rôles d’administration restent gérés par Kyros. Vérifiez l’identité du propriétaire avant de relier un compte Jellyfin.</p>
      <ul className="divide-y divide-border">{users.map((user) => <li key={user.id} className="py-5"><details><summary className="cursor-pointer break-words py-2 font-medium"><span className={isVip(user.roles, user.isVip) ? "text-amber-700 dark:text-[#D4AF37]" : undefined}>{user.name || user.nickname || "Compte"}</span> <span className="text-sm font-normal text-muted-foreground">{user.email} · {user.isActive ? "Actif" : "Désactivé"}{isVip(user.roles, user.isVip) ? " · VIP" : ""}</span></summary><ActionForm action={saveUser} className="mt-4 space-y-4">
        <input type="hidden" name="id" value={user.id} /><div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <label className="form-label">Accès<select className="form-input" name="isActive" defaultValue={String(user.isActive)}><option value="true">Actif</option><option value="false">Désactivé</option></select></label>
          <label className="form-label">Priorité{isVip(user.roles) ? <><input type="hidden" name="isVip" value={String(user.isVip)} /><select className="form-input" value="true" disabled><option value="true">VIP (rôle Kyros)</option></select></> : <select className="form-input" name="isVip" defaultValue={String(user.isVip)}><option value="false">Standard</option><option value="true">VIP</option></select>}</label>
          <label className="form-label">Quota individuel<input className="form-input" name="requestLimit" type="number" min={1} max={100} defaultValue={user.requestLimit ?? ""} placeholder="Quota du groupe" /></label>
          <label className="form-label"><span>Identifiant Jellyfin <span className="text-muted-foreground">(repli de l’association automatique)</span></span><input className="form-input" name="jellyfinUserId" defaultValue={user.jellyfinUserId ?? ""} maxLength={36} placeholder="UUID du compte vérifié" /></label>
        </div>
        <label className="flex items-center gap-3 text-sm">
          <input type="checkbox" name="autoApprove" defaultChecked={autoApproveOf(user)} />
          Approuver automatiquement ses demandes
        </label>
        <p className="text-xs text-muted-foreground">Option individuelle : elle prime sur les rôles Kyros, dans les deux sens.</p>
      </ActionForm></details></li>)}</ul>
    </section>}
    {settings && <>
      <section id="policy" className="settings-section scroll-mt-32"><h2 className="font-display text-xl font-semibold">Quotas et demandes différées</h2>
        <ActionForm action={savePolicy}><div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <label className="form-label">Demandes simultanées / compte<input className="form-input" name="activeLimit" type="number" min={1} max={100} defaultValue={policy.activeLimit} required /></label>
          <label className="form-label">Demandes simultanées / VIP<input className="form-input" name="vipActiveLimit" type="number" min={1} max={100} defaultValue={policy.vipActiveLimit} required /></label>
          <label className="form-label">Attente entre promotions (jours)<input className="form-input" name="cooldownDays" type="number" min={0} max={90} defaultValue={policy.cooldownDays} required /></label>
          <label className="form-label">Charge maximale pour promouvoir<input className="form-input" name="maxQueueLoad" type="number" min={1} max={10000} defaultValue={policy.maxQueueLoad} required /></label>
        </div></ActionForm>
        <p className="text-sm text-muted-foreground">La charge compte les demandes de films, séries et jeux non clôturées. Un favori est promu au maximum par compte et par délai.</p>
        <p className="text-sm text-muted-foreground">Exécution planifiée : {e.QUEUE_CRON_SECRET.length >= 32 ? "clé serveur configurée" : "clé QUEUE_CRON_SECRET à configurer"}. Le planificateur doit appeler l’endpoint de la file ; le bouton permet un traitement immédiat des favoris éligibles.</p>
        <ActionForm action={runQueue} submitLabel="Traiter les favoris éligibles" />
      </section>
      <section id="integrations" className="settings-section scroll-mt-32"><h2 className="font-display text-xl font-semibold">Sonarr, Radarr et Lidarr</h2>
        <p className="text-sm text-muted-foreground">Les adresses et clés API sont configurées sur le serveur. Les profils et dossiers sont vérifiés auprès de chaque service avant l’enregistrement.</p>
        <div className="grid gap-8 lg:grid-cols-2">{(["RADARR", "SONARR", "LIDARR"] as ArrKind[]).map((kind) => <ArrForm key={kind} kind={kind} settings={integrations.find((i) => i.kind === kind)?.settings} health={integrations.find((i) => i.kind === kind)?.health ?? "UNKNOWN"} />)}</div>
        <div className="space-y-3 border-t border-border pt-5"><h3 className="font-semibold">RomM</h3><label className="form-label">Adresse API<input className="form-input" value={e.ROMM_URL} readOnly placeholder="ROMM_URL" /></label><p className="text-xs text-muted-foreground">Clé API : {e.ROMM_API_KEY ? "Configurée" : "Manquante"}</p><p className="text-sm text-muted-foreground">Authentification serveur : ROMM_API_KEY (clé API Bearer). Les demandes de jeux restent à traiter manuellement dans RomM.</p><ActionForm action={checkIntegration} submitLabel="Vérifier RomM"><input type="hidden" name="kind" value="ROMM" /></ActionForm></div>
      </section>
      <QbittorrentPanel health={integrations.find((i) => i.kind === "QBITTORRENT")?.health ?? "UNKNOWN"} />
      <section id="notifications" className="settings-section scroll-mt-32"><h2 className="font-display text-xl font-semibold">Canal de notification</h2>
        <p className="text-sm text-muted-foreground">Gotify · {e.GOTIFY_TOKEN ? "Jeton configuré" : "Jeton GOTIFY_TOKEN manquant"}. Canal commun à l’équipe ; aucun email ni identifiant personnel n’est envoyé.</p>
        <label className="form-label">Adresse Gotify<input readOnly value={e.GOTIFY_URL} className="form-input" /></label>
        <ActionForm action={saveNotifications}>{[["enabled", "Activer le canal"], ["created", "Nouvelles demandes"], ["decisions", "Approbations et refus"], ["available", "Contenus disponibles"]].map(([key, label]) => <label key={key} className="flex items-center gap-3 text-sm"><input type="checkbox" name={key} defaultChecked={Boolean(notification[key])} />{label}</label>)}</ActionForm>
      </section>
      <section id="filebrowser" className="settings-section scroll-mt-32"><h2 className="font-display text-xl font-semibold">FileBrowser Quantum</h2>
        <p className="text-sm text-pending">Préparation uniquement · upload désactivé</p><p className="max-w-prose text-sm text-muted-foreground">Conservez les paramètres des futurs dépôts de films et séries. La connexion et les droits d’upload devront être validés contre l’API de votre instance avant activation.</p>
        <div className="grid gap-4 sm:grid-cols-2"><label className="form-label">Adresse API<input className="form-input" value={e.FILEBROWSER_URL} readOnly placeholder="FILEBROWSER_URL" /></label><label className="form-label">Clé API (serveur)<input className="form-input" value={e.FILEBROWSER_API_KEY ? "Configurée côté serveur" : "FILEBROWSER_API_KEY à configurer"} readOnly /></label></div>
        <ActionForm action={saveFileBrowser}><div className="grid gap-4 sm:grid-cols-3"><label className="form-label">Source<input name="source" className="form-input" defaultValue={fileBrowser.source || ""} maxLength={100} placeholder="Nom de la source Quantum" /></label><label className="form-label">Dossier films<input name="moviePath" className="form-input" defaultValue={fileBrowser.moviePath || ""} maxLength={500} /></label><label className="form-label">Dossier séries<input name="seriesPath" className="form-input" defaultValue={fileBrowser.seriesPath || ""} maxLength={500} /></label></div></ActionForm>
      </section>
    </>}
  </div>;
}

async function ArrForm({ kind, settings, health }: { kind: ArrKind; settings: unknown; health: string }) {
  const parsed = arrSettingsSchema.safeParse(settings);
  const config = parsed.success ? parsed.data : null;
  const e = env();
  let options: Awaited<ReturnType<typeof arrOptions>> = { profiles: [], roots: [] };
  let error = false;
  try { options = await arrOptions(kind); } catch { error = true; }
  return <div className="min-w-0 space-y-4"><h3 className="font-semibold">{kind === "RADARR" ? "Radarr · Films" : kind === "SONARR" ? "Sonarr · Séries" : "Lidarr · Musique"}</h3>
    <p className="text-xs text-muted-foreground">Dernier test : {health === "UP" ? "Connexion vérifiée" : health === "DOWN" ? "Échec de connexion" : "Non testé"}</p>
    <label className="form-label">Adresse API<input className="form-input" value={kind === "RADARR" ? e.RADARR_URL : kind === "SONARR" ? e.SONARR_URL : e.LIDARR_URL} readOnly /></label>
    <p className="text-xs text-muted-foreground">Clé API : {(kind === "RADARR" ? e.RADARR_API_KEY : kind === "SONARR" ? e.SONARR_API_KEY : e.LIDARR_API_KEY) ? "Configurée" : "Manquante"}</p>
    {error ? <p className="text-sm text-pending">Profils indisponibles. Vérifiez l’adresse et la clé API sur le serveur.</p> : <ActionForm action={saveArr}>
      <input type="hidden" name="kind" value={kind} />
      <label className="form-label">Profil qualité<select name="qualityProfileId" className="form-input" defaultValue={config?.qualityProfileId} required>{options.profiles.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
      <label className="form-label">Dossier racine<select name="rootFolderPath" className="form-input" defaultValue={config?.rootFolderPath} required>{options.roots.map((r) => <option key={r.path} value={r.path}>{r.path}</option>)}</select></label>
      <label className="flex items-start gap-3 text-sm"><input name="searchOnAdd" type="checkbox" defaultChecked={config?.searchOnAdd} />Autoriser la recherche automatique à l’envoi vers le service</label>
    </ActionForm>}
    <ActionForm action={checkIntegration} submitLabel="Tester la connexion"><input type="hidden" name="kind" value={kind} /></ActionForm>
  </div>;
}

const BYTE_UNITS = ["o", "Ko", "Mo", "Go", "To", "Po"];
function bytes(value: number): string {
  if (!Number.isFinite(value) || value < 0) return "—";
  let size = value;
  let unit = 0;
  while (size >= 1024 && unit < BYTE_UNITS.length - 1) { size /= 1024; unit += 1; }
  return `${size.toLocaleString("fr-FR", { maximumFractionDigits: unit === 0 ? 0 : 1 })} ${BYTE_UNITS[unit]}`;
}
const speed = (value: number) => (value > 0 ? `${bytes(value)}/s` : "0 o/s");
const CONNECTION_LABELS: Record<string, string> = { connected: "Connecté", disconnected: "Déconnecté", firewalled: "Derrière un pare-feu", unknown: "Inconnu" };

/** État global qBittorrent : supervision en lecture seule, sans détail par torrent. */
async function QbittorrentPanel({ health }: { health: string }) {
  const e = env();
  const configured = integrationConfigured("qbittorrent");
  const authMethod = e.QBITTORRENT_API_KEY ? "Clé API configurée"
    : e.QBITTORRENT_USERNAME ? "Identifiants WebUI configurés" : "Authentification à configurer";
  let status: QbittorrentStatus | null = null;
  let unreachable = false;
  if (configured) {
    try { status = await qbittorrentStatus(); } catch { unreachable = true; }
  }
  const facts: [string, string][] = status ? [
    ["Connexion", CONNECTION_LABELS[status.connection] ?? status.connection],
    ["Torrents", status.errors ? `${status.torrents} · ${status.errors} en erreur` : String(status.torrents)],
    ["Progression", `${Math.round(status.progress * 100)} %`],
    ["Vitesse descendante", speed(status.downSpeed)],
    ["Vitesse montante", speed(status.upSpeed)],
    ["Téléchargé (total)", bytes(status.downloaded)],
    ["Envoyé (total)", bytes(status.uploaded)],
    ["Espace libre", bytes(status.freeSpace)],
    ["Ratio global", status.ratio.toLocaleString("fr-FR", { maximumFractionDigits: 2 })],
  ] : [];
  return <section id="qbittorrent" className="settings-section scroll-mt-32"><h2 className="font-display text-xl font-semibold">qBittorrent</h2>
    <p className="max-w-prose text-sm text-muted-foreground">Supervision en lecture seule : état, progression et vitesses agrégés. Astria n’ajoute, ne met pas en pause et ne supprime aucun torrent ; Radarr et Sonarr restent le point central du téléchargement.</p>
    <p className="text-xs text-muted-foreground">{authMethod} · Dernier test {health === "UP" ? "réussi" : health === "DOWN" ? "en échec" : "non effectué"}</p>
    <ActionForm action={checkIntegration} submitLabel="Tester la connexion"><input type="hidden" name="kind" value="QBITTORRENT" /></ActionForm>
    {!configured ? <p className="text-sm text-pending">Renseignez QBITTORRENT_URL et QBITTORRENT_API_KEY, ou QBITTORRENT_URL avec les identifiants WebUI, sur le serveur.</p>
      : unreachable ? <p className="text-sm text-pending">État indisponible. Lancez le test de connexion pour afficher le diagnostic.</p>
      : status ? <>
        <div className="mt-4 h-2 max-w-md overflow-hidden rounded-full bg-secondary" role="progressbar" aria-valuenow={Math.round(status.progress * 100)} aria-valuemin={0} aria-valuemax={100} aria-label="Progression globale">
          <div className="h-full rounded-full bg-beam" style={{ width: `${Math.round(status.progress * 100)}%` }} />
        </div>
        <dl className="mt-4 grid grid-cols-2 gap-x-8 gap-y-4 sm:grid-cols-3">{facts.map(([label, value]) => <div key={label}><dt className="text-xs text-muted-foreground">{label}</dt><dd className="text-sm font-medium tabular-nums">{value}</dd></div>)}</dl>
      </> : null}
  </section>;
}
