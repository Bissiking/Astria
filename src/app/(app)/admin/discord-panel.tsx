import { db } from "@/lib/db";
import { configuration } from "@/modules/notifications/discord/config";
import { unlock } from "@/modules/notifications/discord/webhook";
import { examples } from "@/modules/notifications/discord/examples";
import { DiscordForm } from "./discord-form";

export async function DiscordPanel() {
  const [config, samples, last, pending] = await Promise.all([
    configuration(), examples(),
    db.discordAnnouncement.findFirst({ where: { status: { notIn: ["SKIPPED", "PENDING"] } }, orderBy: { updatedAt: "desc" } }),
    db.discordAnnouncement.count({ where: { status: "PENDING" } }),
  ]);
  const { secret, ...options } = config;
  let readable = true;
  if (secret) {
    try { unlock(secret); }
    catch { readable = false; }
  }
  const date = last?.updatedAt.toLocaleString("fr-FR", { timeZone: "Europe/Paris", dateStyle: "short", timeStyle: "short" });
  return <section className="portal-panel space-y-4" aria-labelledby="discord-title">
    <div className="flex flex-wrap items-center gap-3">
      <h3 id="discord-title" className="text-lg font-semibold">Discord</h3>
      <span className={config.enabled && readable ? "text-xs text-available" : "text-xs text-muted-foreground"}>
        {!readable ? "Suspendu" : config.enabled ? "Activé" : secret ? "Désactivé" : "Non configuré"}
      </span>
    </div>
    {!readable && <p role="alert" className="text-sm text-pending">Webhook illisible. Saisissez à nouveau son URL pour reprendre les envois.</p>}
    <DiscordForm options={options} configured={!!secret} samples={samples} />
    {(last || pending > 0) && <div className="flex flex-wrap gap-x-4 border-t border-border pt-3 text-xs text-muted-foreground">
      {last && <span className={last.status === "SENT" ? "text-available" : "text-pending"}>
        {last.status === "SENT" ? "Dernier envoi confirmé" : last.status === "FAILED" ? "Envoi refusé, vérifiez le webhook" :
          "Envoi non confirmé, vérifiez le salon"} · {date} (Paris)</span>}
      {pending > 0 && <span>{pending} titre{pending > 1 && "s"} en attente</span>}
    </div>}
  </section>;
}
