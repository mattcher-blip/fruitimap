import type { SpeciesRegion } from "@/lib/species";
import { bookCopy } from "@/lib/book-copy";
import {
  highlightedCountryIds,
  WORLD_COUNTRIES,
  WORLD_MAP_VIEWBOX,
} from "@/lib/world-map";
import styles from "./ArtSteckbrief.module.css";

type DistributionMiniMapProps = {
  regions: SpeciesRegion[];
  distribution: string | null;
  language?: string;
  splitNativeCultivation?: boolean;
};

export function DistributionMiniMap({
  regions,
  distribution,
  language = "de",
  splitNativeCultivation = false,
}: DistributionMiniMapProps) {
  const copy = bookCopy(language);
  const nativeRegions = regions.filter((entry) => entry.relation === "native");
  const grownRegions = regions.filter((entry) => entry.relation !== "native");
  const native = splitNativeCultivation
    ? highlightedCountryIds(nativeRegions, null)
    : new Set<string>();
  const highlighted = highlightedCountryIds(
    splitNativeCultivation ? grownRegions : regions,
    splitNativeCultivation ? null : distribution,
  );

  return (
    <figure className={styles.mapPlate}>
      <svg
        className={styles.mapSvg}
        viewBox={WORLD_MAP_VIEWBOX}
        role="img"
        aria-label={copy.worldMapAria}
      >
        <rect className={styles.mapOcean} width="360" height="180" />
        {WORLD_COUNTRIES.map((country) => {
          const isNative = native.has(country.id);
          const isGrown = highlighted.has(country.id) && !isNative;
          return (
            <path
              key={country.id}
              className={
                isNative
                  ? `${styles.mapLand} ${styles.mapLandNative}`
                  : isGrown || (!splitNativeCultivation && highlighted.has(country.id))
                    ? `${styles.mapLand} ${styles.mapLandOn}`
                    : styles.mapLand
              }
              d={country.path}
            >
              <title>{country.name}</title>
            </path>
          );
        })}
      </svg>
    </figure>
  );
}
