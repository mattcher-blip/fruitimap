import { notFound } from "next/navigation";
import { BookFlow } from "@/frucht-buch/BookFlow";
import { querySpeciesSteckbrief } from "@/lib/catalog/locale-query";
import { getBookLeafMeta } from "@/lib/catalog/queries";
import { emptySearchState } from "@/lib/filters";
import { readRequestLocale } from "@/lib/app-locale-server";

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
  const locale = await readRequestLocale(query.lang, query.locale);
  const result = await querySpeciesSteckbrief(speciesId, locale);
  if (!result.data) notFound();
  const meta = await getBookLeafMeta(speciesId, result.data.profile.used_parts, undefined, {
    scope: "fruits",
    search: emptySearchState(),
    language: locale,
    locale,
  });
  return (
    <BookFlow
      start="leaf"
      initialData={result.data}
      initialMeta={meta}
      initialLanguage={locale}
    />
  );
}
