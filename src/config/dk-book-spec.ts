// src/config/dk-book-spec.ts
export type CultivarGridSize = 6 | 9;

export interface CultivarEntry {
  id: string;
  name: string;
  note?: string;
  imageUrl?: string | null;
  needsImageGen: boolean;
}

export interface DkBookSpec {
  version: string;
  pageMode: "single-default-dynamic-overflow";
  aspectRatio: {
    desktop: "4:3" | "auto-wide";
    mobile: "390px-no-overflow";
  };
  typography: {
    fontFamily: "sans-serif-only";
    allowSerif: false;
    stickySpeciesTitleOnAllPages: true;
    disallowMidSentenceEllipsis: true;
    usdaBadgeNoWrap: true;
  };
  surfaceAndBorders: {
    style: "hairline-and-whitespace";
    nestedCards: false;
    doubleBorders: false;
    hideStatusBadges: ["Warnhinweis", "Review nötig", "Foto prüfen"];
    collapseRepeatedWarningsIntoSingleCalmLine: true;
  };
  headerIcons: {
    maxCount: 5;
    allowed: [
      "trash-soft-exclude",
      "media-refresh",
      "search",
      "theme-toggle",
      "filter-menu"
    ];
  };
  pageOrder: [
    "hero-photo-and-hook",
    "taste-and-aroma",
    "culinary-use",
    "cultivation-and-map",
    "compact-legend"
  ];
  curatorDrawer: {
    position: "below-book-divider";
    defaultCollapsed: true;
    includes: ["notes", "bookmarks", "wishlist", "map-jump"];
  };
  cultivarGallery: {
    enabledWhenHasCultivars: true;
    gridSizes: CultivarGridSize[];
    defaultGridSize: CultivarGridSize;
    keepSpeciesTitleAtTop: true;
    placeholderMode: "batch-generatable";
  };
}

export const DK_BOOK_SPEC: DkBookSpec = {
  version: "1.0.0",
  pageMode: "single-default-dynamic-overflow",
  aspectRatio: {
    desktop: "4:3",
    mobile: "390px-no-overflow",
  },
  typography: {
    fontFamily: "sans-serif-only",
    allowSerif: false,
    stickySpeciesTitleOnAllPages: true,
    disallowMidSentenceEllipsis: true,
    usdaBadgeNoWrap: true,
  },
  surfaceAndBorders: {
    style: "hairline-and-whitespace",
    nestedCards: false,
    doubleBorders: false,
    hideStatusBadges: ["Warnhinweis", "Review nötig", "Foto prüfen"],
    collapseRepeatedWarningsIntoSingleCalmLine: true,
  },
  headerIcons: {
    maxCount: 5,
    allowed: [
      "trash-soft-exclude",
      "media-refresh",
      "search",
      "theme-toggle",
      "filter-menu",
    ],
  },
  pageOrder: [
    "hero-photo-and-hook",
    "taste-and-aroma",
    "culinary-use",
    "cultivation-and-map",
    "compact-legend",
  ],
  curatorDrawer: {
    position: "below-book-divider",
    defaultCollapsed: true,
    includes: ["notes", "bookmarks", "wishlist", "map-jump"],
  },
  cultivarGallery: {
    enabledWhenHasCultivars: true,
    gridSizes: [6, 9],
    defaultGridSize: 6,
    keepSpeciesTitleAtTop: true,
    placeholderMode: "batch-generatable",
  },
};

export const MANGO_CULTIVAR_PLACEHOLDERS: CultivarEntry[] = [
  { id: "mango-alphonso", name: "Alphonso", needsImageGen: true },
  { id: "mango-keitt", name: "Keitt", needsImageGen: true },
  { id: "mango-kent", name: "Kent", needsImageGen: true },
  { id: "mango-haden", name: "Haden", needsImageGen: true },
  { id: "mango-tommy-atkins", name: "Tommy Atkins", needsImageGen: true },
  { id: "mango-nam-dok-mai", name: "Nam Doc Mai", needsImageGen: true },
  { id: "mango-ataulfo", name: "Ataulfo", needsImageGen: true },
  { id: "mango-palmer", name: "Palmer", needsImageGen: true },
  { id: "mango-rosa", name: "Rosa", needsImageGen: true },
  { id: "mango-carabao", name: "Carabao (Manila)", needsImageGen: true },
  { id: "mango-kensington-pride", name: "Kensington Pride", needsImageGen: true },
  { id: "mango-r2e2", name: "R2E2", needsImageGen: true },
  { id: "mango-glen", name: "Glenn", needsImageGen: true },
  { id: "mango-valencia-pride", name: "Valencia Pride", needsImageGen: true },
  { id: "mango-edward", name: "Edward", needsImageGen: true },
  { id: "mango-julie", name: "Julie", needsImageGen: true },
  { id: "mango-mallika", name: "Mallika", needsImageGen: true },
  { id: "mango-dasheri", name: "Dasheri", needsImageGen: true },
  { id: "mango-langra", name: "Langra", needsImageGen: true },
  { id: "mango-osteen", name: "Osteen", needsImageGen: true },
];