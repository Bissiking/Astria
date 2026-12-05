import { ChevronDown, UserRound } from "lucide-react";
import { db } from "@/lib/db";
import { ActionForm } from "@/components/action-form";
import { autoApproveFrom, combinePermissions } from "@/modules/permissions";
import { isVip } from "@/modules/requests/policy";
import { saveUser } from "./actions";

export async function UsersPanel() {
  const [users, rolePermissions] = await Promise.all([
    db.user.findMany({
      orderBy: { createdAt: "desc" },
      take: 200,
      include: {
        userPermissions: { select: { permissionKey: true, granted: true } },
        roleMappings: { select: { role: true } },
      },
    }),
    db.rolePermission.findMany({ select: { role: true, permissionKey: true } }),
  ]);
  const permissionsByRole = new Map<string, string[]>();
  for (const { role, permissionKey } of rolePermissions) {
    permissionsByRole.set(role, [...(permissionsByRole.get(role) ?? []), permissionKey]);
  }

  return (
    <section id="users" aria-labelledby="users-title" className="max-w-5xl">
      <h2 id="users-title" className="portal-section-title">Gestion des utilisateurs</h2>
      <p className="mt-2 text-sm text-muted-foreground">Les rôles d’administration sont gérés dans Kyros. Les 200 comptes les plus récents s’affichent ici.</p>
      <ul className="mt-4 overflow-hidden rounded-lg border border-border">
        {users.map((user) => {
          const vip = isVip(user.roles, user.isVip);
          const roles = new Set([...user.roles, ...user.roleMappings.map((mapping) => mapping.role)]);
          const roleKeys = [...roles].flatMap((role) => permissionsByRole.get(role) ?? []);
          const autoApprove = autoApproveFrom(combinePermissions(roleKeys, user.userPermissions));
          return (
            <li key={user.id} className="border-b border-border last:border-b-0">
              <details className="group">
                <summary className="grid min-h-16 cursor-pointer list-none grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 px-3 py-2.5 hover:bg-card sm:px-4">
                  <span className="grid size-9 place-items-center rounded-full bg-secondary text-muted-foreground"><UserRound size={17} aria-hidden /></span>
                  <span className="min-w-0">
                    <span className={`block break-words text-sm font-medium ${vip ? "vip-name" : ""}`}>{user.name || user.nickname || "Compte"}</span>
                    <span className="block text-xs break-words text-muted-foreground">
                      {[user.email, user.isActive ? "Actif" : "Désactivé", vip ? "VIP" : null].filter(Boolean).join(" · ")}
                    </span>
                  </span>
                  <ChevronDown size={16} aria-hidden className="text-muted-foreground group-open:rotate-180" />
                </summary>
                <ActionForm action={saveUser} submitLabel="Enregistrer le compte" className="space-y-4 border-t border-border bg-card p-4">
                  <input type="hidden" name="id" value={user.id} />
                  <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                    <label className="form-label">Accès
                      <select className="form-input" name="isActive" defaultValue={String(user.isActive)}>
                        <option value="true">Actif</option><option value="false">Désactivé</option>
                      </select>
                    </label>
                    <label className="form-label">Priorité
                      {isVip(user.roles) ? <>
                        <input type="hidden" name="isVip" value={String(user.isVip)} />
                        <input className="form-input" readOnly value="VIP (rôle Kyros)" />
                      </> : (
                        <select className="form-input" name="isVip" defaultValue={String(user.isVip)}>
                          <option value="false">Standard</option><option value="true">VIP</option>
                        </select>
                      )}
                    </label>
                    <label className="form-label">Quota individuel
                      <input className="form-input" name="requestLimit" type="number" min={1} max={100} defaultValue={user.requestLimit ?? ""} placeholder="Quota du groupe" />
                    </label>
                    <label className="form-label">Identifiant Jellyfin
                      <input className="form-input" name="jellyfinUserId" defaultValue={user.jellyfinUserId ?? ""} maxLength={36} placeholder="UUID du compte vérifié" />
                    </label>
                  </div>
                  <label className="flex min-h-8 items-center gap-2 text-sm">
                    <input type="checkbox" name="autoApprove" defaultChecked={autoApprove} className="size-4 accent-primary" />
                    Approuver automatiquement les demandes de ce compte
                  </label>
                  <p className="text-xs text-muted-foreground">Le réglage d’approbation du compte est prioritaire sur celui de ses rôles.</p>
                </ActionForm>
              </details>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
