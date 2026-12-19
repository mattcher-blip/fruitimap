import { notFound } from "next/navigation";
import { BookReader } from "@/frucht-buch/BookReader";
import { getBookLeafMeta, getSteckbriefLive } from "@/lib/catalog/queries";

type PageProps = {
  params: Promise<{ speciesId: string }>;
};

export default async function SpeciesSteckbriefPage({ params }: PageProps) {
  const { speciesId } = await params;
  const result = await getSteckbriefLive(speciesId);
  if (!result.data) notFound();
  const meta = await getBookLeafMeta(speciesId, result.data.profile.used_parts);
  return <BookReader initialData={result.data} initialMeta={meta} />;
}
