import assert from "node:assert/strict";
import { test } from "node:test";
import { seenStatus } from "./support-seen.ts";

const sent = { fromAdmin: true, createdAt: "2026-12-07T12:54:00Z" };

test("sin hilo o con último mensaje del usuario no hay estado", () => {
  assert.equal(seenStatus(null, null), null);
  assert.equal(seenStatus({ fromAdmin: false, createdAt: sent.createdAt }, "2026-12-07T13:00:00Z"), null);
});

test("sin abrir el chat queda como entregado", () => {
  assert.deepEqual(seenStatus(sent, null), { seen: false, at: null });
});

test("abierto antes de tu mensaje sigue sin verse", () => {
  assert.deepEqual(seenStatus(sent, "2026-12-07T12:00:00Z"), { seen: false, at: null });
});

test("abierto después de tu mensaje cuenta como visto", () => {
  assert.deepEqual(seenStatus(sent, "2026-12-07T14:32:00Z"), { seen: true, at: "2026-12-07T14:32:00Z" });
  assert.equal(seenStatus(sent, sent.createdAt)?.seen, true);
});
