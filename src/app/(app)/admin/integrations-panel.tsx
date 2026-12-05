import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { arrOptions, arrSettingsSchema, type ArrKind } from "@/modules/integrations/config";
import { ActionForm } from "@/components/action-form";
import { checkIntegration, saveArr, saveFileBrowser } from "./actions";

const arrNames = { RADARR: ["Radarr", "Films"], SONARR: ["Sonarr", "Séries"], LIDARR: ["Lidarr", "Musique"] } as const;

export async function IntegrationsPanel() {
  const integrations = await db.integration.findMany({
    where: { kind: { in: ["RADARR", "SONARR", "LIDARR", "ROMM", "FILEBROWSER"] } },
    select: { kind: true, settings: true, health: true },
  });
  const byKind = new Map(integrations.map((integration) => [integration.kind, integration]));
  const e = env();
  const fileBrowser = (byKind.get("FILEBROWSER")?.settings ?? {}) as Record<string, string>;
  return (
    <section id="integrations" aria-labelledby="integrations-title" className="space-y-6">
      <div>
        <h2 id="integrations-title" className="portal-section-title">Intégrations</h2>
        <p className="mt-2 text-sm text-muted-foreground">Les adresses et les clés API se configurent sur le serveur.</p>
      </div>
      <section className="space-y-3" aria-labelledby="download-title">
        <h3 id="download-title" className="font-display text-lg font-semibold">Téléchargements</h3>
        <div className="grid items-start gap-4 md:grid-cols-2 xl:grid-cols-3">
          {(["RADARR", "SONARR", "LIDARR"] as const).map((kind) => (
            <ArrPanel key={kind} kind={kind} settings={byKind.get(kind)?.settings} health={byKind.get(kind)?.health} />
          ))}
        </div>
      </section>
      <section className="space-y-3" aria-labelledby="library-title">
        <h3 id="library-title" className="font-display text-lg font-semibold">Bibliothèques et fichiers</h3>
        <div className="grid items-start gap-4 lg:grid-cols-2">
          <section className="portal-panel space-y-3">
            <h4 className="font-semibold">RomM</h4>
            <HealthLabel health={byKind.get("ROMM")?.health} />
            <label className="form-label">Adresse API<input className="form-input" value={e.ROMM_URL} readOnly placeholder="ROMM_URL" /></label>
            <p className="text-xs text-muted-foreground">{e.ROMM_API_KEY ? "Clé API configurée" : "Clé API à configurer"}</p>
            <ActionForm action={checkIntegration} submitLabel="Vérifier RomM" submitVariant="outline">
              <input type="hidden" name="kind" value="ROMM" />
            </ActionForm>
          </section>
          <section id="filebrowser" className="portal-panel scroll-mt-24 space-y-3">
            <h4 className="font-semibold">FileBrowser Quantum</h4>
            <p className="text-xs text-pending">En préparation · Envoi de fichiers désactivé</p>
            <label className="form-label">Adresse API<input className="form-input" value={e.FILEBROWSER_URL} readOnly placeholder="FILEBROWSER_URL" /></label>
            <p className="text-xs text-muted-foreground">{e.FILEBROWSER_API_KEY ? "Clé API configurée" : "Clé API à configurer"}</p>
            <ActionForm action={saveFileBrowser} submitLabel="Enregistrer les dossiers">
              <div className="grid gap-3 sm:grid-cols-3">
                <label className="form-label">Source
                  <input name="source" className="form-input" defaultValue={fileBrowser.source || ""} maxLength={100} />
                </label>
                <label className="form-label">Dossier films
                  <input name="moviePath" className="form-input" defaultValue={fileBrowser.moviePath || ""} maxLength={500} />
                </label>
                <label className="form-label">Dossier séries
                  <input name="seriesPath" className="form-input" defaultValue={fileBrowser.seriesPath || ""} maxLength={500} />
                </label>
              </div>
            </ActionForm>
          </section>
        </div>
      </section>
    </section>
  );
}

function HealthLabel({ health }: { health?: string }) {
  const color = health === "UP" ? "text-available" : health === "DOWN" ? "text-failure" : "text-muted-foreground";
  return <p className={`text-xs ${color}`}>
    {health === "UP" ? "Connexion vérifiée" : health === "DOWN" ? "Échec du dernier test" : "Connexion non testée"}
  </p>;
}

async function ArrPanel({ kind, settings, health }: { kind: ArrKind; settings: unknown; health?: string }) {
  const parsed = arrSettingsSchema.safeParse(settings);
  const config = parsed.success ? parsed.data : null;
  const name = arrNames[kind][0];
  const e = env();
  const base = e[`${kind}_URL`];
  const keyConfigured = Boolean(e[`${kind}_API_KEY`]);
  const options = base && keyConfigured ? await arrOptions(kind).catch(() => null) : null;

  return (
    <section className="portal-panel space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h4 className="font-semibold">{name}</h4>
        <span className="text-xs text-muted-foreground">{arrNames[kind][1]}</span>
      </div>
      <HealthLabel health={health} />
      <label className="form-label">Adresse API<input className="form-input" value={base} readOnly placeholder={`${kind}_URL`} /></label>
      <p className="text-xs text-muted-foreground">{keyConfigured ? "Clé API configurée" : "Clé API à configurer"}</p>
      {options ? (
        <ActionForm action={saveArr} submitLabel="Enregistrer les réglages">
          <input type="hidden" name="kind" value={kind} />
          <label className="form-label">Profil qualité
            <select name="qualityProfileId" className="form-input" defaultValue={config?.qualityProfileId} required>
              {options.profiles.map((profile) => <option key={profile.id} value={profile.id}>{profile.name}</option>)}
            </select>
          </label>
          <label className="form-label">Dossier racine
            <select name="rootFolderPath" className="form-input" defaultValue={config?.rootFolderPath} required>
              {options.roots.map((root) => <option key={root.path} value={root.path}>{root.path}</option>)}
            </select>
          </label>
          <label className="flex items-start gap-2 text-sm">
            <input name="searchOnAdd" type="checkbox" className="mt-0.5 size-4 accent-primary" defaultChecked={config?.searchOnAdd} />
            Lancer une recherche à l’envoi d’une demande
          </label>
        </ActionForm>
      ) : base && keyConfigured && <p className="text-sm text-pending">Profils et dossiers indisponibles. Testez la connexion.</p>}
      <ActionForm action={checkIntegration} submitLabel="Tester la connexion" submitVariant="outline">
        <input type="hidden" name="kind" value={kind} />
      </ActionForm>
    </section>
  );
}
