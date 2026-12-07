"use client";

import { useEffect, useRef } from "react";
import mapboxgl from "mapbox-gl";
import "mapbox-gl/dist/mapbox-gl.css";
import { useTheme } from "@/components/platform/theme";
import { circleRing } from "@/lib/coverage";
import { MAP_STYLE, domTheme } from "@/lib/map";

mapboxgl.accessToken = process.env.NEXT_PUBLIC_MAPBOX_TOKEN ?? "";

const ACCENT = "#ff7a1a";

const circleData = (lat: number, lng: number, radiusKm: number): GeoJSON.Feature<GeoJSON.Polygon> => ({
  type: "Feature",
  properties: {},
  geometry: { type: "Polygon", coordinates: [circleRing({ lat, lng }, radiusKm)] },
});

function circleBounds(lat: number, lng: number, radiusKm: number) {
  const bounds = new mapboxgl.LngLatBounds();
  for (const [x, y] of circleRing({ lat, lng }, radiusKm, 16)) bounds.extend([x, y]);
  return bounds;
}

/** Mapa con un pin y el círculo de la zona preferida. Clic o arrastre mueven el centro. */
export default function AreaPicker({
  lat,
  lng,
  radiusKm,
  onChange,
}: {
  lat: number;
  lng: number;
  radiusKm: number;
  onChange: (lat: number, lng: number) => void;
}) {
  const { theme } = useTheme();
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<mapboxgl.Map | null>(null);
  const markerRef = useRef<mapboxgl.Marker | null>(null);
  const onChangeRef = useRef(onChange);
  const current = useRef({ lat, lng, radiusKm });
  const appliedTheme = useRef(theme);

  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  useEffect(() => {
    if (!containerRef.current) return;
    const start = current.current;
    appliedTheme.current = domTheme();

    const map = new mapboxgl.Map({
      container: containerRef.current,
      style: MAP_STYLE[domTheme()],
      bounds: circleBounds(start.lat, start.lng, start.radiusKm),
      fitBoundsOptions: { padding: 24 },
      attributionControl: false,
    });
    map.addControl(new mapboxgl.AttributionControl({ compact: true }));
    map.addControl(new mapboxgl.NavigationControl({ showCompass: false }), "top-right");

    // setStyle (cambio de tema) borra las capas propias: se vuelven a poner en cada style.load.
    map.on("style.load", () => {
      const c = current.current;
      map.addSource("area", { type: "geojson", data: circleData(c.lat, c.lng, c.radiusKm) });
      map.addLayer({ id: "area-fill", type: "fill", source: "area", paint: { "fill-color": ACCENT, "fill-opacity": 0.16 } });
      map.addLayer({ id: "area-line", type: "line", source: "area", paint: { "line-color": ACCENT, "line-width": 2 } });
    });

    const marker = new mapboxgl.Marker({ draggable: true, color: ACCENT }).setLngLat([start.lng, start.lat]).addTo(map);
    marker.on("dragend", () => {
      const pos = marker.getLngLat();
      onChangeRef.current(pos.lat, pos.lng);
    });
    map.on("click", (e) => {
      marker.setLngLat(e.lngLat);
      onChangeRef.current(e.lngLat.lat, e.lngLat.lng);
    });

    mapRef.current = map;
    markerRef.current = marker;
    return () => {
      map.remove();
      mapRef.current = null;
      markerRef.current = null;
    };
  }, []);

  useEffect(() => {
    const prev = current.current;
    current.current = { lat, lng, radiusKm };
    const map = mapRef.current;
    const marker = markerRef.current;
    if (!map || !marker) return;
    const pos = marker.getLngLat();
    if (Math.abs(pos.lat - lat) > 1e-6 || Math.abs(pos.lng - lng) > 1e-6) marker.setLngLat([lng, lat]);
    (map.getSource("area") as mapboxgl.GeoJSONSource | undefined)?.setData(circleData(lat, lng, radiusKm));
    if (prev.radiusKm !== radiusKm || !map.getBounds()?.contains([lng, lat])) {
      map.fitBounds(circleBounds(lat, lng, radiusKm), { padding: 24, duration: 500 });
    }
  }, [lat, lng, radiusKm]);

  useEffect(() => {
    const actual = domTheme();
    if (appliedTheme.current === actual) return;
    appliedTheme.current = actual;
    mapRef.current?.setStyle(MAP_STYLE[actual]);
  }, [theme]);

  return (
    <div
      ref={containerRef}
      className="h-64 w-full overflow-hidden rounded-[var(--r-lg)] border border-line sm:h-80"
      role="application"
      aria-label="Map. Tap or drag the pin to set the centre of your area."
    />
  );
}
