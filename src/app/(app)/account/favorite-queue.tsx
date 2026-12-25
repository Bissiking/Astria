import Link from "next/link";
import type { User } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { nextQueueDate } from "@/modules/requests/queue";
import type { RequestPolicy } from "@/modules/requests/policy";
import { ActionForm } from "@/components/action-form";
import { updateFavorite } from "./actions";

const date = new Intl.DateTimeFormat("fr-FR", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Paris" });

export async function FavoriteQueue({ user, policy, full, pageNumber }: {
  user: Pick<User, "id" | "queueLastPromotedAt">; policy: RequestPolicy; full: boolean; pageNumber: number;
}) {
  const where = { userId: user.id };
  const [favorites, media, games] = await Promise.all([
    db.favorite.findMany({ where, orderBy: [{ autoRequest: "desc" }, { createdAt: "asc" }, { id: "asc" }], take: 500 }),
    db.request.aggregate({ where, _max: { completedAt: true } }),
    db.gameRequest.aggregate({ where, _max: { completedAt: true } }),
  ]);
  const completed = new Date(Math.max(media._max.completedAt?.getTime() ?? 0, games._max.completedAt?.getTime() ?? 0));
  const queued = favorites.filter((item) => item.autoRequest).length;
  const now = new Date();
  const sorted = favorites.toSorted((a, b) => Number(b.autoRequest) - Number(a.autoRequest) ||
    Number(a.mediaType === "tv" && a.scopeKey === "all") - Number(b.mediaType === "tv" && b.scopeKey === "all"));
  const pages = Math.ceil(sorted.length / 5);
  const page = Number.isSafeInteger(pageNumber) && pageNumber > 0 ? Math.min(pageNumber, pages) : 1;
  const rows = sorted.slice((page - 1) * 5, page * 5).map((item) => {
    const season = item.scopeKey.startsWith("season:") ? item.scopeKey.slice(7) : null;
    const href = item.mediaType === "game" ? null : `/media/${item.mediaType}/${item.externalId}${season ? `?saison=${season}` : ""}`;
    const due = nextQueueDate(item.createdAt, completed, user.queueLastPromotedAt, policy.cooldownDays);
    const status = full ? "Quota atteint" : due > now ? `Au plus tôt le ${date.format(due)}` : "Délai écoulé";
    return <li key={item.id} className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0 flex-1 sm:basis-36 wrap-anywhere">
        {href ? <Link href={href} className="font-semibold hover:text-accent-foreground">{item.title}</Link> : <strong>{item.title}</strong>}
        <p className="mt-1 text-xs text-muted-foreground">{item.platformName || (season ? `Saison ${season}` : item.scopeKey === "all" ? "Série complète · priorité basse" : "Film")}</p>
        {item.autoRequest && <p className="mt-1 text-xs text-pending">En file · {status}</p>}
      </div>
      <div className="flex flex-wrap gap-2">
        {([item.autoRequest ? "pause" : "queue", "remove"] as const).map((operation) =>
          <ActionForm key={operation} action={updateFavorite} className="max-w-44" submitVariant={operation === "remove" ? "ghost" : "outline"}
            submitLabel={operation === "queue" ? "Mettre en file" : operation === "pause" ? "Suspendre" : "Retirer"}>
            <input type="hidden" name="id" value={item.id} />
            <input type="hidden" name="operation" value={operation} />
          </ActionForm>)}
      </div>
    </li>;
  });
  return <section id="favoris" className="mt-7 scroll-mt-32 border-t border-border pt-6">
    <h2 className="portal-section-title">Mes favoris</h2>
    {!rows.length ? <p className="mt-3 text-sm text-muted-foreground">Gardez un <Link className="portal-link" href="/films">film</Link> ou une <Link className="portal-link" href="/series">série</Link> pour plus tard depuis sa fiche.</p> : <>
      <p className="mt-2 text-sm text-muted-foreground">{queued} en file sur {rows.length} · Les titres en file seront demandés automatiquement selon votre quota et le délai prévu.</p>
      <details className="mt-2 text-sm text-muted-foreground">
        <summary className="portal-link cursor-pointer">Quand part ma demande ?</summary>
        <p className="mt-2">Le délai de {policy.cooldownDays} jours commence au dernier ajout du favori, à la dernière clôture ou au dernier envoi automatique, selon la date la plus récente. Le serveur doit avoir moins de {policy.maxQueueLoad} demandes actives. Les VIP passent en premier, puis les favoris les plus anciens à priorité égale.</p>
      </details>
      <ul className="divide-y divide-border">{rows}</ul>
      {pages > 1 && <nav aria-label="Pages des favoris" className="flex items-center justify-between text-sm">
        {page > 1 ? <Link className="portal-control" href={`/account?favoris=${page - 1}#favoris`}>Précédente</Link> : <span />}
        {page} / {pages}
        {page < pages ? <Link className="portal-control" href={`/account?favoris=${page + 1}#favoris`}>Suivante</Link> : <span />}
      </nav>}
    </>}
  </section>;
}
