/** Grobe Zentroide und Projektion für die kompakte Verbreitungsplatte. */

const REGION_COORDS: Record<string, { lat: number; lng: number }> = {
  europe: { lat: 50.0, lng: 10.0 },
  europa: { lat: 50.0, lng: 10.0 },
  africa: { lat: 5.0, lng: 20.0 },
  afrika: { lat: 5.0, lng: 20.0 },
  asia: { lat: 35.0, lng: 100.0 },
  asien: { lat: 35.0, lng: 100.0 },
  "asia-temperate": { lat: 40.0, lng: 100.0 },
  "asia-tropical": { lat: 10.0, lng: 100.0 },
  australasia: { lat: -25.0, lng: 135.0 },
  australia: { lat: -25.0, lng: 135.0 },
  pacific: { lat: -10.0, lng: 160.0 },
  "northern america": { lat: 40.0, lng: -100.0 },
  "north america": { lat: 40.0, lng: -100.0 },
  n_america: { lat: 40.0, lng: -100.0 },
  "southern america": { lat: -15.0, lng: -60.0 },
  "south america": { lat: -15.0, lng: -60.0 },
  s_america: { lat: -15.0, lng: -60.0 },
  deutschland: { lat: 51.0, lng: 10.0 },
  germany: { lat: 51.0, lng: 10.0 },
  frankreich: { lat: 46.5, lng: 2.5 },
  france: { lat: 46.5, lng: 2.5 },
  italien: { lat: 42.5, lng: 12.5 },
  italy: { lat: 42.5, lng: 12.5 },
  österreich: { lat: 47.5, lng: 14.5 },
  austria: { lat: 47.5, lng: 14.5 },
  schweiz: { lat: 46.8, lng: 8.2 },
  switzerland: { lat: 46.8, lng: 8.2 },
  spain: { lat: 40.2, lng: -3.7 },
  china: { lat: 35.0, lng: 103.0 },
  india: { lat: 22.0, lng: 79.0 },
  brazil: { lat: -10.0, lng: -52.0 },
  "united states": { lat: 39.0, lng: -98.0 },
  mexico: { lat: 23.6, lng: -102.5 },
  japan: { lat: 36.2, lng: 138.3 },
};

export function coordsForLeafRegion(
  name: string | null | undefined,
  continent?: string | null,
): { lat: number; lng: number } {
  const key = (name ?? "").toLowerCase().trim();
  if (key && REGION_COORDS[key]) return REGION_COORDS[key];
  const ckey = (continent ?? "").toLowerCase().trim();
  if (ckey && REGION_COORDS[ckey]) return REGION_COORDS[ckey];
  let hash = 0;
  for (const ch of key || ckey || "x") hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return {
    lat: -40 + (hash % 120),
    lng: -160 + ((hash >> 8) % 320),
  };
}

export function projectLeafPoint(lat: number, lng: number): { x: number; y: number } {
  return {
    x: ((lng + 180) / 360) * 360,
    y: ((90 - lat) / 180) * 180,
  };
}
