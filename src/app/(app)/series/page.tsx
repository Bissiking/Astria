import { CatalogScreen } from "@/components/media/catalog-screen";

export const metadata = { title: "Séries" };

export default function SeriesPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return <CatalogScreen type="tv" searchParams={searchParams} />;
}
