import assert from "node:assert/strict";
import { test } from "node:test";
import { repeatChip, repeatLabel, repeatSentence, staleSeries, upcomingSlots } from "./recurrence.ts";

const weekly = { firstDate: "2026-10-19", startTime: "19:00", intervalWeeks: 1 as const, endsOn: null };

test("la hora de Londres se mantiene al cambiar al horario de invierno", () => {
  const slots = upcomingSlots(weekly, new Date("2026-10-18T12:00:00Z"), 14);
  assert.deepEqual(
    slots.map((s) => s.startsIso),
    ["2026-10-19T18:00:00.000Z", "2026-10-26T19:00:00.000Z"],
  );
  assert.deepEqual(slots.map((s) => s.date), ["2026-10-19", "2026-10-26"]);
});

test("solo publica fechas futuras dentro del horizonte", () => {
  const slots = upcomingSlots(weekly, new Date("2026-11-03T12:00:00Z"));
  assert.deepEqual(slots.map((s) => s.date), ["2026-11-09", "2026-11-16", "2026-11-23", "2026-11-30"]);
});

test("una fecha de hoy que ya empezo no se publica", () => {
  const slots = upcomingSlots(weekly, new Date("2026-11-09T19:30:00Z"), 7);
  assert.deepEqual(slots.map((s) => s.date), ["2026-11-16"]);
});

test("cada 4 semanas salta tres semanas", () => {
  const slots = upcomingSlots({ ...weekly, intervalWeeks: 4 }, new Date("2026-10-18T12:00:00Z"), 60);
  assert.deepEqual(slots.map((s) => s.date), ["2026-10-19", "2026-11-16", "2026-12-14"]);
});

test("la fecha final se incluye y no se pasa de ella", () => {
  const slots = upcomingSlots({ ...weekly, intervalWeeks: 2, endsOn: "2026-11-02" }, new Date("2026-10-18T12:00:00Z"), 60);
  assert.deepEqual(slots.map((s) => s.date), ["2026-10-19", "2026-11-02"]);
});

test("acepta la hora con segundos que devuelve Postgres", () => {
  const slots = upcomingSlots({ ...weekly, startTime: "07:30:00" }, new Date("2026-10-18T12:00:00Z"), 2);
  assert.deepEqual(slots.map((s) => s.startsIso), ["2026-10-19T06:30:00.000Z"]);
});

test("etiquetas de repeticion", () => {
  assert.equal(repeatLabel(1), "Every week");
  assert.equal(repeatLabel(4), "Every 4 weeks");
  assert.equal(repeatLabel(null), null);
  assert.equal(repeatChip(1), "Weekly");
  assert.equal(repeatChip(2), "Every 2 weeks");
  assert.equal(repeatSentence(1, "Monday", "19:00"), "Every Monday at 19:00");
  assert.equal(repeatSentence(2, "Monday", "19:00"), "Every other Monday at 19:00");
  assert.equal(repeatSentence(4, "Monday", "19:00"), "Every 4 weeks on Monday at 19:00");
});

test("una serie se para tras 4 fechas seguidas sin portero", () => {
  assert.equal(staleSeries(["open", "open", "open"]), false);
  assert.equal(staleSeries(["open", "open", "open", "open"]), true);
  assert.equal(staleSeries(["open", "open", "open", "completed", "open"]), false);
  assert.equal(staleSeries(["assigned", "open", "open", "open", "open"]), false);
});
