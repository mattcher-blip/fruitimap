import worldCountries from "@/lib/data/world-countries.json";
import type { SpeciesRegion } from "@/lib/species";

export type WorldCountry = {
  id: string;
  name: string;
  path: string;
  keys: string[];
  iso2: string;
  iso3: string;
  continent: string;
};

type CountryFeature = {
  properties: {
    name?: string | null;
    nameDe?: string | null;
    nameEn?: string | null;
    admin?: string | null;
    iso2?: string | null;
    iso3?: string | null;
    continent?: string | null;
  };
  geometry:
    | { type: "Polygon"; coordinates: number[][][] }
    | { type: "MultiPolygon"; coordinates: number[][][][] }
    | null;
};

const WIDTH = 360;
const HEIGHT = 180;

const CONTINENT_ALIASES: Record<string, string[]> = {
  europe: ["europa"],
  africa: ["afrika"],
  asia: ["asien"],
  "north america": ["nordamerika", "northern america"],
  "south america": ["suedamerika", "sudamerika", "southern america"],
  oceania: ["ozeanien", "australia"],
  antarctica: ["antarktis"],
};

const NAME_ALIASES: Record<string, string[]> = {
  "united states of america": ["united states", "usa", "us"],
  russia: ["russian federation"],
  "czech republic": ["czechia"],
  czechia: ["czech republic"],
  vietnam: ["viet nam"],
  "viet nam": ["vietnam"],
  "south korea": ["korea", "republic of korea"],
  "north korea": ["dem. rep. korea", "dprk"],
  "bosnia and herzegovina": ["bosnia"],
  "ivory coast": ["cote d ivoire", "cote d'ivoire"],
  "democratic republic of the congo": ["dr congo", "congo kinshasa", "zaire"],
  "republic of the congo": ["congo", "congo brazzaville"],
  tanzania: ["united republic of tanzania"],
  "east timor": ["timor leste", "timor-leste"],
  swaziland: ["eswatini"],
  macedonia: ["north macedonia"],
  "north macedonia": ["macedonia"],
  "cape verde": ["cabo verde"],
  "myanmar": ["burma"],
};

function fold(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function project(lng: number, lat: number): { x: number; y: number } {
  return {
    x: ((lng + 180) / 360) * WIDTH,
    y: ((90 - lat) / 180) * HEIGHT,
  };
}

function ringPath(ring: number[][]): string {
  return (
    ring
      .map((point, index) => {
        const { x, y } = project(point[0] ?? 0, point[1] ?? 0);
        return `${index === 0 ? "M" : "L"}${x.toFixed(1)} ${y.toFixed(1)}`;
      })
      .join(" ") + " Z"
  );
}

function geometryPath(geometry: CountryFeature["geometry"]): string {
  if (!geometry) return "";
  if (geometry.type === "Polygon") {
    return geometry.coordinates.map(ringPath).join(" ");
  }
  return geometry.coordinates.map((polygon) => polygon.map(ringPath).join(" ")).join(" ");
}

function countryKeys(feature: CountryFeature): string[] {
  const raw = [
    feature.properties.name,
    feature.properties.nameDe,
    feature.properties.nameEn,
    feature.properties.admin,
  ]
    .filter((value): value is string => Boolean(value))
    .map(fold);
  const extra = raw.flatMap((key) => NAME_ALIASES[key] ?? []);
  return [...new Set([...raw, ...extra.map(fold)].filter(Boolean))];
}

export const WORLD_MAP_VIEWBOX = `0 0 ${WIDTH} ${HEIGHT}`;

export const WORLD_COUNTRIES: WorldCountry[] = (
  worldCountries as { features: CountryFeature[] }
).features
  .map((feature, index) => {
    const name = feature.properties.nameDe || feature.properties.name || `Land ${index + 1}`;
    return {
      id: `${feature.properties.iso3 || feature.properties.iso2 || "xx"}-${index}`,
      name,
      path: geometryPath(feature.geometry),
      keys: countryKeys(feature),
      iso2: (feature.properties.iso2 ?? "").toUpperCase(),
      iso3: (feature.properties.iso3 ?? "").toUpperCase(),
      continent: fold(feature.properties.continent ?? ""),
    };
  })
  .filter((country) => country.path);

function labelMatchesCountry(label: string, key: string): boolean {
  if (!label || !key) return false;
  return label === key || label.startsWith(`${key} `);
}

function distributionTokens(distribution: string): string[] {
  return distribution
    .split(/[,;/]| und | and /i)
    .map(fold)
    .filter(Boolean);
}

function haystackMatches(haystack: string, key: string): boolean {
  if (!haystack || !key) return false;
  if (labelMatchesCountry(haystack, key)) return true;
  return haystack.endsWith(` ${key}`) || haystack.includes(` ${key} `);
}

export function highlightedCountryIds(
  regions: SpeciesRegion[],
  distribution: string | null,
): Set<string> {
  const hits = new Set<string>();
  const regionLabels = regions
    .flatMap((entry) => [
      entry.region?.name,
      entry.region?.name_de,
      entry.region?.iso_code,
    ])
    .filter((value): value is string => Boolean(value && value.trim()))
    .map(fold);
  const distributionLabel = distribution?.trim() ?? "";
  const distributionParts = distributionLabel
    ? /[,;/]/.test(distributionLabel)
      ? distributionTokens(distributionLabel)
      : [fold(distributionLabel)]
    : [];

  const isoCodes = new Set(
    regions
      .map((entry) => entry.region?.iso_code?.trim().toUpperCase())
      .filter((value): value is string => Boolean(value)),
  );

  const continents = new Set(
    regions
      .filter((entry) => entry.region?.region_type === "continent")
      .flatMap((entry) => [entry.region?.name, entry.region?.name_de])
      .filter((value): value is string => Boolean(value))
      .map(fold),
  );

  for (const country of WORLD_COUNTRIES) {
    if (isoCodes.has(country.iso2) || isoCodes.has(country.iso3)) {
      hits.add(country.id);
      continue;
    }
    const matched =
      regionLabels.some((label) =>
        country.keys.some((key) => labelMatchesCountry(label, key)),
      ) ||
      distributionParts.some((label) =>
        country.keys.some((key) =>
          distributionParts.length > 1
            ? labelMatchesCountry(label, key)
            : haystackMatches(label, key),
        ),
      );
    if (matched) hits.add(country.id);
  }

  if (hits.size === 0) {
    for (const country of WORLD_COUNTRIES) {
      const continentKeys = [
        country.continent,
        ...(CONTINENT_ALIASES[country.continent] ?? []),
      ];
      if (continentKeys.some((key) => continents.has(key))) hits.add(country.id);
    }
  }

  return hits;
}
