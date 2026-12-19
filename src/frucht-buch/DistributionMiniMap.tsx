import type { SpeciesRegion } from "@/lib/species";
import { coordsForLeafRegion, projectLeafPoint } from "./leaf-geo";
import styles from "./ArtSteckbrief.module.css";

type DistributionMiniMapProps = {
  regions: SpeciesRegion[];
  distribution: string | null;
};

export function DistributionMiniMap({
  regions,
  distribution,
}: DistributionMiniMapProps) {
  const continentHint =
    regions.find((r) => r.region?.region_type === "continent")?.region?.name ?? null;

  const points = regions
    .map((entry) => {
      const name = entry.region?.name_de ?? entry.region?.name;
      if (!name) return null;
      const coords = coordsForLeafRegion(
        entry.region?.name ?? name,
        entry.region?.region_type === "continent" ? entry.region.name : continentHint,
      );
      return {
        id: entry.id,
        label: name,
        ...projectLeafPoint(coords.lat, coords.lng),
      };
    })
    .filter((p): p is { id: string; label: string; x: number; y: number } => Boolean(p));

  return (
    <figure className={styles.mapPlate}>
      <p className={styles.miniLabel}>Verbreitung</p>
      <svg
        className={styles.mapSvg}
        viewBox="0 0 360 180"
        role="img"
        aria-label="Verbreitung"
      >
        <rect className={styles.mapOcean} width="360" height="180" />
        <path
          className={styles.mapLand}
          d="M18 48c18-16 42-22 62-14 10 18 8 38-6 52-20 8-42 4-56-10-8-10-8-20 0-28Z"
        />
        <path
          className={styles.mapLand}
          d="M78 92c10 8 16 28 12 46-10 8-22 6-28-6-4-16 2-32 16-40Z"
        />
        <path
          className={styles.mapLand}
          d="M148 42c22-10 48-8 62 8 4 16-6 28-22 34-22 4-40-6-46-22 0-10 2-16 6-20Z"
        />
        <path
          className={styles.mapLand}
          d="M168 78c16 4 28 22 26 42-12 14-30 16-42 4-8-14-4-34 16-46Z"
        />
        <path
          className={styles.mapLand}
          d="M232 46c28-8 62 2 78 22-2 18-20 30-44 32-24-2-40-16-42-32 0-10 2-16 8-22Z"
        />
        <path
          className={styles.mapLand}
          d="M292 112c16 2 28 12 26 24-12 8-28 8-38-2-2-10 2-18 12-22Z"
        />
        {points.map((point) => (
          <circle
            key={point.id}
            className={styles.mapDot}
            cx={point.x}
            cy={point.y}
            r="4.2"
            strokeWidth="1.2"
          >
            <title>{point.label}</title>
          </circle>
        ))}
      </svg>
      <figcaption className={styles.mapCaption}>
        {distribution?.trim() ||
          (points.length
            ? points
                .slice(0, 6)
                .map((p) => p.label)
                .join(" · ")
            : "Keine Verbreitungsangabe")}
      </figcaption>
    </figure>
  );
}
