import {
  DK_BOOK_SPEC,
  MANGO_CULTIVAR_PLACEHOLDERS,
  type CultivarEntry,
  type CultivarGridSize,
} from "@/config/dk-book-spec";

export const MANGO_SPECIES_ID = "feb289da-7a00-4408-809c-0348952818ec";

export function cultivarsForSpecies(speciesId: string): CultivarEntry[] {
  if (!DK_BOOK_SPEC.cultivarGallery.enabledWhenHasCultivars) return [];
  if (speciesId === MANGO_SPECIES_ID) return MANGO_CULTIVAR_PLACEHOLDERS;
  return [];
}

export function cultivarPageCount(
  cultivars: CultivarEntry[],
  gridSize: CultivarGridSize = DK_BOOK_SPEC.cultivarGallery.defaultGridSize,
): number {
  if (!cultivars.length) return 0;
  return Math.ceil(cultivars.length / gridSize);
}

export function cultivarPageSlice(
  cultivars: CultivarEntry[],
  pageIndex: number,
  gridSize: CultivarGridSize,
): CultivarEntry[] {
  const start = pageIndex * gridSize;
  return cultivars.slice(start, start + gridSize);
}
