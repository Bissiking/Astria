import { redirect } from "next/navigation";
import { auth } from "@/modules/auth";
import { can, type Identity } from "@/modules/permissions";
import type { PermissionKey } from "@/modules/permissions/catalog";
import { db } from "@/lib/db";

/** Identité courante, ou null si non connecté. */
export async function getIdentity(): Promise<Identity | null> {
  const session = await auth();
  if (!session?.user?.sub) return null;
  const user = await db.user.findUnique({ where: { subject: session.user.sub }, select: { isActive: true, roles: true } });
  if (!user?.isActive) return null;
  return { subject: session.user.sub, roles: user.roles };
}

/** Identité obligatoire : redirige vers la page de connexion. */
export async function requireIdentity(): Promise<Identity> {
  const identity = await getIdentity();
  if (!identity) redirect("/signin");
  return identity;
}

/** Comme `requireIdentity` mais renvoie la session complète. */
export async function requireSession() {
  const session = await auth();
  if (!session?.user?.sub) redirect("/signin");
  const user = await db.user.findUnique({ where: { subject: session.user.sub }, select: { id: true, isActive: true, roles: true } });
  if (!user?.isActive) redirect("/signin?error=AccountDisabled");
  session.user.id = user.id;
  session.user.roles = user.roles;
  return session;
}

/** Vérifie une permission, sinon page d'accès refusé. */
export async function requirePermission(permission: PermissionKey): Promise<Identity> {
  const identity = await requireIdentity();
  if (!(await can(identity, permission))) redirect("/forbidden");
  return identity;
}
