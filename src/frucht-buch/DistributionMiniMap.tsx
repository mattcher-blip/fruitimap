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
};

export function DistributionMiniMap({
  regions,
  distribution,
  language = "de",
}: DistributionMiniMapProps) {
  const copy = bookCopy(language);
  const highlighted = highlightedCountryIds(regions, distribution);

  return (
    <figure className={styles.mapPlate}>
      <p className={styles.miniLabel}>{copy.distribution}</p>
      <svg
        className={styles.mapSvg}
        viewBox={WORLD_MAP_VIEWBOX}
        role="img"
        aria-label={copy.worldMapAria}
      >
        <rect className={styles.mapOcean} width="360" height="180" />
        {WORLD_COUNTRIES.map((country) => (
          <path
            key={country.id}
            className={
              highlighted.has(country.id)
                ? `${styles.mapLand} ${styles.mapLandOn}`
                : styles.mapLand
            }
            d={country.path}
          >
            <title>{country.name}</title>
          </path>
        ))}
      </svg>
    </figure>
  );
}
