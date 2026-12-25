import Link from "next/link";
import Image from "next/image";
import { Gamepad2, Film } from "lucide-react";
import { db } from "@/lib/db";
import { ActionForm } from "@/components/action-form";
import { FavoriteButton } from "@/components/requests/favorite-button";
import { key, loadMedia, ref } from "@/modules/taste/media";
import { removeGameFavorite } from "./actions";

const filters = [["all","Tous"],["movie","Films"],["tv","Séries"],["game","Jeux"]];
const size = 12;

export async function Favorites({ userId, page, filter }: { userId: string; page: number; filter?: string }) {
  const type = filters.find(([id]) => id === filter)?.[0] ?? "all";
  const where = { userId, ...(type === "all" ? {} : { mediaType: type }) };
  const total = await db.favorite.count({ where });
  const pages = Math.ceil(total / size);
  const current = Math.max(1, Math.min(pages, Math.floor(page) || 1));
  const rows = await db.favorite.findMany({ where, orderBy: [{ createdAt: "desc" }, { id: "asc" }],
    take: size, skip: (current - 1) * size });
  const media = await loadMedia(rows.flatMap(row => row.mediaType === "game" ? [] : [ref(row.mediaType, row.externalId)]), size);
  const href = (kind: string, n = 1) => "?type=" + kind + "&favoris=" + n + "#favoris";
  return <section id="favoris" className="mt-8 scroll-mt-24 border-t border-border pt-6">
    <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
      <h2 className="portal-section-title">Mes favoris · {total}</h2>
      <nav aria-label="Types de favoris" className="flex flex-wrap gap-1">
        {filters.map(([id,label]) => <Link key={id} href={href(id)} aria-current={type === id ? "page" : undefined}
          className="rounded-full px-3 py-2 text-sm text-muted-foreground hover:text-foreground aria-current:bg-accent aria-current:text-accent-foreground">{label}</Link>)}
      </nav>
    </div>
    {!total && <p className="text-sm text-muted-foreground">Aucun favori ici. Utilisez le cœur sur une fiche pour la retrouver dans cette collection.</p>}
    <ul className="grid grid-cols-2 gap-4 sm:grid-cols-4 lg:grid-cols-6">
      {rows.map(row => {
        const item = row.mediaType === "game" ? null : ref(row.mediaType, row.externalId);
        const poster = item && media.get(key(item))?.posterPath;
        const content = <>
          <div className="poster-frame relative grid place-items-center overflow-hidden rounded-lg bg-card">
            {poster ? <Image fill sizes="(max-width:640px) 45vw, 200px" src={"https://image.tmdb.org/t/p/w342" + poster} alt="" /> :
              item ? <Film className="text-muted-foreground" /> : <Gamepad2 />}
          </div>
          <p className="mt-2 line-clamp-2 text-sm font-semibold">{row.title}</p>
          <p className="text-xs text-muted-foreground">{row.platformName ?? (row.mediaType === "movie" ? "Film" : "Série")}</p>
        </>;
        return <li key={row.id} className="relative min-w-0">
          {item ? <><Link prefetch={false} href={"/media/" + item.mediaType + "/" + item.tmdbId}>{content}</Link>
            <div className="absolute right-1 top-1"><FavoriteButton {...item} saved /></div></> :
            <>{content}<ActionForm action={removeGameFavorite} submitLabel="Retirer" submitVariant="ghost">
              <input type="hidden" name="id" value={row.id} /></ActionForm></>}
        </li>;
      })}
    </ul>
    {pages > 1 && <nav aria-label="Pages des favoris" className="mt-5 flex justify-center gap-4 text-sm">
      {current > 1 && <Link className="portal-link" href={href(type,current-1)}>Précédente</Link>}
      {current} / {pages}
      {current < pages && <Link className="portal-link" href={href(type,current+1)}>Suivante</Link>}
    </nav>}
  </section>;
}
