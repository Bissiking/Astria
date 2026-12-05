import { CatalogScreen } from "@/components/media/catalog-screen";

export const metadata = { title: "Films" };

export default function FilmsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return <CatalogScreen type="movie" searchParams={searchParams} />;
}
