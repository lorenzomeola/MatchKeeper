import assert from "node:assert/strict";
import { test } from "node:test";
import { splitByKeeper } from "./home-board.ts";

const m = (id: string, status: string, needed: number, apps: string[]) => ({
  id,
  status,
  keepers_needed: needed,
  applications: apps.map((s) => ({ status: s })),
});

test("a match with only one of two keepers booked still needs a keeper", () => {
  const { needs, booked } = splitByKeeper([m("a", "open", 2, ["accepted", "pending"]), m("b", "assigned", 2, ["accepted", "accepted"])]);
  assert.deepEqual(needs.map((x) => x.id), ["a"]);
  assert.deepEqual(booked.map((x) => x.id), ["b"]);
});

test("keeps the date order inside each lane", () => {
  const { needs, booked } = splitByKeeper([
    m("1", "open", 1, []),
    m("2", "assigned", 1, ["accepted"]),
    m("3", "open", 1, ["pending"]),
    m("4", "assigned", 1, ["accepted"]),
  ]);
  assert.deepEqual(needs.map((x) => x.id), ["1", "3"]);
  assert.deepEqual(booked.map((x) => x.id), ["2", "4"]);
});
