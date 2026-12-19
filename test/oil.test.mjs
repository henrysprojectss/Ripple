import { test } from "node:test";
import assert from "node:assert/strict";
import { oilSnapshot } from "../public/oil.ts";
import { parse } from "../public/intent.ts";
import { start, reduce, sceneFor } from "../public/session.ts";
test("oil exports at historical pace, restart before day 10, no backfill", () => {
  assert.equal(oilSnapshot(30, null, "Nigeria").gap, 39000000);
  assert.equal(oilSnapshot(30, 10, "Nigeria").gap, 11700000);
  assert.equal(oilSnapshot(30, 10, "Spain").gap, 1377000);
  assert.equal(oilSnapshot(1, 1, "India").gap, 0);
  assert.deepEqual(
    oilSnapshot(8, 10, "France"),
    oilSnapshot(8, null, "France"),
  );
  const s = reduce(start(0), { type: "run", scenario: "oil", duration: 30 });
  assert.equal(s.country, "Nigeria");
  assert.equal(sceneFor(s).selected, "Nigeria");
  assert.equal(
    reduce(s, { type: "country", country: "Egypt" }).country,
    "Nigeria",
  );
});
test("clarify, resume, explore and switch domains without misrouting", () => {
  for (const q of [
    "What if Nigeria stops exporting crude oil for 30 days?",
    "Nigerian crude exports halt for 30 days",
    "Nigeria halts oil exports for 30 days",
  ])
    assert.deepEqual(parse(q, "home"), {
      kind: "run",
      scenario: "oil",
      days: 30,
    });
  assert.deepEqual(parse("Nigeria stops exporting oil", "home"), {
    kind: "clarify",
    scenario: "oil",
  });
  assert.equal(parse("14 days", "duration", "suez", "oil").scenario, "oil");
  for (const q of [
    "What if exports resume today?",
    "resume exports",
    "Nigeria starts exporting again",
  ])
    assert.equal(parse(q, "run", "oil").kind, "reopen");
  for (const q of [
    "Close Suez and stop Nigerian exports",
    "Nigeria cuts exports by 50%",
    "Reopen the canal",
    "Egypt",
    "Nigeria does not stop oil exports",
    "Oil prices tomorrow?",
  ])
    assert.equal(parse(q, "run", "oil").kind, "unsupported");
  assert.equal(
    parse("How would this affect Spain?", "run", "oil").country,
    "Spain",
  );
  assert.equal(parse("What could happen next?", "run", "oil").kind, "effects");
  assert.equal(parse("How much oil is affected?", "run", "oil").kind, "why");
});
