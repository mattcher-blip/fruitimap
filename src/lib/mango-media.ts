import type { SpeciesMedia } from "@/lib/species";
import { MANGO_SPECIES_ID } from "@/lib/dk-cultivars";

/**
 * Verified mango plates from public iNaturalist / Wikimedia Commons APIs.
 * Focus: ripe fruit, cut fruit, seed, named cultivars. No blossom panicles.
 *
 * 1. Harvested fruit — iNaturalist photo 176944953
 *    https://inaturalist-open-data.s3.amazonaws.com/photos/176944953/medium.jpg
 *    CC BY-SA · Dairon Cuevas Riveras
 * 2. Ripe fruit on tree — iNaturalist photo 290252596
 *    https://inaturalist-open-data.s3.amazonaws.com/photos/290252596/medium.jpg
 *    CC0 · no rights reserved
 * 3. Cut fruit — Wikimedia Commons File:Cut mangoes on plate.jpg
 *    https://upload.wikimedia.org/wikipedia/commons/b/b2/Cut_mangoes_on_plate.jpg
 *    CC BY-SA 4.0 · Shahzaib Damn Cruze
 * 4. Seed — iNaturalist photo 35073385
 *    https://inaturalist-open-data.s3.amazonaws.com/photos/35073385/medium.jpeg
 *    CC BY-SA · Lena Struwe
 *
 * Cultivar tiles:
 * - Alphonso — File:Alphonso mango.jpg · Public domain · G patkar
 * - Dasheri — File:'Dasheri' mango.jpg · CC BY-SA 4.0 · Salil Kumar Mukherjee
 */

function plate(
  partial: Omit<SpeciesMedia, "species_id" | "media_type" | "is_primary"> & {
    media_type?: string;
    is_primary?: boolean;
  },
): SpeciesMedia {
  return {
    species_id: MANGO_SPECIES_ID,
    media_type: partial.media_type ?? "fruit",
    fruit_score: 90,
    needs_review: false,
    ...partial,
    is_primary: partial.is_primary ?? false,
  };
}

export const MANGO_HERO_PLATE = plate({
  id: "mango-harvest-inat-176944953",
  url: "https://inaturalist-open-data.s3.amazonaws.com/photos/176944953/medium.jpg",
  caption: "Mangifera indica · geerntete Früchte",
  alt_text: "Geerntete Mangos",
  is_primary: true,
  source_name: "iNaturalist",
  source: "https://www.inaturalist.org/photos/176944953",
  external_id: "176944953",
  attribution: "(c) Dairon Cuevas Riveras, some rights reserved (CC BY-SA)",
  license: "CC-BY-SA",
  audit_category: "fruit_close_up",
});

export const MANGO_TREE_PLATE = plate({
  id: "mango-tree-inat-290252596",
  url: "https://inaturalist-open-data.s3.amazonaws.com/photos/290252596/medium.jpg",
  caption: "Mangifera indica · reife Frucht am Baum",
  alt_text: "Reife Mango am Baum",
  source_name: "iNaturalist",
  source: "https://www.inaturalist.org/photos/290252596",
  external_id: "290252596",
  attribution: "no rights reserved (CC0)",
  license: "CC0",
  audit_category: "fruit_on_tree",
});

export const MANGO_CUT_PLATE = plate({
  id: "mango-cut-commons-plate",
  url: "https://upload.wikimedia.org/wikipedia/commons/thumb/b/b2/Cut_mangoes_on_plate.jpg/960px-Cut_mangoes_on_plate.jpg",
  caption: "Mangifera indica · Anschnitt",
  alt_text: "Aufgeschnittene Mango",
  source_name: "Wikimedia Commons",
  source: "https://commons.wikimedia.org/wiki/File:Cut_mangoes_on_plate.jpg",
  external_id: "110712672",
  attribution: "Shahzaib Damn Cruze, CC BY-SA 4.0",
  license: "CC-BY-SA-4.0",
  audit_category: "cut_fruit",
});

export const MANGO_SEED_PLATE = plate({
  id: "mango-seed-inat-35073385",
  url: "https://inaturalist-open-data.s3.amazonaws.com/photos/35073385/medium.jpeg",
  caption: "Mangifera indica · Samen",
  alt_text: "Mangosamen",
  source_name: "iNaturalist",
  source: "https://www.inaturalist.org/photos/35073385",
  external_id: "35073385",
  attribution: "(c) Lena Struwe, some rights reserved (CC BY-SA)",
  license: "CC-BY-SA",
  audit_category: "fruit_close_up",
  media_type: "image",
});

const CULTIVAR_IMAGES: Record<string, string> = {
  Alphonso:
    "https://upload.wikimedia.org/wikipedia/commons/thumb/7/79/Alphonso_mango.jpg/960px-Alphonso_mango.jpg",
  Dasheri:
    "https://upload.wikimedia.org/wikipedia/commons/thumb/c/cd/%27Dasheri%27_mango.jpg/960px-%27Dasheri%27_mango.jpg",
};

export function mangoCultivarImage(name: string): string | null {
  return CULTIVAR_IMAGES[name] ?? null;
}
