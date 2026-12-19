import test from "node:test";
import assert from "node:assert/strict";
import { countryImpact, resolve, empty } from "../public/canvas.ts";
import { arc } from "../public/paint.ts";
import { project } from "../public/atlas.ts";
const active = [
  { id: "e1", place: "Strait of Hormuz", title: "Strait of Hormuz closure" },
];
const query = (s, events = active) => countryImpact(s, events, empty());
test("one named impact target, including aliases, never a transit claim", () => {
  for (const q of [
    "how does this affect the US",
    "What about the United States?",
    "how would the U.S.A. be impacted?",
    "And America?",
    "What does this mean for the U.S.?",
    "Could this hit American consumers?",
  ])
    assert.deepEqual(query(q), ["Strait of Hormuz", "US"], q);
  for (const [q, c] of [
    ["And Japan?", "JP"],
    ["How will this impact the UK?", "GB"],
    ["What about South Africa?", "ZA"],
    ["Would this hurt India?", "IN"],
    ["How is France affected?", "FR"],
  ])
    assert.equal(query(q)?.[1], c, q);
  for (const q of [
    "how does this affect us",
    "what about it",
    "tell me the capital of the US",
    "what is the US population?",
    "what about India and Japan?",
    "What if the US imposes tariffs?",
    "Show Japan",
    "how will this affect the US if Canada closes its border?",
    "What about Lagos?",
    "How does this affect South America?",
    "How would the US close the strait?",
  ])
    assert.equal(query(q), null, q);
  assert.equal(query("What about Japan?", []), null);
  assert.equal(
    query("What about Japan?", [
      ...active,
      { id: "e2", place: "FR", title: "Strike" },
    ]),
    null,
  );
  assert.equal(
    query("How does the Hormuz closure impact Japan?", [
      ...active,
      { id: "e2", place: "FR", title: "Strike" },
    ])[0],
    active[0].place,
  );
});
test("shortest spherical arc centered on its midpoint stays visible", () => {
  for (const name of [
    "US",
    "Japan",
    "Argentina",
    "UK",
    "New Zealand",
    "Brazil",
  ]) {
    const line = arc(resolve(active[0].place).p, resolve(name).p);
    const [lon, lat] = line[40];
    for (const p of line) {
      const v = project(...p, { x: 195, y: 120, r: 100, lon, lat });
      assert.ok(v.visible && v.x >= 10 && v.x < 380 && v.y >= 10 && v.y <= 230);
    }
  }
});
