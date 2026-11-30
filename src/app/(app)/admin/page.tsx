import { db } from "@/lib/db";
import { requireIdentity } from "@/modules/auth/session";
import { can } from "@/modules/permissions";
import { redirect } from "next/navigation";
import { env } from "@/lib/env";
import { requestPolicy, activeWhere } from "@/modules/requests/policy";
import { arrOptions, arrSettingsSchema, type ArrKind } from "@/modules/integrations/config";
import { ActionForm } from "@/components/action-form";
import { RequestStatusBadge } from "@/components/requests/status-badge";
import { savePolicy, saveUser, saveArr, checkIntegration, saveNotifications, saveFileBrowser, decideRequest, runQueue, sendToArr } from "./actions";

export const metadata = { title: "Administration" };
const date = (value: Date) => new Intl.DateTimeFormat("fr-FR", { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Paris" }).format(value);

export default async function AdminPage() {
  const identity = await requireIdentity();
  const [settings, usersAllowed, requestsAllowed] = await Promise.all([can(identity, "settings.manage"), can(identity, "admin"), can(identity, "requests.manageAll")]);
  if (!settings && !usersAllowed && !requestsAllowed) redirect("/forbidden");
  const [policy, users, media, games, integrations, notifySetting] = await Promise.all([
    requestPolicy(),
    usersAllowed ? db.user.findMany({ orderBy: { createdAt: "desc" }, take: 200 }) : [],
    requestsAllowed ? db.request.findMany({ where: activeWhere, orderBy: [{ priority: "desc" }, { createdAt: "asc" }], take: 100, include: { user: { select: { name: true } } } }) : [],
    requestsAllowed ? db.gameRequest.findMany({ where: activeWhere, orderBy: [{ priority: "desc" }, { createdAt: "asc" }], take: 100, include: { user: { select: { name: true } } } }) : [],
    settings ? db.integration.findMany() : [],
    settings ? db.setting.findUnique({ where: { key: "notifications.gotify" } }) : null,
  ]);
  const e = env();
  const notification = (notifySetting?.value ?? {}) as Record<string, boolean>;
  const fileBrowser = (integrations.find((i) => i.kind === "FILEBROWSER")?.settings ?? {}) as Record<string, string>;
  const queue = [...media.map((r) => ({ ...r, kind: "media" as const, scope: r.mediaType === "MOVIE" ? "Film" : r.mediaType === "ALBUM" ? "Album" : r.scopeKey === "all" ? "Toutes les saisons" : `Saison ${r.requestedSeasons.join(", ")}` })), ...games.map((r) => ({ ...r, kind: "game" as const, scope: r.platformName }))].sort((a, b) => b.priority - a.priority || a.createdAt.getTime() - b.createdAt.getTime());
  return <div className="page-shell">
    <h1 className="font-display text-3xl font-bold">Administration</h1>
    <p className="mt-3 text-muted-foreground">Comptes, file de demandes et connexions d’Astria.</p>
    <nav aria-label="Sections de l’administration" className="my-6 flex flex-wrap gap-x-5 gap-y-3 text-sm text-accent-foreground">
      {requestsAllowed && <a href="#queue">Demandes</a>}{usersAllowed && <a href="#users">Utilisateurs</a>}{settings && <><a href="#policy">Quotas et attente</a><a href="#integrations">Sonarr, Radarr et Lidarr</a><a href="#notifications">Notifications</a><a href="#filebrowser">FileBrowser Quantum</a></>}
    </nav>
    {requestsAllowed && <section id="queue" className="settings-section scroll-mt-32"><h2 className="font-display text-xl font-semibold">File de demandes</h2>
      <p className="text-sm text-muted-foreground">VIP, normales, puis séries complètes. À priorité égale, les plus anciennes passent en premier. Jusqu’à 100 demandes par catégorie affichées.</p>
      {!queue.length ? <p className="text-sm text-muted-foreground">Aucune demande en cours.</p> : <ul className="divide-y divide-border">{queue.map((r) => <li key={r.id} className="space-y-3 py-5">
        <div className="flex flex-wrap justify-between gap-3"><div className="min-w-0"><p className="break-words font-medium">{r.title}</p><p className="text-xs text-muted-foreground">{r.scope} · {r.user.name || "Compte"} · {date(r.createdAt)} · {r.priority === 10 ? "Basse" : r.priority >= 200 ? "VIP" : "Normale"}</p></div><RequestStatusBadge status={r.status} /></div>
        <ActionForm action={decideRequest} submitLabel="Appliquer la décision"><input name="id" value={r.id} type="hidden" /><input name="kind" value={r.kind} type="hidden" /><div className="grid gap-3 sm:grid-cols-2"><label className="form-label">Décision<select name="status" className="form-input">{r.status === "PENDING" && <option value="APPROVED">Approuver</option>}<option value="AVAILABLE">Marquer disponible / terminer</option><option value="REJECTED">Refuser</option></select></label><label className="form-label">Motif (obligatoire pour refuser)<input name="reason" className="form-input" maxLength={500} /></label></div></ActionForm>
        {r.kind === "media" && ["APPROVED", "ERROR"].includes(r.status) && <ActionForm action={sendToArr} submitLabel="Envoyer vers Sonarr / Radarr / Lidarr"><input type="hidden" name="id" value={r.id} /></ActionForm>}
      </li>)}</ul>}
    </section>}
    {usersAllowed && <section id="users" className="settings-section scroll-mt-32"><h2 className="font-display text-xl font-semibold">Gestion des utilisateurs</h2>
      <p className="text-sm text-muted-foreground">200 comptes les plus récents. Les rôles d’administration restent gérés par Kyros. Vérifiez l’identité du propriétaire avant de relier un compte Jellyfin.</p>
      <ul className="divide-y divide-border">{users.map((user) => <li key={user.id} className="py-5"><details><summary className="cursor-pointer break-words py-2 font-medium">{user.name || user.nickname || "Compte"} <span className="text-sm font-normal text-muted-foreground">{user.email} · {user.isActive ? "Actif" : "Désactivé"}{user.isVip ? " · VIP" : ""}</span></summary><ActionForm action={saveUser} className="mt-4 space-y-4">
        <input type="hidden" name="id" value={user.id} /><div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <label className="form-label">Accès<select className="form-input" name="isActive" defaultValue={String(user.isActive)}><option value="true">Actif</option><option value="false">Désactivé</option></select></label>
          <label className="form-label">Priorité<select className="form-input" name="isVip" defaultValue={String(user.isVip)}><option value="false">Standard (ou rôle VIP Kyros)</option><option value="true">VIP</option></select></label>
          <label className="form-label">Quota individuel<input className="form-input" name="requestLimit" type="number" min={1} max={100} defaultValue={user.requestLimit ?? ""} placeholder="Quota du groupe" /></label>
          <label className="form-label">Identifiant Jellyfin<input className="form-input" name="jellyfinUserId" defaultValue={user.jellyfinUserId ?? ""} maxLength={36} placeholder="UUID du compte vérifié" /></label>
        </div>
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
