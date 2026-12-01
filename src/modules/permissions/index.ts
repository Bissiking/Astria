import { cache } from "react";
import { db } from "@/lib/db";
import { PERMISSION_KEYS, AUTO_APPROVE_KEYS, type PermissionKey } from "@/modules/permissions/catalog";

export type Identity = {
  /** `sub` OIDC Kyros */
  subject: string;
  roles: string[];
};

export type PermissionSet = ReadonlySet<string>;

export type ResolvedPermissions = {
  /** Permissions accordées (rôles Kyros + overrides positifs). */
  granted: PermissionSet;
  /** Refus individuels : prioritaires sur les rôles et sur le super-droit `admin`. */
  denied: PermissionSet;
};

/** Permissions de base : tout compte actif peut demander. */
const BASE_PERMISSIONS = ["request.movie", "request.series", "request.music", "request.game"];

/**
 * Combine les permissions de rôles Kyros et les overrides individuels.
 * Un override négatif retire la permission du set accordé et la marque refusée :
 * `canFrom` la refusera alors, même si le super-droit `admin` est présent.
 */
export function combinePermissions(
  rolePermissionKeys: Iterable<string>,
  overrides: readonly { permissionKey: string; granted: boolean }[],
): ResolvedPermissions {
  const granted = new Set<string>([...BASE_PERMISSIONS, ...rolePermissionKeys]);
  const denied = new Set<string>();
  for (const override of overrides) {
    if (override.granted) {
      granted.add(override.permissionKey);
    } else {
      granted.delete(override.permissionKey);
      denied.add(override.permissionKey);
    }
  }
  return { granted, denied };
}

/** Décide à partir d'une résolution déjà calculée (sans nouvelle lecture base). */
export function canFrom(resolved: ResolvedPermissions, permission: PermissionKey): boolean {
  // Un refus individuel reste prioritaire, même face au super-droit `admin`.
  if (resolved.denied.has(permission)) return false;
  return resolved.granted.has(permission) || resolved.granted.has("admin");
}

/** État effectif de l'approbation automatique : les trois clés doivent être accordées. */
export function autoApproveFrom(resolved: ResolvedPermissions): boolean {
  return AUTO_APPROVE_KEYS.every((key) => canFrom(resolved, key));
}

/**
 * Résout les permissions d'un utilisateur :
 *   permissions des rôles Kyros (RolePermission) ∪/- overrides individuels (UserPermission)
 * Mémoïsée par requête React (une seule lecture base par render).
 */
export const resolvePermissions = cache(async (identity: Identity): Promise<ResolvedPermissions> => {
  const user = await db.user.findUnique({
    where: { subject: identity.subject },
    select: {
      isActive: true,
      roles: true,
      roleMappings: { select: { role: true } },
      userPermissions: { select: { permissionKey: true, granted: true } },
    },
  });

  if (!user || !user.isActive) {
    return { granted: new Set(), denied: new Set() };
  }

  const roles = new Set([...user.roles, ...user.roleMappings.map((m) => m.role)]);
  const keys = [...roles, ...(user.userPermissions.map((p) => p.permissionKey) as string[])];

  const rolePerms = keys.length
    ? await db.rolePermission.findMany({
        where: { role: { in: [...roles] } },
        select: { permissionKey: true },
      })
    : [];

  // Tout compte actif peut demander ; un refus individuel reste prioritaire.
  return combinePermissions(
    rolePerms.map((p) => p.permissionKey),
    user.userPermissions,
  );
});

export async function can(identity: Identity, permission: PermissionKey): Promise<boolean> {
  return canFrom(await resolvePermissions(identity), permission);
}

export async function canAll(identity: Identity, permissions: PermissionKey[]): Promise<boolean> {
  const resolved = await resolvePermissions(identity);
  return permissions.every((p) => canFrom(resolved, p));
}

/** Renvoie les permissions réellement accordées, pour l'UI. */
export async function grantedPermissions(identity: Identity): Promise<string[]> {
  const { granted, denied } = await resolvePermissions(identity);
  return PERMISSION_KEYS.filter((k) => granted.has(k) && !denied.has(k));
}

export class PermissionError extends Error {
  readonly code = "FORBIDDEN";
  constructor(readonly permission: PermissionKey) {
    super(`Permission requise : ${permission}`);
  }
}

export async function requirePermission(identity: Identity, permission: PermissionKey): Promise<void> {
  if (!(await can(identity, permission))) {
    throw new PermissionError(permission);
  }
}
