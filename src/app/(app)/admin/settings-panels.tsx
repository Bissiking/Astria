import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { requestPolicy } from "@/modules/requests/policy";
import { ActionForm } from "@/components/action-form";
import { runQueue, saveNotifications, savePolicy } from "./actions";

export async function QuotasPanel() {
  const policy = await requestPolicy();
  const cron = env().QUEUE_CRON_SECRET.length >= 32;

  return (
    <section id="policy" aria-labelledby="policy-title" className="space-y-4">
      <h2 id="policy-title" className="portal-section-title">Quotas et demandes différées</h2>
      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <section className="portal-panel space-y-4">
          <h3 className="font-semibold">Limites et délais</h3>
          <ActionForm action={savePolicy} submitLabel="Enregistrer les quotas">
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="form-label">Demandes simultanées par compte
                <input className="form-input" name="activeLimit" type="number" min={1} max={100} defaultValue={policy.activeLimit} required />
              </label>
              <label className="form-label">Demandes simultanées par compte VIP
                <input className="form-input" name="vipActiveLimit" type="number" min={1} max={100} defaultValue={policy.vipActiveLimit} required />
              </label>
              <label className="form-label">Délai entre deux promotions (jours)
                <input className="form-input" name="cooldownDays" type="number" min={0} max={90} defaultValue={policy.cooldownDays} required />
              </label>
              <label className="form-label">Charge maximale pour promouvoir un favori
                <input className="form-input" name="maxQueueLoad" type="number" min={1} max={10000} defaultValue={policy.maxQueueLoad} required />
              </label>
            </div>
          </ActionForm>
        </section>
        <section className="portal-panel space-y-3">
          <h3 className="font-semibold">Promotion des favoris</h3>
          <p className="text-sm leading-relaxed text-muted-foreground">Un favori éligible peut devenir une demande par compte et par délai.</p>
          <p className={`text-xs ${cron ? "text-muted-foreground" : "text-pending"}`}>
            {cron ? "Clé du planificateur configurée" : "Clé du planificateur à configurer"}
          </p>
          <ActionForm action={runQueue} submitLabel="Traiter les favoris éligibles" submitVariant="outline" />
        </section>
      </div>
    </section>
  );
}

export async function NotificationsPanel() {
  const e = env();
  const setting = await db.setting.findUnique({ where: { key: "notifications.gotify" } });
  const preferences = (setting?.value ?? {}) as Record<string, boolean>;
  return (
    <section id="notifications" aria-labelledby="notifications-title" className="space-y-4">
      <h2 id="notifications-title" className="portal-section-title">Canal de notification</h2>
      <div className="portal-panel max-w-2xl space-y-4">
        <div>
          <h3 className="font-semibold">Gotify</h3>
          <p className={`mt-1 text-xs ${e.GOTIFY_TOKEN ? "text-muted-foreground" : "text-pending"}`}>
            {e.GOTIFY_TOKEN ? "Jeton configuré" : "Jeton à configurer"}
          </p>
        </div>
        <label className="form-label">Adresse Gotify
          <input readOnly value={e.GOTIFY_URL} placeholder="GOTIFY_URL" className="form-input" />
        </label>
        <ActionForm action={saveNotifications} submitLabel="Enregistrer les notifications">
          {[
            ["enabled", "Activer le canal"],
            ["created", "Nouvelles demandes"],
            ["decisions", "Approbations et refus"],
            ["available", "Contenus disponibles"],
          ].map(([key, label]) => (
            <label key={key} className="flex min-h-9 items-center gap-3 text-sm">
              <input type="checkbox" name={key} defaultChecked={Boolean(preferences[key])} className="size-4 accent-primary" />
              {label}
            </label>
          ))}
        </ActionForm>
      </div>
    </section>
  );
}
