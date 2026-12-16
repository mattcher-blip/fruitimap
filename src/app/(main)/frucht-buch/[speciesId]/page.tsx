import { notFound } from "next/navigation";
import { ArtSteckbrief } from "@/frucht-buch/ArtSteckbrief";
import { getSteckbriefById } from "@/lib/species";

type PageProps = {
  params: Promise<{ speciesId: string }>;
};

export default async function SpeciesSteckbriefPage({ params }: PageProps) {
  const { speciesId } = await params;
  const data = getSteckbriefById(speciesId);
  if (!data) notFound();
  return <ArtSteckbrief data={data} />;
}
