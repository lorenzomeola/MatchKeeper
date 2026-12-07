import assert from "node:assert/strict";
import test from "node:test";
import { gaCookieNames, normalizeGaId, parseSignupLink } from "./google-analytics.ts";

const ORIGIN = "https://matchkeeperuk.com";

test("GA ID: only a G- measurement ID enables analytics", () => {
  assert.equal(normalizeGaId(" G-SHTJ3D039S "), "G-SHTJ3D039S");
  assert.equal(normalizeGaId(undefined), null);
  assert.equal(normalizeGaId("UA-12345-1"), null);
  assert.equal(normalizeGaId("G-"), null);
});

test("GA cookies: the client cookie and the per-stream cookie", () => {
  assert.deepEqual(gaCookieNames("G-SHTJ3D039S"), ["_ga", "_ga_SHTJ3D039S"]);
});

test("signup links: role from the path or the query, category from the query", () => {
  assert.deepEqual(parseSignupLink("/signup/goalkeeper", ORIGIN), {
    role: "goalkeeper",
    category: null,
    path: "/signup/goalkeeper",
  });
  assert.deepEqual(parseSignupLink("/signup/player?category=women", ORIGIN), {
    role: "player",
    category: "women",
    path: "/signup/player?category=women",
  });
  assert.equal(parseSignupLink("/signup?role=goalkeeper&category=men", ORIGIN)?.role, "goalkeeper");
  assert.equal(parseSignupLink("/signup", ORIGIN)?.role, null);
});

test("signup links: anything else is ignored", () => {
  assert.equal(parseSignupLink("/login", ORIGIN), null);
  assert.equal(parseSignupLink("/signup-tips", ORIGIN), null);
  assert.equal(parseSignupLink("https://example.com/signup/player", ORIGIN), null);
  assert.equal(parseSignupLink("/signup/player?category=other", ORIGIN)?.category, null);
});
