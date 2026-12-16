import { notFound } from "next/navigation";
import { ArtSteckbrief } from "@/frucht-buch/ArtSteckbrief";
import { getSteckbriefLive } from "@/lib/catalog/queries";

type PageProps = {
  params: Promise<{ speciesId: string }>;
};

export default async function SpeciesSteckbriefPage({ params }: PageProps) {
  const { speciesId } = await params;
  const result = await getSteckbriefLive(speciesId);
  if (!result.data) notFound();
  return <ArtSteckbrief data={result.data} />;
}
