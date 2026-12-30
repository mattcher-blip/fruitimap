import type { SupabaseClient } from "@supabase/supabase-js";

export const BOOK_EDGE_GREEN = "#1E4D3B";

export type BookPlateCredit = {
  speciesId: string;
  mediaId: string | null;
  url: string | null;
  license: string | null;
  attribution: string | null;
  groupColorHex: string;
  isBookmarkedDogEar: boolean;
};

type CurationRow = {
  species_id: string;
  plate_media_id?: string | null;
  plate_url?: string | null;
  plate_license?: string | null;
  plate_attribution?: string | null;
  group_color_hex?: string | null;
  is_bookmarked_dog_ear?: boolean | null;
};

let plateColumnsAvailable: boolean | null = null;

function asCredit(row: CurationRow): BookPlateCredit {
  return {
    speciesId: row.species_id,
    mediaId: row.plate_media_id ?? null,
    url: row.plate_url ?? null,
    license: row.plate_license ?? null,
    attribution: row.plate_attribution ?? null,
    groupColorHex: row.group_color_hex?.trim() || BOOK_EDGE_GREEN,
    isBookmarkedDogEar: row.is_bookmarked_dog_ear === true,
  };
}

export async function loadBookPlateCredits(
  client: SupabaseClient,
  speciesIds: string[],
): Promise<Map<string, BookPlateCredit>> {
  const credits = new Map<string, BookPlateCredit>();
  const ids = [...new Set(speciesIds.filter(Boolean))];
  if (ids.length === 0) return credits;

  const selectWithPlate =
    "species_id, plate_media_id, plate_url, plate_license, plate_attribution, group_color_hex, is_bookmarked_dog_ear";
  const selectBase =
    "species_id, group_color_hex, is_bookmarked_dog_ear";

  const query = async (select: string) =>
    client.from("fruitimap_book_curation").select(select).in("species_id", ids);

  let result =
    plateColumnsAvailable === false
      ? await query(selectBase)
      : await query(selectWithPlate);

  if (result.error && plateColumnsAvailable !== false) {
    plateColumnsAvailable = false;
    result = await query(selectBase);
  } else if (!result.error && plateColumnsAvailable !== false) {
    plateColumnsAvailable = true;
  }

  if (result.error) return credits;
  for (const raw of result.data ?? []) {
    const row = raw as unknown as CurationRow;
    credits.set(row.species_id, asCredit(row));
  }
  return credits;
}

export function preferBookPlateMedia<T extends { id: string; is_cover?: boolean }>(
  media: T[],
  mediaId: string | null | undefined,
): T[] {
  if (!mediaId) return media;
  return [...media].sort((a, b) => {
    if (a.id === mediaId) return -1;
    if (b.id === mediaId) return 1;
    return 0;
  }).map((item) =>
    item.id === mediaId ? { ...item, is_cover: true } : item,
  );
}
