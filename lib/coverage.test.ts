import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { distanceKm } from "./map.ts";
import {
  boroughSlug,
  circleRing,
  coversBorough,
  coversPoint,
  distanceToGeometryKm,
  isAreaPoint,
  pointInGeometry,
  roundAreaPoint,
  type BoroughGeometry,
} from "./coverage.ts";

const boroughs = JSON.parse(readFileSync(new URL("./geo/london-boroughs.json", import.meta.url), "utf8")) as {
  features: { properties: { name: string }; geometry: BoroughGeometry }[];
};
const geo = (name: string) => boroughs.features.find((f) => f.properties.name === name)!.geometry;

const HACKNEY_CENTRAL = { lat: 51.5465, lng: -0.0553 };
const BIG_BEN = { lat: 51.5007, lng: -0.1246 };

test("hay 33 boroughs con slugs únicos", () => {
  assert.equal(boroughs.features.length, 33);
  const slugs = new Set(boroughs.features.map((f) => boroughSlug(f.properties.name)));
  assert.equal(slugs.size, 33);
  assert.equal(boroughSlug("Kingston upon Thames"), "kingston-upon-thames");
});

test("redondea el centro a menos de 500 m del punto real", () => {
  const r = roundAreaPoint({ lat: 51.54653, lng: -0.05531 });
  assert.ok(distanceKm(r, { lat: 51.54653, lng: -0.05531 }) < 0.5);
  assert.deepEqual(roundAreaPoint(r), r);
});

test("solo acepta puntos del Reino Unido", () => {
  assert.ok(isAreaPoint(BIG_BEN));
  assert.ok(!isAreaPoint({ lat: 40.4, lng: -3.7 }));
  assert.ok(!isAreaPoint({ lat: Number.NaN, lng: 0 }));
});

test("sabe en qué borough cae un punto", () => {
  assert.ok(pointInGeometry(BIG_BEN, geo("Westminster")));
  assert.ok(pointInGeometry(HACKNEY_CENTRAL, geo("Hackney")));
  assert.ok(!pointInGeometry(HACKNEY_CENTRAL, geo("Camden")));
  assert.equal(distanceToGeometryKm(HACKNEY_CENTRAL, geo("Hackney")), 0);
});

test("un círculo cubre los boroughs que toca y no los lejanos", () => {
  const area = { ...HACKNEY_CENTRAL, radiusKm: 3 };
  assert.ok(coversBorough(area, geo("Hackney")));
  assert.ok(coversBorough(area, geo("Islington")));
  assert.ok(coversBorough(area, geo("Tower Hamlets")));
  assert.ok(!coversBorough(area, geo("Havering")));
  assert.ok(!coversBorough(area, geo("Hillingdon")));
  assert.ok(!coversBorough(area, geo("Croydon")));
});

test("cubre un punto solo dentro del radio", () => {
  const area = { ...BIG_BEN, radiusKm: 5 };
  assert.ok(coversPoint(area, HACKNEY_CENTRAL) === distanceKm(BIG_BEN, HACKNEY_CENTRAL) <= 5);
  assert.ok(coversPoint(area, { lat: 51.51, lng: -0.13 }));
  assert.ok(!coversPoint(area, { lat: 51.6, lng: 0.2 }));
});

test("el anillo del círculo está cerrado y a la distancia del radio", () => {
  const ring = circleRing(BIG_BEN, 10);
  assert.deepEqual(ring[0], ring[ring.length - 1]);
  for (const [lng, lat] of ring) assert.ok(Math.abs(distanceKm(BIG_BEN, { lat, lng }) - 10) < 0.1);
});
