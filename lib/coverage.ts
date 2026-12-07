import { distanceKm } from "./map.ts";

type LatLng = { lat: number; lng: number };
type Ring = number[][];
export type BoroughGeometry = { type: "Polygon"; coordinates: Ring[] } | { type: "MultiPolygon"; coordinates: Ring[][] };
export type Area = LatLng & { radiusKm: number };

export const AREA_RADII = [3, 5, 10, 15, 25] as const;
export const DEFAULT_AREA_RADIUS = 5;

export const isAreaRadius = (n: number) => (AREA_RADII as readonly number[]).includes(n);

/** Rejilla de ~550 m: el centro guardado nunca es la dirección exacta del portero. */
export function roundAreaPoint({ lat, lng }: LatLng): LatLng {
  const snap = (v: number, step: number) => Number((Math.round(v / step) * step).toFixed(4));
  return { lat: snap(lat, 0.005), lng: snap(lng, 0.008) };
}

/** Puntos dentro de los límites que acepta la tabla keeper_areas. */
export const isAreaPoint = ({ lat, lng }: LatLng) =>
  Number.isFinite(lat) && Number.isFinite(lng) && lat >= 49.8 && lat <= 61 && lng >= -8.7 && lng <= 2;

/** Anillo [lng, lat] que aproxima un círculo de `radiusKm` alrededor de `center`. */
export function circleRing(center: LatLng, radiusKm: number, steps = 64): Ring {
  const dLat = radiusKm / 110.574;
  const dLng = radiusKm / (111.32 * Math.cos((center.lat * Math.PI) / 180));
  const ring: Ring = [];
  for (let i = 0; i <= steps; i++) {
    const a = (i / steps) * 2 * Math.PI;
    ring.push([center.lng + dLng * Math.cos(a), center.lat + dLat * Math.sin(a)]);
  }
  return ring;
}

const polygonsOf = (g: BoroughGeometry): Ring[][] => (g.type === "Polygon" ? [g.coordinates] : g.coordinates);

function inRing(p: LatLng, ring: Ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > p.lat !== yj > p.lat && p.lng < ((xj - xi) * (p.lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

export function pointInGeometry(p: LatLng, g: BoroughGeometry) {
  return polygonsOf(g).some(([outer, ...holes]) => inRing(p, outer) && !holes.some((h) => inRing(p, h)));
}

/** Km desde `p` hasta el borde más cercano (0 si está dentro). Plano local: vale a escala de Londres. */
export function distanceToGeometryKm(p: LatLng, g: BoroughGeometry) {
  if (pointInGeometry(p, g)) return 0;
  const kx = 111.32 * Math.cos((p.lat * Math.PI) / 180);
  const ky = 110.574;
  let best = Infinity;
  for (const polygon of polygonsOf(g)) {
    for (const ring of polygon) {
      for (let i = 1; i < ring.length; i++) {
        const ax = (ring[i - 1][0] - p.lng) * kx;
        const ay = (ring[i - 1][1] - p.lat) * ky;
        const bx = (ring[i][0] - p.lng) * kx;
        const by = (ring[i][1] - p.lat) * ky;
        const dx = bx - ax;
        const dy = by - ay;
        const len = dx * dx + dy * dy;
        const t = len === 0 ? 0 : Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len));
        best = Math.min(best, Math.hypot(ax + t * dx, ay + t * dy));
      }
    }
  }
  return best;
}

/** El círculo del portero toca el borough. */
export const coversBorough = (a: Area, g: BoroughGeometry) => distanceToGeometryKm(a, g) <= a.radiusKm;

export const coversPoint = (a: Area, p: LatLng) => distanceKm(a, p) <= a.radiusKm;

/** [[oeste, sur], [este, norte]] para encuadrar el mapa. */
export function geometryBounds(g: BoroughGeometry): [[number, number], [number, number]] {
  let w = Infinity, s = Infinity, e = -Infinity, n = -Infinity;
  for (const polygon of polygonsOf(g)) {
    for (const [lng, lat] of polygon[0]) {
      w = Math.min(w, lng);
      e = Math.max(e, lng);
      s = Math.min(s, lat);
      n = Math.max(n, lat);
    }
  }
  return [[w, s], [e, n]];
}

export const boroughSlug = (name: string) =>
  name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
