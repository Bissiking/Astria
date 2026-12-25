"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requirePermission } from "@/modules/auth/session";
import { audit } from "@/modules/audit";
import { actionError } from "@/lib/action-error";
import type { ActionState } from "@/components/action-form";
import { configuration, saveConfig } from "@/modules/notifications/discord/config";
import { examples } from "@/modules/notifications/discord/examples";
import { send } from "@/modules/notifications/discord/webhook";
import { customize } from "@/modules/notifications/discord/embed";

export async function discordAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const identity = await requirePermission("settings.manage");
  const user = await db.user.findUniqueOrThrow({ where: { subject: identity.subject }, select: { id: true } });
  try {
    const intent = form.get("intent");
    if (intent === "test") {
      const cfg = await configuration();
      if (!cfg.secret) return { error: true, message: "Enregistrez d’abord votre webhook." };
      const sample = (await examples())[form.get("sample") === "tv" ? "tv" : "movie"];
      const test = customize(sample, cfg);
      test.author = { name: "TEST · " + test.author.name };
      const result = await send(cfg.secret, [test]);
      await audit({ actorUserId: user.id, action: "notifications.discord.test", metadata: { status: result.status } });
      if (result.status === "SENT") return { message: "Test envoyé dans le salon Discord." };
      return { error: true, message: result.status === "UNKNOWN" ? "Envoi non confirmé. Vérifiez le salon avant de réessayer." :
        result.status === "PENDING" ? "Discord limite les envois. Réessayez plus tard." : "Envoi refusé. Vérifiez le webhook et les droits du salon." };
    }
    if (intent !== "save" && intent !== "remove") return { error: true, message: "Action inconnue." };
    await saveConfig(user.id, form);
    revalidatePath("/admin");
    return { message: intent === "remove" ? "Webhook supprimé." : "Réglages Discord enregistrés." };
  } catch (error) { return actionError(error); }
}
