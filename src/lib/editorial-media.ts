import spec from "@/config/dk-book-spec.json";
import {
  fruitPhotoText,
  isPhotoMediaType,
  isUsableImageUrl,
} from "@/lib/fruit-media";
import type { SpeciesMedia } from "@/lib/species";

const AVOID_RE = new RegExp(
  `\\b(${spec.mediaSelectionRules.avoidKeywords.join("|")}|blüte|bluete|rispe|blütenstand)\\b`,
  "i",
);
const PREFER_RE = new RegExp(
  `\\b(${spec.mediaSelectionRules.preferKeywords.join("|")}|frucht|aufgeschnitten|fruchtfleisch|ernte)\\b`,
  "i",
);
const FRUIT_AUDIT = new Set(["fruit_close_up", "fruit_on_tree", "cut_fruit"]);
const BLOSSOM_AUDIT = new Set(["flower", "foliage_branch", "herbarium_sheet"]);

export function isBlossomMedia(item: SpeciesMedia): boolean {
  const category = item.audit_category?.trim() ?? "";
  if (BLOSSOM_AUDIT.has(category)) return true;
  return AVOID_RE.test(fruitPhotoText(item));
}

export function isRipeOrCutFruitMedia(item: SpeciesMedia): boolean {
  if (isBlossomMedia(item)) return false;
  const category = item.audit_category?.trim() ?? "";
  if (FRUIT_AUDIT.has(category) && (item.fruit_score == null || item.fruit_score >= 60)) {
    return true;
  }
  if (item.fruit_score != null && item.fruit_score >= 60) return true;
  return PREFER_RE.test(fruitPhotoText(item)) && item.media_type === "fruit";
}

export type EditorialPlateChoice = {
  plate: SpeciesMedia | null;
  rejectedBlossom: boolean;
  needsRefresh: boolean;
};

export function pickEditorialFruitPlate(
  media: SpeciesMedia[],
): EditorialPlateChoice {
  const usable = media.filter(
    (item) => isPhotoMediaType(item.media_type) && isUsableImageUrl(item.url),
  );
  const fruit = usable.filter(isRipeOrCutFruitMedia);
  if (fruit.length) {
    const plate = [...fruit].sort((a, b) => {
      const cut = Number(b.audit_category === "cut_fruit") - Number(a.audit_category === "cut_fruit");
      if (cut !== 0) return cut;
      return (b.fruit_score ?? 0) - (a.fruit_score ?? 0);
    })[0];
    return { plate, rejectedBlossom: false, needsRefresh: false };
  }
  const rejectedBlossom = usable.some(isBlossomMedia) || usable.length > 0;
  return {
    plate: null,
    rejectedBlossom,
    needsRefresh: rejectedBlossom,
  };
}
