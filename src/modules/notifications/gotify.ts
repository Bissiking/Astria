import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { externalJson } from "@/modules/integrations/config";
import type { NotificationEvent } from "@/generated/prisma/client";

/** Canal commun de l'équipe ; aucune adresse ni information de profil envoyée. */
export async function notifyRequest(event: "REQUEST_CREATED" | "REQUEST_APPROVED" | "REQUEST_REJECTED" | "MEDIA_AVAILABLE", requestId: string, title: string): Promise<void> {
  try {
    const config = await db.setting.findUnique({ where: { key: "notifications.gotify" } });
    const options = (config?.value ?? {}) as Record<string, boolean>;
    const category = event === "REQUEST_CREATED" ? "created" : event === "MEDIA_AVAILABLE" ? "available" : "decisions";
    if (!options.enabled || !options[category]) return;
    const e = env();
    const labels: Partial<Record<NotificationEvent, string>> = { REQUEST_CREATED: "Nouvelle demande", REQUEST_APPROVED: "Demande approuvée", REQUEST_REJECTED: "Demande refusée", MEDIA_AVAILABLE: "Contenu disponible" };
    const label = labels[event] || "Demande";
    let status = "SENT";
    try {
      if (!e.GOTIFY_TOKEN) throw new Error("MissingToken");
      await externalJson(e.GOTIFY_URL, "/message", { "X-Gotify-Key": e.GOTIFY_TOKEN, "Content-Type": "application/json" }, { method: "POST", body: JSON.stringify({ title: `Astria · ${label}`, message: title, priority: 5 }) });
    } catch { status = "FAILED"; }
    await db.notificationHistory.create({ data: { event, requestId, title: label, message: title, status, error: status === "FAILED" ? "Canal indisponible" : null } });
  } catch { console.warn("[notifications] Échec de journalisation du canal"); }
}
