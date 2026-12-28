import { notFound } from "next/navigation";
import { BookFlow } from "@/frucht-buch/BookFlow";
import { genusOutlookId } from "@/lib/book-pages";
import { getBookLeafMetaForSearch } from "@/lib/catalog/queries";
import { emptySearchState } from "@/lib/filters";
import { readRequestLocale } from "@/lib/app-locale-server";

type PageProps = {
  params: Promise<{ genus: string }>;
  searchParams: Promise<{ lang?: string; locale?: string }>;
};

export default async function GenusOutlookPage({
  params,
  searchParams,
}: PageProps) {
  const { genus: rawGenus } = await params;
  const query = await searchParams;
  const locale = await readRequestLocale(query.lang, query.locale);
  const genus = decodeURIComponent(rawGenus).trim();
  if (!genus) notFound();
  const leafId = genusOutlookId(genus);
  const result = await getBookLeafMetaForSearch(leafId, {
    scope: "fruits",
    search: emptySearchState(),
    language: locale,
    locale,
  });
  if (!result.outlook) notFound();
  return (
    <BookFlow
      start="leaf"
      initialOutlook={result.outlook}
      initialMeta={{
        pageNumber: result.pageNumber,
        pageCount: Math.max(result.pageCount, 1),
        prevId: result.prevId,
        nextId: result.nextId,
      }}
      initialLanguage={locale}
    />
  );
}
