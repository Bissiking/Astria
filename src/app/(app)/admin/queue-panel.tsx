import Image from "next/image";
import Link from "next/link";
import { Film, Gamepad2, Music2, SlidersHorizontal, Tv } from "lucide-react";
import { db } from "@/lib/db";
import { toRouteMediaType } from "@/lib/media-type";
import { activeWhere, compareQueue, isVip } from "@/modules/requests/policy";
import { RequestStatusBadge } from "@/components/requests/status-badge";
import { movieProgressById } from "@/modules/media/movie-progress";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { RequestActions } from "./request-actions";
import type { RequestStatus } from "@/generated/prisma/client";
import styles from "./queue.module.css";

const filters = [
  { id: "active", label: "Demandes en cours" },
  { id: "pending", label: "En attente", status: "PENDING" },
  { id: "available", label: "Disponibles", status: "AVAILABLE" },
  { id: "rejected", label: "Refusées", status: "REJECTED" },
  { id: "error", label: "En erreur", status: "ERROR" },
  { id: "all", label: "Toutes les demandes" },
] as const satisfies readonly { id: string; label: string; status?: RequestStatus }[];

export async function QueuePanel({ filter }: { filter?: string }) {
  const selected = filters.find((entry) => entry.id === filter) ?? filters[0];
  const where = selected.id === "all" ? {} : "status" in selected ? { status: selected.status } : activeWhere;
  const orderBy = [{ priority: "desc" }, { createdAt: "asc" }, { id: "asc" }] as const;
  const user = { select: { name: true, nickname: true, roles: true, isVip: true } } as const;
  const [media, games] = await Promise.all([
    db.request.findMany({ where, orderBy: [...orderBy], take: 100, include: { user } }),
    db.gameRequest.findMany({ where, orderBy: [...orderBy], take: 100, include: { user } }),
  ]);
  const movieProgress = await movieProgressById(
    media.filter((request) => request.mediaType === "MOVIE").map((request) => request.tmdbId), "global",
  );
  const queue = [
    ...media.map((r) => ({
      ...r,
      kind: "media" as const,
      scope: r.mediaType === "MOVIE" ? "Film" : r.mediaType === "ALBUM" ? "Album" : r.scopeKey === "all" ? "Série complète" : `Saison ${r.requestedSeasons.join(", ")}`,
    })),
    ...games.map((r) => ({ ...r, kind: "game" as const, scope: r.platformName, posterPath: null })),
  ].sort(compareQueue);

  return (
    <section id="queue" aria-labelledby="queue-title" className="min-w-0 scroll-mt-32">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 id="queue-title" className="portal-section-title">File de demandes</h2>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button type="button" variant="outline" size="lg" className="bg-secondary px-3 text-xs max-md:min-h-11">
              <SlidersHorizontal aria-hidden /> Filtrer
              {selected.id !== "active" && <span className="font-normal text-accent-foreground">· {selected.label}</span>}
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="min-w-48">
            {filters.map((entry) => (
              <DropdownMenuItem key={entry.id} asChild className="min-h-9">
                <Link href={entry.id === "active" ? "/admin" : `/admin?etat=${entry.id}`} scroll={false}
                  aria-current={selected.id === entry.id ? "true" : undefined}
                  className={selected.id === entry.id ? "text-accent-foreground" : undefined}>
                  {entry.label}
                </Link>
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {queue.length === 0 ? (
        <div className="rounded-lg border border-border bg-card px-4 py-9 text-center text-sm text-muted-foreground">
          <p>Aucune demande pour ce filtre.</p>
          {selected.id !== "all" && <Link className="portal-link mt-2 inline-flex" href="/admin?etat=all" scroll={false}>Voir toutes les demandes</Link>}
        </div>
      ) : (
        <div className="overflow-hidden rounded-lg border border-border">
          <table role="table" aria-labelledby="queue-title" className={styles.table}>
            <thead role="rowgroup">
              <tr role="row">
                <th scope="col" role="columnheader">Titre</th>
                <th scope="col" role="columnheader">Demandé par</th>
                <th scope="col" role="columnheader">Priorité</th>
                <th scope="col" role="columnheader">Statut</th>
                <th scope="col" role="columnheader"><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody role="rowgroup">
              {queue.map((request) => {
                const vip = isVip(request.user.roles, request.user.isVip);
                const href = request.kind === "game" || request.mediaType === "ALBUM"
                  ? null : `/media/${toRouteMediaType(request.mediaType)}/${request.tmdbId}`;
                const Icon = request.kind === "game" ? Gamepad2 : request.mediaType === "ALBUM" ? Music2 : request.mediaType === "SERIES" ? Tv : Film;
                const poster = request.posterPath && href ? `https://image.tmdb.org/t/p/w185${request.posterPath}` : null;
                const progress = request.kind === "media" && request.mediaType === "MOVIE" ? movieProgress.get(request.tmdbId) : undefined;
                return (
                  <tr key={request.id} role="row">
                    <th scope="row" role="rowheader">
                      <div className="flex items-center gap-2.5">
                        <span className="relative grid h-10.5 w-7.5 shrink-0 place-items-center overflow-hidden rounded-sm bg-card text-muted-foreground">
                          {poster ? <Image src={poster} alt="" fill sizes="30px" className="object-cover" /> : <Icon size={15} aria-hidden />}
                        </span>
                        <span className="min-w-0">
                          <span className="block leading-snug font-semibold">{request.title}</span>
                          <span className="mt-1 block text-xs font-normal text-muted-foreground">{request.scope}</span>
                        </span>
                      </div>
                    </th>
                    <td role="cell">
                      <span className="sr-only md:hidden">Demandé par </span>
                      <span className={vip ? "vip-name" : undefined}>{request.user.name || request.user.nickname || "Compte"}</span>
                    </td>
                    <td role="cell">
                      <span className="sr-only md:hidden">Priorité </span>
                      <span className={request.priority === 200 ? "vip-name" : "text-muted-foreground"}>
                        {request.priority === 10 ? "Basse" : request.priority === 200 ? "VIP" : "Normale"}
                      </span>
                    </td>
                    <td role="cell"><RequestStatusBadge status={request.status} movieProgress={progress} plain /></td>
                    <td role="cell">
                      <RequestActions id={request.id} title={request.title} scope={request.scope}
                        status={request.status} movieProgress={progress} kind={request.kind} href={href} rejectionReason={request.rejectionReason} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <p className="mt-3.5 text-xs leading-relaxed text-muted-foreground">La priorité VIP est appliquée automatiquement selon le rôle du compte.</p>
    </section>
  );
}
