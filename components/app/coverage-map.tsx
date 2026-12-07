"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import mapboxgl from "mapbox-gl";
import "mapbox-gl/dist/mapbox-gl.css";
import { Avatar } from "@/components/app/avatar";
import { StatusBadge } from "@/components/app/status-badge";
import { useTheme } from "@/components/platform/theme";
import type { CoverageKeeper } from "@/lib/data/admin";
import { boroughSlug, circleRing, coversBorough, coversPoint, geometryBounds, type BoroughGeometry } from "@/lib/coverage";
import { LONDON_CENTER, MAP_STYLE, domTheme } from "@/lib/map";

mapboxgl.accessToken = process.env.NEXT_PUBLIC_MAPBOX_TOKEN ?? "";

const ACCENT = "#ff7a1a";
const GAP = "#e5484d";

export type BoroughCollection = { features: { properties: { code: string; name: string }; geometry: BoroughGeometry }[] };

type LatLng = { lat: number; lng: number };

const londonZoom = () => (window.matchMedia("(min-width: 1024px)").matches ? 9.6 : 8.8);

export function CoverageMap({ keepers, boroughs }: { keepers: CoverageKeeper[]; boroughs: BoroughCollection }) {
  const { theme } = useTheme();
  const [selected, setSelected] = useState<string | null>(null);
  const [point, setPoint] = useState<LatLng | null>(null);
  const [sort, setSort] = useState<"gaps" | "az">("gaps");

  const rows = useMemo(
    () =>
      boroughs.features.map((f) => ({
        slug: boroughSlug(f.properties.name),
        name: f.properties.name,
        geometry: f.geometry,
        keepers: keepers.filter((k) => coversBorough(k, f.geometry)),
      })),
    [boroughs, keepers],
  );
  const sorted = useMemo(
    () => (sort === "az" ? rows : [...rows].sort((a, b) => a.keepers.length - b.keepers.length || a.name.localeCompare(b.name))),
    [rows, sort],
  );
  const borough = rows.find((r) => r.slug === selected) ?? null;
  const gaps = rows.filter((r) => r.keepers.length === 0).length;

  const listed = point ? keepers.filter((k) => coversPoint(k, point)) : borough ? borough.keepers : keepers;
  const listTitle = point ? "Keepers covering that spot" : borough ? `Keepers covering ${borough.name}` : "All keepers with an area";

  const boroughData = useMemo<GeoJSON.FeatureCollection>(
    () => ({
      type: "FeatureCollection",
      features: rows.map((r) => ({ type: "Feature", properties: { slug: r.slug, count: r.keepers.length }, geometry: r.geometry })),
    }),
    [rows],
  );
  const areaData = useMemo<GeoJSON.FeatureCollection>(
    () => ({
      type: "FeatureCollection",
      features: keepers.map((k) => ({
        type: "Feature",
        properties: { id: k.id },
        geometry: { type: "Polygon", coordinates: [circleRing(k, k.radiusKm)] },
      })),
    }),
    [keepers],
  );

  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<mapboxgl.Map | null>(null);
  const pointMarkerRef = useRef<mapboxgl.Marker | null>(null);
  const hadSelection = useRef(false);
  const appliedTheme = useRef(theme);
  const layerState = useRef({ boroughData, areaData, selected });

  useEffect(() => {
    layerState.current = { boroughData, areaData, selected };
  }, [boroughData, areaData, selected]);

  useEffect(() => {
    if (!containerRef.current) return;
    appliedTheme.current = domTheme();
    const map = new mapboxgl.Map({
      container: containerRef.current,
      style: MAP_STYLE[domTheme()],
      center: [LONDON_CENTER.lng, LONDON_CENTER.lat],
      zoom: londonZoom(),
      attributionControl: false,
    });
    map.addControl(new mapboxgl.AttributionControl({ compact: true }), "bottom-left");
    map.addControl(new mapboxgl.NavigationControl({ showCompass: false }), "top-right");

    // setStyle (cambio de tema) borra las capas propias: se vuelven a poner en cada style.load.
    map.on("style.load", () => {
      const s = layerState.current;
      map.addSource("boroughs", { type: "geojson", data: s.boroughData });
      map.addSource("areas", { type: "geojson", data: s.areaData });
      map.addLayer({
        id: "borough-gap",
        type: "fill",
        source: "boroughs",
        filter: ["==", ["get", "count"], 0],
        paint: { "fill-color": GAP, "fill-opacity": 0.12 },
      });
      map.addLayer({ id: "area-fill", type: "fill", source: "areas", paint: { "fill-color": ACCENT, "fill-opacity": 0.13 } });
      map.addLayer({ id: "area-line", type: "line", source: "areas", paint: { "line-color": ACCENT, "line-opacity": 0.55, "line-width": 1.25 } });
      map.addLayer({ id: "borough-line", type: "line", source: "boroughs", paint: { "line-color": "#8b93a1", "line-opacity": 0.55, "line-width": 1 } });
      map.addLayer({
        id: "borough-selected",
        type: "line",
        source: "boroughs",
        filter: ["==", ["get", "slug"], s.selected ?? ""],
        paint: { "line-color": ACCENT, "line-width": 3 },
      });
    });
    map.on("click", (e) => setPoint({ lat: e.lngLat.lat, lng: e.lngLat.lng }));

    mapRef.current = map;
    return () => {
      pointMarkerRef.current?.remove();
      map.remove();
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    (map?.getSource("boroughs") as mapboxgl.GeoJSONSource | undefined)?.setData(boroughData);
    (map?.getSource("areas") as mapboxgl.GeoJSONSource | undefined)?.setData(areaData);
  }, [boroughData, areaData]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (map.getLayer("borough-selected")) map.setFilter("borough-selected", ["==", ["get", "slug"], selected ?? ""]);
    const geometry = rows.find((r) => r.slug === selected)?.geometry;
    if (geometry) map.fitBounds(geometryBounds(geometry), { padding: 40, duration: 600 });
    else if (hadSelection.current) map.easeTo({ center: [LONDON_CENTER.lng, LONDON_CENTER.lat], zoom: londonZoom(), duration: 600 });
    hadSelection.current = !!geometry;
    // Solo reencuadra al cambiar de borough, no cuando cambian los porteros.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (!point) {
      pointMarkerRef.current?.remove();
      return;
    }
    pointMarkerRef.current ??= new mapboxgl.Marker({ color: ACCENT });
    pointMarkerRef.current.setLngLat([point.lng, point.lat]).addTo(map);
  }, [point]);

  useEffect(() => {
    const actual = domTheme();
    if (appliedTheme.current === actual) return;
    appliedTheme.current = actual;
    mapRef.current?.setStyle(MAP_STYLE[actual]);
  }, [theme]);

  return (
    <>
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="min-w-0">
          <label className="mb-3 grid gap-1.5 text-sm font-medium text-fg-2 sm:max-w-xs">
            Borough
            <select
              className="pl-input"
              value={selected ?? ""}
              onChange={(e) => {
                setSelected(e.target.value || null);
                setPoint(null);
              }}
            >
              <option value="">All of London</option>
              {rows.map((r) => (
                <option key={r.slug} value={r.slug}>
                  {r.name} ({r.keepers.length})
                </option>
              ))}
            </select>
          </label>
          <div className="relative h-[55dvh] min-h-80 overflow-hidden rounded-[var(--r-lg)] border border-line lg:h-[34rem]">
            <div ref={containerRef} className="h-full w-full" role="application" aria-label="Map of keeper areas across London" />
          </div>
          <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1.5 text-[13px] text-muted">
            <li className="flex items-center gap-2">
              <span aria-hidden className="h-3 w-3 rounded-full border !border-[#ff7a1a] bg-[#ff7a1a]/25" />
              Keeper area (darker where they overlap)
            </li>
            <li className="flex items-center gap-2">
              <span aria-hidden className="h-3 w-3 rounded-[3px] bg-[#e5484d]/30" />
              Borough no keeper covers
            </li>
            <li>Tap the map to see who covers that spot.</li>
          </ul>
        </div>

        <aside className="pl-surface flex min-h-0 flex-col rounded-[var(--r-lg)] p-4 lg:h-0 lg:min-h-full" aria-label="Boroughs">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-fg">Boroughs</h2>
              <p className="text-[13px] text-muted">{gaps === 0 ? "Every borough has a keeper" : `${gaps} with no keeper`}</p>
            </div>
            <button
              type="button"
              onClick={() => setSort(sort === "gaps" ? "az" : "gaps")}
              className="inline-flex min-h-11 items-center text-sm font-medium text-accent-strong underline underline-offset-4"
            >
              {sort === "gaps" ? "Sort A–Z" : "Fewest first"}
            </button>
          </div>
          <ul className="-mx-2 mt-2 max-h-80 min-h-0 flex-1 overflow-y-auto overscroll-contain lg:max-h-none">
            {sorted.map((r) => {
              const on = r.slug === selected;
              return (
                <li key={r.slug}>
                  <button
                    type="button"
                    aria-pressed={on}
                    onClick={() => {
                      setSelected(on ? null : r.slug);
                      setPoint(null);
                    }}
                    className={`flex min-h-11 w-full items-center justify-between gap-3 rounded-[var(--r-sm)] px-2 text-left text-sm transition-colors duration-150 ${
                      on ? "bg-accent-soft text-accent-strong" : "text-fg-2 hover:bg-surface-2"
                    }`}
                  >
                    <span className="truncate">{r.name}</span>
                    <span className={`pl-tnum shrink-0 text-xs font-semibold ${r.keepers.length === 0 ? "text-danger" : on ? "text-accent-strong" : "text-muted"}`}>
                      {r.keepers.length === 0 ? "None" : r.keepers.length}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </aside>
      </div>

      <section className="mt-8" aria-live="polite">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="pl-display text-fg [font-size:var(--t-xl)]">
            {listTitle} <span className="pl-tnum text-muted">({listed.length})</span>
          </h2>
          {(point || borough) && (
            <button
              type="button"
              onClick={() => {
                setPoint(null);
                setSelected(null);
              }}
              className="inline-flex min-h-11 items-center text-sm font-medium text-muted underline underline-offset-4 hover:text-fg"
            >
              Show everyone
            </button>
          )}
        </div>

        {listed.length === 0 ? (
          <p className="mt-3 rounded-[var(--r-lg)] border border-dashed border-line-strong px-5 py-8 text-center text-sm text-muted">
            {keepers.length === 0 ? "No keeper has set an area yet." : "No keeper covers this yet."}
          </p>
        ) : (
          <ul className="pl-surface mt-3 divide-y divide-line overflow-hidden rounded-[var(--r-lg)]">
            {listed.map((k) => (
              <li key={k.id} className="flex items-center gap-3 px-4 py-3">
                <Avatar name={k.name} src={k.avatarUrl} size="sm" />
                <div className="min-w-0 flex-1">
                  <Link href={`/admin/users/${k.id}`} className="block truncate text-sm font-semibold text-fg hover:underline">
                    {k.name}
                  </Link>
                  <p className="text-[13px] text-muted">
                    {k.radiusKm} km area · {k.category === "women" ? "Women" : "Men"}
                  </p>
                </div>
                {!k.approved && <StatusBadge tone="warning">In review</StatusBadge>}
                <Link
                  href={`/admin/inbox/${k.id}`}
                  className="inline-flex min-h-11 shrink-0 items-center text-sm font-semibold text-accent-strong underline underline-offset-4"
                >
                  Message
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
