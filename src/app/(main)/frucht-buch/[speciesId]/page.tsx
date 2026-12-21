import { notFound } from "next/navigation";
import { BookReader } from "@/frucht-buch/BookReader";
import { querySpeciesSteckbrief } from "@/lib/catalog/locale-query";
import { getBookLeafMeta } from "@/lib/catalog/queries";

type PageProps = {
  params: Promise<{ speciesId: string }>;
};

export default async function SpeciesSteckbriefPage({ params }: PageProps) {
  const { speciesId } = await params;
  const result = await querySpeciesSteckbrief(speciesId, "de");
  if (!result.data) notFound();
  const meta = await getBookLeafMeta(speciesId, result.data.profile.used_parts);
  return <BookReader initialData={result.data} initialMeta={meta} />;
}
