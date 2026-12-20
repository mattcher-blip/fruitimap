import { notFound } from "next/navigation";
import { BookReader } from "@/frucht-buch/BookReader";
import { genusOutlookId } from "@/lib/book-pages";
import { getBookLeafMetaForSearch } from "@/lib/catalog/queries";
import { emptySearchState } from "@/lib/filters";

type PageProps = {
  params: Promise<{ genus: string }>;
};

export default async function GenusOutlookPage({ params }: PageProps) {
  const { genus: rawGenus } = await params;
  const genus = decodeURIComponent(rawGenus).trim();
  if (!genus) notFound();
  const leafId = genusOutlookId(genus);
  const result = await getBookLeafMetaForSearch(leafId, {
    scope: "fruits",
    search: emptySearchState(),
  });
  if (!result.outlook) notFound();
  return (
    <BookReader
      initialOutlook={result.outlook}
      initialMeta={{
        pageNumber: result.pageNumber,
        pageCount: Math.max(result.pageCount, 1),
        prevId: result.prevId,
        nextId: result.nextId,
      }}
    />
  );
}
