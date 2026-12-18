"use client";

import { useEffect, useRef } from "react";
import mapboxgl from "mapbox-gl";
import "mapbox-gl/dist/mapbox-gl.css";
import type { FruitSpot } from "@/lib/spots";
import styles from "./karte.module.css";

const MAPBOX_TOKEN = process.env.NEXT_PUBLIC_MAPBOX_TOKEN ?? "";

const MAP_STYLE = "mapbox://styles/mapbox/outdoors-v12";
const CLUSTER_MAX_ZOOM = 14;

/** Kartenspotter-Globe-Übersicht: gesamte Erdkugel im Viewport. */
const GLOBE_HOME_CENTER: [number, number] = [10, 42];

function globeOverviewZoomForViewport(): number {
  if (typeof window === "undefined") return 1.25;
  const w = window.innerWidth;
  const h = window.innerHeight;
  const minDim = Math.min(w, h);
  const aspect = h / Math.max(w, 1);
  if (minDim < 360) return 1.1;
  if (minDim < 430) return 1.2;
  if (minDim < 768) return 1.35;
  if (aspect > 1.3) return 1.4;
  return 1.5;
}

type FruitMapProps = {
  spots: FruitSpot[];
  selectedId: string | null;
  onSelect: (spotId: string) => void;
  /** Erhöhen, um zur aktuellen Selection zu fliegen (Listen-Jump) */
  flyNonce?: number;
};

function toGeoJSON(spots: FruitSpot[]): GeoJSON.FeatureCollection {
  return {
    type: "FeatureCollection",
    features: spots.map((spot) => ({
      type: "Feature",
      id: spot.id,
      properties: {
        id: spot.id,
        speciesId: spot.speciesId,
        speciesName: spot.speciesName,
        label: spot.label,
        country: spot.country ?? "",
        continent: spot.continent ?? "",
      },
      geometry: {
        type: "Point",
        coordinates: [spot.coords.lng, spot.coords.lat],
      },
    })),
  };
}

/**
 * Echte Mapbox-Karte mit Clusterung/Markern — Logik analog FloraSpotter Kartenspotter.
 */
export function FruitMap({
  spots,
  selectedId,
  onSelect,
  flyNonce = 0,
}: FruitMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<mapboxgl.Map | null>(null);
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;

  useEffect(() => {
    if (!MAPBOX_TOKEN || !containerRef.current || mapRef.current) return;

    mapboxgl.accessToken = MAPBOX_TOKEN;
    const startZoom = globeOverviewZoomForViewport();
    /* Globe-Übersicht wie Kartenspotter — gesamte Erdkugel, kein Regional-Zoom */
    const map = new mapboxgl.Map({
      container: containerRef.current,
      style: MAP_STYLE,
      center: GLOBE_HOME_CENTER,
      zoom: startZoom,
      projection: "globe",
      attributionControl: true,
      cooperativeGestures: true,
    });

    map.addControl(new mapboxgl.NavigationControl({ visualizePitch: false }), "top-right");
    map.addControl(
      new mapboxgl.GeolocateControl({
        positionOptions: { enableHighAccuracy: true },
        trackUserLocation: false,
      }),
      "top-right",
    );

    map.on("load", () => {
      map.jumpTo({ center: GLOBE_HOME_CENTER, zoom: startZoom });

      map.addSource("fruit-spots", {
        type: "geojson",
        data: toGeoJSON([]),
        cluster: true,
        clusterRadius: 56,
        clusterMaxZoom: CLUSTER_MAX_ZOOM,
        clusterMinPoints: 2,
        promoteId: "id",
      });

      map.addLayer({
        id: "fruit-clusters",
        type: "circle",
        source: "fruit-spots",
        filter: ["has", "point_count"],
        paint: {
          "circle-color": [
            "step",
            ["get", "point_count"],
            "#86efac",
            8,
            "#4ade80",
            20,
            "#22c55e",
            40,
            "#16a34a",
          ],
          "circle-radius": [
            "step",
            ["get", "point_count"],
            16,
            8,
            20,
            20,
            26,
            40,
            32,
          ],
          "circle-stroke-width": 2,
          "circle-stroke-color": "#ffffff",
        },
      });

      map.addLayer({
        id: "fruit-cluster-count",
        type: "symbol",
        source: "fruit-spots",
        filter: ["has", "point_count"],
        layout: {
          "text-field": ["get", "point_count_abbreviated"],
          "text-size": 12,
          "text-font": ["DIN Pro Medium", "Arial Unicode MS Bold"],
        },
        paint: {
          "text-color": "#14532d",
        },
      });

      map.addLayer({
        id: "fruit-unclustered",
        type: "circle",
        source: "fruit-spots",
        filter: ["!", ["has", "point_count"]],
        paint: {
          "circle-color": [
            "case",
            ["boolean", ["feature-state", "selected"], false],
            "#f59e0b",
            "#2f6b3a",
          ],
          "circle-radius": [
            "case",
            ["boolean", ["feature-state", "selected"], false],
            9,
            7,
          ],
          "circle-stroke-width": [
            "case",
            ["boolean", ["feature-state", "selected"], false],
            3,
            2,
          ],
          "circle-stroke-color": "#ffffff",
        },
      });

      map.addLayer({
        id: "fruit-unclustered-label",
        type: "symbol",
        source: "fruit-spots",
        filter: ["!", ["has", "point_count"]],
        layout: {
          "text-field": ["get", "speciesName"],
          "text-size": 11,
          "text-offset": [0, 1.35],
          "text-anchor": "top",
          "text-optional": true,
          "text-font": ["DIN Pro Medium", "Arial Unicode MS Regular"],
        },
        paint: {
          "text-color": "#1c241f",
          "text-halo-color": "rgba(255,255,255,0.9)",
          "text-halo-width": 1.2,
        },
        minzoom: 5,
      });

      map.on("click", "fruit-clusters", (e) => {
        const feature = e.features?.[0];
        const source = map.getSource("fruit-spots") as mapboxgl.GeoJSONSource;
        if (!feature || !source) return;
        const clusterId = feature.properties?.cluster_id as number | undefined;
        if (clusterId == null) return;
        const coords = (feature.geometry as GeoJSON.Point).coordinates as [number, number];
        source.getClusterExpansionZoom(clusterId, (err, zoom) => {
          if (err || zoom == null) return;
          map.easeTo({ center: coords, zoom });
        });
      });

      map.on("click", "fruit-unclustered", (e) => {
        const id = e.features?.[0]?.properties?.id as string | undefined;
        if (id) onSelectRef.current(id);
      });

      map.on("mouseenter", "fruit-clusters", () => {
        map.getCanvas().style.cursor = "pointer";
      });
      map.on("mouseleave", "fruit-clusters", () => {
        map.getCanvas().style.cursor = "";
      });
      map.on("mouseenter", "fruit-unclustered", () => {
        map.getCanvas().style.cursor = "pointer";
      });
      map.on("mouseleave", "fruit-unclustered", () => {
        map.getCanvas().style.cursor = "";
      });
    });

    mapRef.current = map;
    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // Spot-Daten syncen — ohne fitBounds, damit die Globe-Startansicht erhalten bleibt
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const sync = () => {
      const source = map.getSource("fruit-spots") as mapboxgl.GeoJSONSource | undefined;
      if (!source) return;
      source.setData(toGeoJSON(spots));
    };
    if (map.isStyleLoaded()) sync();
    else map.once("load", sync);
  }, [spots]);

  // Selection highlight
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !map.isStyleLoaded()) return;
    const source = map.getSource("fruit-spots") as mapboxgl.GeoJSONSource | undefined;
    if (!source) return;

    for (const spot of spots) {
      try {
        map.setFeatureState(
          { source: "fruit-spots", id: spot.id },
          { selected: spot.id === selectedId },
        );
      } catch {
        /* feature may not be loaded yet */
      }
    }
  }, [selectedId, spots]);

  // Listen-Jump: Spot anfliegen
  useEffect(() => {
    if (!flyNonce || !selectedId) return;
    const map = mapRef.current;
    const spot = spots.find((s) => s.id === selectedId);
    if (!map || !spot) return;
    const run = () => {
      map.easeTo({
        center: [spot.coords.lng, spot.coords.lat],
        zoom: Math.max(map.getZoom(), 11),
        duration: 750,
        padding: { top: 64, bottom: 180, left: 40, right: 40 },
      });
    };
    if (map.isStyleLoaded()) run();
    else map.once("load", run);
  }, [flyNonce, selectedId, spots]);

  return (
    <div className={styles.mapShell}>
      <div ref={containerRef} className={styles.mapCanvas} role="application" aria-label="Fruitimap Karte" />
      {!MAPBOX_TOKEN && (
        <p className={styles.mapTokenHint}>
          Mapbox-Token fehlt (NEXT_PUBLIC_MAPBOX_TOKEN).
        </p>
      )}
    </div>
  );
}
