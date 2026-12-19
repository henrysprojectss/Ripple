import test from "node:test";
import assert from "node:assert/strict";
import { snapshot } from "../public/suez.ts";
import { parse } from "../public/intent.ts";
test("reopen before departure, not retroactively", () => {
  assert.equal(snapshot(30, 30).atSea, 29);
  assert.equal(snapshot(180, 30).avoided, 151);
  assert.deepEqual(snapshot(29, 30), snapshot(29, null));
  assert.equal(snapshot(1, 1).voyages.length, 1);
  assert.equal(snapshot(180, 180).avoided, 1);
  assert.equal(snapshot(30, 30).voyages[0].route, "Cape");
  assert.equal(snapshot(33, null).atSea, 33);
  assert.equal(snapshot(34, 2).atSea, 0);
  assert.equal(
    (snapshot(30, null).days - snapshot(30, 30).days).toFixed(1),
    "9.6",
  );
  assert.equal(snapshot(30, null, 30).voyages[1].route, "Cape");
});
test("reject ambiguous, negative and invalid prompts", () => {
  for (const text of [
    "Do not close Suez for 30 days",
    "Suez and Panama close for 30 days",
    "Suez closes for 0 days",
    "Suez closes for 366 days",
    "Suez closes for 2.5 days",
    "Suez partially closes for 10 days",
    "close Suez for -3 days",
  ])
    assert.equal(parse(text, "run").kind, "unsupported", text);
});
test("intents", () => {
  for (const n of [1, 180, 365])
    assert.equal(
      parse(`What if the Suez Canal closes for ${n} days?`, "home").days,
      n,
    );
  assert.equal(parse("close Suez", "home").kind, "clarify");
  assert.equal(parse("30 days", "duration").days, 30);
  for (const name of ["Singapore", "Egypt", "South Africa", "Netherlands"])
    assert.equal(parse(name, "run").country, name);
  assert.equal(parse("Why?", "run").kind, "why");
  assert.equal(parse("What if the canal reopens today?", "run").kind, "reopen");
});
test("clarification during a run still accepts normal follow-ups", () => {
  assert.equal(parse("Why?", "run-duration").kind, "why");
  assert.equal(parse("Reopen today", "run-duration").kind, "reopen");
  assert.equal(parse("45", "run-duration").days, 45);
  assert.equal(parse("Why?", "duration").kind, "unsupported");
});
