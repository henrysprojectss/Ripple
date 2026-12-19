import test from "node:test";
import assert from "node:assert/strict";
import {
  applyOps,
  empty,
  resolve,
  validateReply,
  checkInput,
} from "../public/canvas.ts";
import { examples, mockServer } from "../scripts/mock-earth.mjs";
import { createServer } from "../server.mjs";
import { codes } from "../public/earth-data.ts";
import { binaryLand } from "../public/atlas.ts";
import { readFileSync } from "node:fs";
test("local geography resolves cities, regions, countries and world, rejects unknown coordinates", () => {
  assert.equal(resolve("Lagos, NG").kind, "city");
  assert.equal(resolve("Western Africa").codes.includes("NG"), true);
  assert.equal(resolve("Japan").kind, "country");
  assert.equal(resolve("Earth").kind, "world");
  assert.equal(
    codes.length,
    binaryLand(JSON.parse(readFileSync("public/land.json")), true).length * 2,
  );
  assert.throws(() => resolve("Atlantis"));
  assert.throws(() => resolve([3, 4]));
});
test("atomic updates, replacement by ID, restoration, and scope limits", () => {
  const s = examples
    .slice(0, 4)
    .reduce((state, row) => applyOps(state, row[2] ?? []), empty());
  const next = applyOps(s, examples[5][2]);
  assert.equal(next.layers[2].kind, "flow");
  assert.equal(s.layers[2].kind, "path");
  assert.deepEqual(next.layers.slice(0, 2), s.layers.slice(0, 2));
  const removed = applyOps(next, examples[8][2]);
  assert.equal(removed.hidden[0].id, "transport");
  assert.deepEqual(applyOps(removed, examples[9][2]), next);
  for (const op of [
    { op: "script", code: "alert(1)" },
    { op: "camera", place: "Earth", zoom: 999 },
    {
      op: "put",
      id: "light",
      kind: "light",
      label: "light",
      places: ["Earth"],
      level: -1,
    },
    { ...examples[2][2][0], places: ["Atlantis"] },
    { ...examples[2][2][0], id: "__proto__" },
    { ...examples[2][2][0], label: "<img>" },
    { ...examples[2][2][0], url: "https://example.org" },
    { op: "restore", id: "missing" },
  ]) {
    assert.throws(() => applyOps(s, [...examples[8][2], op]));
    assert.equal(s.layers.length, 3);
  }
  assert.throws(() => applyOps(s, Array(13).fill(examples[0][2][1])));
  assert.throws(() =>
    checkInput({
      prompt: "x",
      scene: s,
      history: Array(11).fill({}),
      canUndo: false,
    }),
  );
});
test("plain replies have no visual prerequisites and simulation offers cannot carry edits", () => {
  const c = { scene: empty(), canUndo: false };
  assert.deepEqual(validateReply(c, { answer: "Hello" }).ops, []);
  assert.throws(() =>
    validateReply(c, {
      answer: "Run",
      ops: examples[0][2],
      simulation: { scenario: "oil", days: 30 },
    }),
  );
  assert.throws(() =>
    validateReply(c, { answer: "Bad", ops: [{ op: "undo" }] }),
  );
  assert.throws(() =>
    validateReply(c, {
      answer: "Bad",
      simulation: { scenario: "oil", days: 366 },
    }),
  );
});
test("HTTP rejects injected operations and invalid client state before any side effects", async (t) => {
  let calls = 0;
  const server = createServer({
    earth: async () => {
      calls++;
      return { answer: "No", ops: [{ op: "eval", code: "something" }] };
    },
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  t.after(() => server.close());
  const origin = "http://127.0.0.1:" + server.address().port;
  const ask = (data) =>
    fetch(origin + "/api/earth", {
      method: "POST",
      headers: { origin, "content-type": "application/json" },
      body: JSON.stringify(data),
    });
  const data = { prompt: "test", scene: empty(), history: [], canUndo: false };
  assert.equal((await ask({ ...data, scene: {} })).status, 400);
  assert.equal((await ask(data)).status, 422);
  assert.equal(calls, 1);
  assert.equal((await fetch(origin + "/api/examples")).status, 404);
});

import { edit, globalDark } from "../public/canvas.ts";
test("camera turns change viewpoint without consuming layer undo", () => {
  let scene = empty(),
    stack = [];
  const step = (ops) => ({ scene, stack } = edit(scene, stack, ops));
  step(examples[0][2]);
  step(examples[1][2]);
  assert.equal(scene.layers[1].places.length, 3);
  step(examples[2][2]);
  assert.deepEqual(scene.layers[1].places, ["Lagos"]);
  step(examples[3][2]);
  step(examples[5][2]);
  const n = stack.length;
  step(examples[6][2]);
  assert.equal(stack.length, n);
  step([{ op: "undo" }]);
  assert.equal(scene.camera.place, "Europe");
  assert.deepEqual(
    scene.layers.map((l) => l.kind),
    ["area", "marker", "path"],
  );
  step([examples[11][2][0]]);
  assert.ok(globalDark(scene));
  assert.deepEqual(scene.camera, empty().camera);
  step([{ op: "undo" }]);
  assert.equal(scene.camera.place, "Europe");
  assert.equal(globalDark(scene), false);
});
test("unmapped names preserve the explanation without inventing routes", () => {
  const input = { scene: empty(), canUndo: false };
  const marker = {
    op: "put",
    id: "cities",
    kind: "marker",
    places: ["FR", "Atlantis", "Japan"],
    label: "Examples",
  };
  const reply = validateReply(input, {
    answer: "Illustration",
    ops: [marker, { ...marker, id: "route", kind: "path" }],
  });
  assert.match(reply.answer, /Atlantis/);
  assert.deepEqual(reply.ops, [{ ...marker, places: ["FR", "Japan"] }]);
  const previous = applyOps(input.scene, reply.ops);
  const edit = validateReply(
    { ...input, scene: previous },
    { answer: "Change", ops: [marker] },
  );
  assert.deepEqual(edit.ops, []);
  assert.match(edit.answer, /No edits applied/);
  assert.throws(() =>
    validateReply(input, { answer: "Test", ops: [marker, { op: "script" }] }),
  );
});

test("exact country references, small territory points and missing outlines", () => {
  for (const [alias, code] of [
    ["Republic of Korea", "KR"],
    ["U.S.A.", "US"],
    ["JPN", "JP"],
    ["Singapore", "SG"],
    ["Bahrain", "BH"],
    ["UAE", "AE"],
    ["Cote d'Ivoire", "CI"],
  ])
    assert.deepEqual(resolve(alias).codes, [code]);
  for (const ambiguous of ["Korea", "Congo", "Paris, JP"])
    assert.throws(() => resolve(ambiguous));
  const area = {
    op: "put",
    id: "areas",
    kind: "area",
    places: ["SG", "JP"],
    label: "Exposure",
  };
  const marker = { ...area, id: "port", kind: "marker", places: ["SG"] };
  const ctx = { scene: empty(), canUndo: false };
  const reply = validateReply(ctx, {
    answer: "Port exposure",
    ops: [area, marker],
  });
  assert.match(reply.answer, /outline for Singapore/);
  assert.deepEqual(reply.ops, [{ ...area, places: ["JP"] }, marker]);
  assert.deepEqual(validateReply(ctx, reply), reply);
});
test("partial geography never relaxes the operation schema or shifts the camera to a guess", () => {
  const c = { scene: empty(), canUndo: false };
  const camera = { op: "camera", place: "Korea", zoom: 2 };
  const marker = {
    op: "put",
    id: "risks",
    kind: "marker",
    label: "Illustrations",
    places: ["JPN", "Korea", "India"],
  };
  const ask = (ops) => validateReply(c, { answer: "Useful text", ops });
  const reply = ask([camera, marker]);
  assert.deepEqual(reply.ops, [{ ...marker, places: ["JPN", "India"] }]);
  assert.match(reply.answer, /Useful text.*|Map note/);
  assert.match(reply.answer, /Korea/);
  for (const op of [
    { ...camera, zoom: 7 },
    { ...marker, places: ["<img>"] },
    { ...marker, places: ["A\u202eB"] },
    { ...marker, places: [{}] },
    { ...marker, script: "bad" },
    { ...marker, places: Array(13).fill("Korea") },
    { ...marker, kind: "flow", places: ["Korea"] },
  ])
    assert.throws(() => ask([camera, op]));
});
