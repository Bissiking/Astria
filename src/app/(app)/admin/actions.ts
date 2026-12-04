"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requirePermission } from "@/modules/auth/session";
import { can } from "@/modules/permissions";
import { policySchema, activeWhere, isVip } from "@/modules/requests/policy";
import { AUTO_APPROVE_KEYS } from "@/modules/permissions/catalog";
import { arrSettingsSchema, arrOptions, arrJson, externalJson } from "@/modules/integrations/config";
import { rommPlatforms } from "@/modules/romm/client";
import { qbittorrentVersion } from "@/modules/qbittorrent/client";
import { processFavoriteQueue } from "@/modules/requests/queue";
import { jellyfinAuthHeaders } from "@/modules/jellyfin/client";
import { env } from "@/lib/env";
import { audit } from "@/modules/audit";
import { actionError } from "@/lib/action-error";
import { badRequest, conflict } from "@/lib/api";
import type { ActionState } from "@/components/action-form";
import { notifyRequest } from "@/modules/notifications/gotify";
import { dispatchRequest } from "@/modules/integrations/dispatch";

async function actor(permission: "admin" | "settings.manage" | "requests.manageAll") {
  const identity = await requirePermission(permission);
  const user = await db.user.findUniqueOrThrow({ where: { subject: identity.subject } });
  return { user, identity };
}
function refreshAdmin(): void { revalidatePath("/admin"); revalidatePath("/account"); revalidatePath("/requests"); }

export async function savePolicy(_prev: ActionState, form: FormData): Promise<ActionState> {
  const { user } = await actor("settings.manage");
  try {
    const value = policySchema.parse(Object.fromEntries(form));
    await db.setting.upsert({ where: { key: "requests.policy" }, create: { key: "requests.policy", value }, update: { value } });
    await audit({ actorUserId: user.id, action: "policy.update", metadata: value });
    refreshAdmin(); return { message: "Quotas et délai enregistrés." };
  } catch (error) { return actionError(error); }
}

export async function saveUser(_prev: ActionState, form: FormData): Promise<ActionState> {
  const { user: admin } = await actor("admin");
  try {
    const input = z.object({ id: z.string().cuid(), isActive: z.enum(["true", "false"]), isVip: z.enum(["true", "false"]), requestLimit: z.string().regex(/^\d{0,3}$/), jellyfinUserId: z.string().trim().regex(/^([a-fA-F0-9-]{32,36})?$/) }).parse(Object.fromEntries(form));
    // Case à cocher : elle rend l'override explicite et prioritaire sur les rôles.
    const autoApprove = form.get("autoApprove") === "on";
    if (input.id === admin.id && input.isActive === "false") throw badRequest("Vous ne pouvez pas désactiver votre propre compte.");
    const limit = input.requestLimit ? Number(input.requestLimit) : null;
    if (limit !== null && (limit < 1 || limit > 100)) throw badRequest("Le quota doit être compris entre 1 et 100.");
    const target = await db.user.findUniqueOrThrow({ where: { id: input.id } });
    const jellyfinUserId = input.jellyfinUserId.replace(/-/g, "").toLowerCase() || null;
    if (jellyfinUserId && jellyfinUserId !== target.jellyfinUserId) {
      const e = env();
      const remote = await externalJson<{ Id: string; Name: string }>(e.JELLYFIN_URL, `/Users/${jellyfinUserId}`, jellyfinAuthHeaders());
      if (remote.Id.replace(/-/g, "").toLowerCase() !== jellyfinUserId) throw badRequest("Compte Jellyfin introuvable");
    }
    await db.$transaction(async (tx) => {
      const updated = await tx.user.update({ where: { id: input.id }, data: { isActive: input.isActive === "true", isVip: isVip(target.roles) ? target.isVip : input.isVip === "true", requestLimit: limit, jellyfinUserId, ...(jellyfinUserId !== target.jellyfinUserId ? { watchSyncedAt: null } : {}) } });
      if (jellyfinUserId !== target.jellyfinUserId) await tx.watchedItem.deleteMany({ where: { userId: input.id } });
      // Approbation automatique : les trois clés suivent la case, ensemble.
      for (const permissionKey of AUTO_APPROVE_KEYS) {
        await tx.userPermission.upsert({
          where: { userId_permissionKey: { userId: input.id, permissionKey } },
          create: { userId: input.id, permissionKey, granted: autoApprove },
          update: { granted: autoApprove },
        });
      }
      const priority = isVip(updated.roles, updated.isVip) ? 200 : 100;
      await tx.request.updateMany({ where: { userId: input.id, ...activeWhere, NOT: { scopeKey: "all", mediaType: "SERIES" } }, data: { priority } });
      await tx.gameRequest.updateMany({ where: { userId: input.id, ...activeWhere }, data: { priority } });
      await tx.auditLog.create({ data: { actorUserId: admin.id, action: "user.update", target: input.id, metadata: { active: updated.isActive, vip: updated.isVip, limit, jellyfinLinked: Boolean(jellyfinUserId), autoApprove } } });
    });
    refreshAdmin(); return { message: "Utilisateur mis à jour." };
  } catch (error) {
    if ((error as { code?: string }).code === "P2002") return { error: true, message: "Ce compte Jellyfin est déjà lié à un autre utilisateur." };
    return actionError(error);
  }
}

export async function saveArr(_prev: ActionState, form: FormData): Promise<ActionState> {
  const { user } = await actor("settings.manage");
  try {
    const kind = z.enum(["RADARR", "SONARR", "LIDARR"]).parse(form.get("kind"));
    const settings = arrSettingsSchema.parse({ ...Object.fromEntries(form), searchOnAdd: form.get("searchOnAdd") === "on" });
    const options = await arrOptions(kind);
    if (!options.profiles.some((p) => p.id === settings.qualityProfileId) || !options.roots.some((r) => r.path === settings.rootFolderPath)) throw badRequest("Profil ou dossier introuvable sur le service");
    await db.integration.upsert({ where: { kind }, create: { kind, label: kind === "RADARR" ? "Radarr" : kind === "SONARR" ? "Sonarr" : "Lidarr", settings }, update: { settings, enabled: true } });
    await audit({ actorUserId: user.id, action: "integration.update", target: kind, metadata: settings });
    refreshAdmin(); return { message: "Configuration enregistrée." };
  } catch (error) { return actionError(error); }
}

export async function checkIntegration(_prev: ActionState, form: FormData): Promise<ActionState> {
  const { user } = await actor("settings.manage");
  const parsed = z.enum(["RADARR", "SONARR", "LIDARR", "ROMM", "QBITTORRENT"]).safeParse(form.get("kind"));
  if (!parsed.success) return { error: true, message: "Intégration invalide" };
  const kind = parsed.data;
  const start = Date.now();
  try {
    if (kind === "ROMM") await rommPlatforms();
    else if (kind === "QBITTORRENT") await qbittorrentVersion();
    else await arrJson(kind, "system/status");
    await db.integration.upsert({ where: { kind }, create: { kind, label: kind === "QBITTORRENT" ? "qBittorrent" : kind, health: "UP", lastCheckAt: new Date() }, update: { health: "UP", lastCheckAt: new Date() } });
    await audit({ actorUserId: user.id, action: "integration.check", target: kind });
    refreshAdmin(); return { message: `Connexion vérifiée (${Date.now() - start} ms).` };
  } catch (error) {
    await db.integration.upsert({ where: { kind }, create: { kind, label: kind === "QBITTORRENT" ? "qBittorrent" : kind, health: "DOWN", lastCheckAt: new Date() }, update: { health: "DOWN", lastCheckAt: new Date() } });
    refreshAdmin(); return actionError(error);
  }
}

export async function saveNotifications(_prev: ActionState, form: FormData): Promise<ActionState> {
  const { user } = await actor("settings.manage");
  try {
    const value = { enabled: form.get("enabled") === "on", created: form.get("created") === "on", decisions: form.get("decisions") === "on", available: form.get("available") === "on" };
    await db.setting.upsert({ where: { key: "notifications.gotify" }, create: { key: "notifications.gotify", value }, update: { value } });
    await audit({ actorUserId: user.id, action: "notifications.update", metadata: value });
    refreshAdmin(); return { message: "Canal Gotify enregistré." };
  } catch (error) { return actionError(error); }
}

export async function saveFileBrowser(_prev: ActionState, form: FormData): Promise<ActionState> {
  const { user } = await actor("settings.manage");
  try {
    const settings = z.object({ source: z.string().trim().max(100), moviePath: z.string().trim().max(500), seriesPath: z.string().trim().max(500) }).parse(Object.fromEntries(form));
    await db.integration.upsert({ where: { kind: "FILEBROWSER" }, create: { kind: "FILEBROWSER", label: "FileBrowser Quantum", enabled: false, settings }, update: { settings, enabled: false } });
    await audit({ actorUserId: user.id, action: "filebrowser.prepare" });
    refreshAdmin(); return { message: "Préparation enregistrée. L’upload reste désactivé." };
  } catch (error) { return actionError(error); }
}

export async function decideRequest(_prev: ActionState, form: FormData): Promise<ActionState> {
  const { user, identity } = await actor("requests.manageAll");
  try {
    const input = z.object({ id: z.string().cuid(), kind: z.enum(["media", "game"]), status: z.enum(["APPROVED", "REJECTED", "AVAILABLE"]), reason: z.string().trim().max(500) }).parse(Object.fromEntries(form));
    if (input.status === "REJECTED" && !input.reason) throw badRequest("Indiquez un motif de refus.");
    const current = input.kind === "game" ? await db.gameRequest.findUniqueOrThrow({ where: { id: input.id } }) : await db.request.findUniqueOrThrow({ where: { id: input.id } });
    if (["AVAILABLE", "REJECTED"].includes(current.status)) throw conflict("Cette demande est déjà clôturée.");
    if (input.status === "APPROVED" && current.status !== "PENDING") throw conflict("Cette demande a déjà été traitée.");
    if (!await can(identity, "requests.manageAll")) throw badRequest("Accès refusé");
    await db.$transaction(async (tx) => {
      const data = { status: input.status, rejectionReason: input.status === "REJECTED" ? input.reason : null, completedAt: input.status === "AVAILABLE" ? new Date() : null };
      if (input.kind === "game") {
        const changed = await tx.gameRequest.updateMany({ where: { id: input.id, status: current.status }, data });
        if (!changed.count) throw conflict("La demande vient d’être modifiée.");
      } else {
        const changed = await tx.request.updateMany({ where: { id: input.id, status: current.status }, data: { ...data, decision: input.status === "APPROVED" ? "MANUAL_APPROVED" : input.status === "REJECTED" ? "MANUAL_REJECTED" : undefined, decidedAt: new Date(), isComplete: input.status === "AVAILABLE" } });
        if (!changed.count) throw conflict("La demande vient d’être modifiée.");
        await tx.requestItem.updateMany({ where: { requestId: input.id }, data: { status: input.status } });
        await tx.requestStatusHistory.create({ data: { requestId: input.id, fromStatus: current.status, toStatus: input.status, actorUserId: user.id, message: input.reason || "Décision administrateur" } });
        await tx.workflowTask.updateMany({ where: { requestId: input.id, status: "PENDING" }, data: { status: "CANCELLED" } });
        if (input.status === "APPROVED") await tx.workflowTask.create({ data: { requestId: input.id, kind: "SEARCH_RELEASE" } });
      }
      await tx.auditLog.create({ data: { actorUserId: user.id, action: "request.decision", target: input.id, metadata: { kind: input.kind, status: input.status } } });
    });
    await notifyRequest(input.status === "APPROVED" ? "REQUEST_APPROVED" : input.status === "REJECTED" ? "REQUEST_REJECTED" : "MEDIA_AVAILABLE", input.id, current.title);
    refreshAdmin(); return { message: "Demande mise à jour." };
  } catch (error) { return actionError(error); }
}

export async function runQueue(): Promise<ActionState> {
  await actor("settings.manage");
  try {
    const result = await processFavoriteQueue();
    refreshAdmin(); return { message: result.busy ? "La file est déjà en cours de traitement." : `${result.promoted} favori(s) promu(s), ${result.deferred} reporté(s).` };
  } catch (error) { return actionError(error); }
}

export async function sendToArr(_prev: ActionState, form: FormData): Promise<ActionState> {
  const { user } = await actor("requests.manageAll");
  try {
    await dispatchRequest(z.string().cuid().parse(form.get("id")), user.id);
    refreshAdmin(); return { message: "Demande transmise au service." };
  } catch (error) { refreshAdmin(); return actionError(error); }
}
