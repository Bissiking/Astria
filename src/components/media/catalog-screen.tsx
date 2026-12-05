import { Catalog } from "./catalog";
import { CatalogAttribution } from "./catalog-attribution";
import { catalogFilters, type CatalogPage } from "@/lib/catalog";
import { getCatalogPage } from "@/modules/media/catalog";
import { scopeForSubject } from "@/modules/media";
import { requireSession } from "@/modules/auth/session";
import { allGenres, type MediaType } from "@/modules/tmdb";

export async function CatalogScreen({ type, searchParams }: {
  type: MediaType;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [session, query] = await Promise.all([requireSession(), searchParams]);
  const scope = await scopeForSubject(session.user.sub);
  const parsed = catalogFilters.safeParse(query);
  const filters = parsed.success ? parsed.data : catalogFilters.parse({});
  const [first, genres] = await Promise.allSettled([
    getCatalogPage(type, filters, 1, session.user.id, scope),
    allGenres(type),
  ]);
  const initial: CatalogPage | null = first.status === "fulfilled" ? first.value : null;
  return <div className="portal-shell pb-12 pt-8 lg:pt-10">
    <Catalog type={type} initial={initial} initialFilters={filters} genres={genres.status === "fulfilled" ? genres.value : []} account={session.user.id} />
    <CatalogAttribution />
  </div>;
}
