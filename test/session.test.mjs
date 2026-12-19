import test from "node:test";
import assert from "node:assert/strict";
import { reduce, start, sceneFor } from "../public/session.ts";
test("time controls and branch rewind", () => {
  const s = start(180),
    playing = reduce(s, { type: "play" });
  assert.equal(reduce(playing, { type: "focus" }).playing, false);
  assert.equal(reduce(s, { type: "seek", day: 999 }).day, 180);
  assert.equal(reduce(start(10), { type: "jump" }).day, 1);
  const fork = reduce(reduce(s, { type: "jump" }), { type: "reopen" });
  assert.equal(sceneFor(fork).active, "Suez");
  assert.equal(
    sceneFor(reduce(fork, { type: "seek", day: 29 })).active,
    "Cape",
  );
  for (const action of [
    { type: "reset" },
    { type: "run", duration: 50 },
    { type: "reopen" },
    { type: "unsupported" },
  ])
    assert.deepEqual(reduce(fork, action), fork);
  assert.equal(reduce(fork, { type: "reset", confirmed: true }).duration, 0);
});
test("discard stale effects", () => {
  const s = start(80);
  for (const action of [
    { type: "seek", day: 3 },
    { type: "country", country: "Singapore" },
    { type: "reset", confirmed: true },
  ]) {
    const next = reduce(s, action);
    assert.equal(
      reduce(next, { type: "effect", version: s.version, message: "old" })
        .message,
      "",
    );
  }
});
