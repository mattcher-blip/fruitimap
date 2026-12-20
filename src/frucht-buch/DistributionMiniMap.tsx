import type { SpeciesRegion } from "@/lib/species";
import {
  highlightedCountryIds,
  WORLD_COUNTRIES,
  WORLD_MAP_VIEWBOX,
} from "@/lib/world-map";
import styles from "./ArtSteckbrief.module.css";

type DistributionMiniMapProps = {
  regions: SpeciesRegion[];
  distribution: string | null;
};

export function DistributionMiniMap({
  regions,
  distribution,
}: DistributionMiniMapProps) {
  const highlighted = highlightedCountryIds(regions, distribution);
  const marked = WORLD_COUNTRIES.filter((country) => highlighted.has(country.id));

  return (
    <figure className={styles.mapPlate}>
      <p className={styles.miniLabel}>Verbreitung</p>
      <svg
        className={styles.mapSvg}
        viewBox={WORLD_MAP_VIEWBOX}
        role="img"
        aria-label="Weltkarte der Verbreitung"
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
      <figcaption className={styles.mapCaption}>
        {distribution?.trim() ||
          (marked.length
            ? marked
                .slice(0, 8)
                .map((country) => country.name)
                .join(" · ")
            : "Keine Verbreitungsangabe")}
      </figcaption>
    </figure>
  );
}
