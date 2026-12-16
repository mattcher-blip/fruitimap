/**
 * Spot-Modell (konzeptionell an FloraSpotter angelehnt):
 * - Spot = georeferenzierter Fund / Beobachtung auf der Karte
 * - Cluster von Spots pro Art oder Region
 * - Spot-Status steuert Sichtbarkeit (öffentlich / privat)
 */

export type SpotVisibility = "private" | "public";

export type SpotCoords = {
  lat: number;
  lng: number;
};

export type FruitSpot = {
  id: string;
  speciesId: string | null;
  speciesName: string;
  label: string;
  coords: SpotCoords;
  visibility: SpotVisibility;
  observedAt: string;
  notes?: string;
  /** optionaler Thumbnail-/Medienhinweis */
  mediaUrl?: string;
};

export type SpotCluster = {
  id: string;
  coords: SpotCoords;
  count: number;
  spotIds: string[];
};

/** Demo-Spots für die Karten-Grundseite (ohne Live-Daten). */
export const DEMO_SPOTS: FruitSpot[] = [
  {
    id: "spot-1",
    speciesId: null,
    speciesName: "Malus domestica",
    label: "Kulturapfel — Streuobst",
    coords: { lat: 48.14, lng: 11.58 },
    visibility: "public",
    observedAt: "2026-09-12",
    notes: "Reife Exemplare am Wegesrand",
  },
  {
    id: "spot-2",
    speciesId: null,
    speciesName: "Ficus carica",
    label: "Echte Feige",
    coords: { lat: 47.37, lng: 8.54 },
    visibility: "public",
    observedAt: "2026-08-03",
  },
  {
    id: "spot-3",
    speciesId: null,
    speciesName: "Punica granatum",
    label: "Granatapfel",
    coords: { lat: 41.9, lng: 12.5 },
    visibility: "private",
    observedAt: "2026-10-01",
    notes: "Privater Gartenfund",
  },
];

export function clusterSpots(spots: FruitSpot[], precision = 1): SpotCluster[] {
  const buckets = new Map<string, FruitSpot[]>();
  for (const spot of spots) {
    const key = `${spot.coords.lat.toFixed(precision)}:${spot.coords.lng.toFixed(precision)}`;
    const list = buckets.get(key) ?? [];
    list.push(spot);
    buckets.set(key, list);
  }
  return Array.from(buckets.entries()).map(([key, list], index) => {
    const lat =
      list.reduce((sum, s) => sum + s.coords.lat, 0) / Math.max(list.length, 1);
    const lng =
      list.reduce((sum, s) => sum + s.coords.lng, 0) / Math.max(list.length, 1);
    return {
      id: `cluster-${index}-${key}`,
      coords: { lat, lng },
      count: list.length,
      spotIds: list.map((s) => s.id),
    };
  });
}
