import { notFound } from "next/navigation";
import { BookFlow } from "@/frucht-buch/BookFlow";
import { querySpeciesSteckbrief } from "@/lib/catalog/locale-query";
import { getBookLeafMeta } from "@/lib/catalog/queries";
import { parseBookLanguage } from "@/lib/book-sort";

type PageProps = {
  params: Promise<{ speciesId: string }>;
  searchParams: Promise<{ lang?: string; locale?: string }>;
};

export default async function SpeciesSteckbriefPage({
  params,
  searchParams,
}: PageProps) {
  const { speciesId } = await params;
  const query = await searchParams;
  const locale = parseBookLanguage(query.lang ?? query.locale);
  const result = await querySpeciesSteckbrief(speciesId, locale);
  if (!result.data) notFound();
  const meta = await getBookLeafMeta(speciesId, result.data.profile.used_parts);
  return (
    <BookFlow start="leaf" initialData={result.data} initialMeta={meta} />
  );
}
