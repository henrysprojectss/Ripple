import test from "node:test";
import assert from "node:assert/strict";
import { project, marker, paths } from "../public/atlas.ts";
test("projection keeps rings on markers", () => {
  const c = { lon: 32, lat: 31, x: 250, y: 240, r: 230 };
  assert.ok(project(32, 31, c).visible);
  assert.ok(!project(-148, -31, c).visible);
  for (const r of [110, 230, 340, 500]) {
    const cam = { ...c, r, lon: r / 8 };
    const m = marker([32, 31], cam);
    assert.deepEqual(m.center, project(32, 31, cam));
    assert.equal(m.ring, m.center);
  }
});
test("fit shows both ocean paths", () => {
  for (const i of [0, -1]) assert.deepEqual(paths.Cape.at(i), paths.Suez.at(i));
  assert.ok(paths.Cape.some((p) => p[1] < -34));
  assert.ok(paths.Suez.some((p) => p[1] > 30 && p[0] > 32));
  for (const p of Object.values(paths).flat())
    assert.ok(project(...p, { lon: 40, lat: 8, x: 0, y: 0, r: 1 }).visible);
});
import { focusCamera, binaryLand, places } from "../public/atlas.ts";
import { readFileSync } from "node:fs";
test("stable binary anchors and bounded glyph count", () => {
  const land = JSON.parse(readFileSync("public/land.json"));
  const bits = binaryLand(land);
  assert.ok(bits.length > 1500 && bits.length < 6000);
  assert.deepEqual(binaryLand(land), bits);
  assert.deepEqual([...new Set(bits.map((b) => b.bit))].sort(), [0, 1]);
});
test("focus stays clear of text and crops globe on right", () => {
  for (const [w, h] of [
    [1440, 740],
    [920, 690],
    [375, 350],
  ])
    for (const p of [...Object.values(places).map((v) => v.p), [7.2, 4.4]]) {
      const c = focusCamera(p, w, h, w <= 800),
        m = project(...p, c);
      assert.ok(
        m.visible &&
          m.x > w * (w <= 800 ? 0.38 : 0.62) &&
          m.x < w * 0.84 &&
          m.y > h * 0.28 &&
          m.y < h * 0.62,
      );
      assert.ok(c.x + c.r > w);
    }
});
test("narrow market labels avoid each other and coordinate panel", async () => {
  const { labelBox } = await import("../public/atlas.ts");
  const used = [];
  for (const [x, y] of [
    [147, 142],
    [160, 135],
  ]) {
    const rect = labelBox(x, y, 52, 375, 285, used, true);
    assert.ok(rect);
    assert.ok(rect.left + 52 < 195 || rect.top > 57);
    assert.ok(
      used.every(
        (box) =>
          Math.abs(rect.top - box.top) >= 20 ||
          Math.abs(rect.left - box.left) >= 54,
      ),
    );
    used.push({ ...rect, width: 52 });
  }
});
test("route labels never cover the active marker", () =>
  import("../public/atlas.ts").then(({ labelBox }) => {
    const box = labelBox(160, 102, 112, 390, 262, [], false, [
      { x: 195, y: 121 },
    ]);
    assert.ok(box);
    assert.ok(
      box.left + 112 < 185 ||
        box.left > 205 ||
        box.top > 131 ||
        box.top + 19 < 111,
    );
  }));
